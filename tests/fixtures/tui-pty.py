#!/usr/bin/env python3
"""Drive the real TUI against tests/fixtures/tui-stack.

Invoked by tests/integration/tui-sidebar.test.ts. Checks the sidebar layout and
the keys that change what the stack is doing: filter, search, level, pause,
clear, verbose, sort, restart, and quit. Exits 0 only when every check passes
and both fixture ports are free after quit.
"""
import codecs
import fcntl
import unicodedata
import os
import pty
import re
import select
import signal
import socket
import struct
import sys
import tempfile
import termios
import time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CONFIG = os.path.join(ROOT, "tests", "fixtures", "tui-stack", "devup.config.json")
ENTRY = os.path.join(ROOT, "src", "index.ts")
PORTS = (39101, 39102)


class Screen:
    def __init__(self, rows, cols):
        self.rows = rows
        self.cols = cols
        self.grid = [[" "] * cols for _ in range(rows)]
        # Ink redraws inside a synchronized update: it erases from the bottom
        # and then rewrites. Assertions read `display`, the last finished frame,
        # so a read that lands mid-redraw does not see a blank footer.
        self.display = None
        self.in_sync = False
        self.frames = 0
        self.r = 0
        self.c = 0
        self.buf = ""

    def feed(self, data):
        self.buf += data
        i = 0
        s = self.buf
        while i < len(s):
            ch = s[i]
            if ch == "\x1b":
                if i + 1 >= len(s):
                    break
                nxt = s[i + 1]
                if nxt == "[":
                    m = re.match(r"\x1b\[([0-9;?]*)([A-Za-z@])", s[i:])
                    if not m:
                        break
                    self._csi(m.group(1), m.group(2))
                    i += m.end()
                    continue
                if nxt == "]":
                    end = s.find("\x07", i)
                    if end < 0:
                        break
                    i = end + 1
                    continue
                if nxt in "()":
                    if i + 2 >= len(s):
                        break
                    i += 3
                    continue
                i += 2
                continue
            if ch == "\r":
                self.c = 0
            elif ch == "\n":
                self.r = min(self.rows - 1, self.r + 1)
            elif ch == "\b":
                self.c = max(0, self.c - 1)
            elif ch >= " ":
                # Wide characters occupy two columns. Advancing by one leaves
                # the parser behind the terminal, and the next redraw lands on
                # the wrong row.
                width = 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
                if self.r < self.rows and self.c < self.cols:
                    self.grid[self.r][self.c] = ch
                    if width == 2 and self.c + 1 < self.cols:
                        self.grid[self.r][self.c + 1] = ""
                self.c = min(self.cols - 1, self.c + width)
            i += 1
        self.buf = s[i:]
        if not self.in_sync and self.display is not None:
            self.display = [row[:] for row in self.grid]

    def _csi(self, params, cmd):
        # ?2026h starts a synchronized update; ?2026l publishes the frame.
        if cmd in ("h", "l") and "2026" in params:
            if cmd == "h":
                self.in_sync = True
            else:
                self.in_sync = False
                self.display = [row[:] for row in self.grid]
                self.frames += 1
            return
        raw = params.lstrip("?")
        nums = [int(p) if p else 0 for p in raw.split(";")] if raw else []

        def n(idx, default=1):
            if idx >= len(nums) or nums[idx] == 0:
                return default
            return nums[idx]

        if cmd in ("H", "f"):
            self.r = max(0, min(self.rows - 1, n(0, 1) - 1))
            self.c = max(0, min(self.cols - 1, n(1, 1) - 1))
        elif cmd == "A":
            self.r = max(0, self.r - n(0))
        elif cmd == "B":
            self.r = min(self.rows - 1, self.r + n(0))
        elif cmd == "C":
            self.c = min(self.cols - 1, self.c + n(0))
        elif cmd == "D":
            self.c = max(0, self.c - n(0))
        elif cmd == "G":
            self.c = max(0, min(self.cols - 1, n(0, 1) - 1))
        elif cmd == "d":
            self.r = max(0, min(self.rows - 1, n(0, 1) - 1))
        elif cmd == "J":
            mode = nums[0] if nums else 0
            if mode in (2, 3):
                self.grid = [[" "] * self.cols for _ in range(self.rows)]
            elif mode == 0:
                for c in range(self.c, self.cols):
                    self.grid[self.r][c] = " "
                for r in range(self.r + 1, self.rows):
                    self.grid[r] = [" "] * self.cols
        elif cmd == "K":
            mode = nums[0] if nums else 0
            if mode == 0:
                for c in range(self.c, self.cols):
                    self.grid[self.r][c] = " "
            elif mode == 1:
                for c in range(0, self.c + 1):
                    self.grid[self.r][c] = " "
            elif mode == 2:
                self.grid[self.r] = [" "] * self.cols

    def lines(self):
        grid = self.display if self.display is not None else self.grid
        return ["".join(row).rstrip() for row in grid]

    def text(self):
        return "\n".join(self.lines())


def set_winsize(fd, rows, cols):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def read_for(fd, screen, seconds):
    # A read can split a UTF-8 sequence. Decoding each chunk alone turns the
    # split into U+FFFD and the next chunk into more replacements.
    decoder = getattr(screen, "_decoder", None)
    if decoder is None:
        screen._decoder = codecs.getincrementaldecoder("utf-8")("replace")
        decoder = screen._decoder
    end = time.time() + seconds
    while time.time() < end:
        ready, _, _ = select.select([fd], [], [], 0.1)
        if not ready:
            continue
        try:
            chunk = os.read(fd, 65536)
        except OSError:
            break
        if not chunk:
            break
        screen.feed(decoder.decode(chunk))


def wait_until(fd, screen, pred, timeout):
    end = time.time() + timeout
    while time.time() < end:
        read_for(fd, screen, 0.2)
        if pred(screen.text()):
            return True
    return False


def port_free(port):
    sock = socket.socket()
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        sock.bind(("127.0.0.1", port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def spawn(rows, cols, home):
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir(ROOT)
        os.environ["TERM"] = "xterm-256color"
        os.environ["HOME"] = home
        os.environ["COLUMNS"] = str(cols)
        os.environ["LINES"] = str(rows)
        os.environ["NODE_NO_WARNINGS"] = "1"
        os.execvp("node", [
            "node", "--import", "tsx", ENTRY,
            "--config", CONFIG, "--no-log-file",
        ])
    set_winsize(fd, rows, cols)
    return pid, fd


def attach(screen, fd):
    screen._fd = fd
    return screen


def drain(fd, seconds):
    # A quit writes the last frame. If nobody reads the PTY, that write can
    # fill the buffer and the TUI blocks before it exits. macOS CI hung here
    # until the spawn timeout while Linux finished.
    end = time.time() + seconds
    while time.time() < end:
        ready, _, _ = select.select([fd], [], [], 0.05)
        if not ready:
            continue
        try:
            chunk = os.read(fd, 65536)
        except OSError:
            return
        if not chunk:
            return


def wait_exit(pid, fd, seconds):
    deadline = time.time() + seconds
    while time.time() < deadline:
        drain(fd, 0.1)
        if not alive(pid):
            return True
    return not alive(pid)


def stop(pid, fd):
    try:
        os.write(fd, b"\x03")
    except OSError:
        pass
    if wait_exit(pid, fd, 8):
        return
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        return
    drain(fd, 0.4)
    try:
        os.kill(pid, signal.SIGKILL)
    except OSError:
        pass
    try:
        os.waitpid(pid, 0)
    except ChildProcessError:
        pass


def fail(message, screen):
    fd = getattr(screen, "_fd", None)
    if fd is not None:
        end = time.time() + 0.6
        while time.time() < end and screen.in_sync:
            read_for(fd, screen, 0.05)
    print(message, file=sys.stderr)
    print(f"frame={screen.frames} sync={screen.in_sync}", file=sys.stderr)
    print(screen.text(), file=sys.stderr)
    return 1


def sidebar_width(screen):
    for line in screen.lines():
        if line.startswith("┌"):
            second = line.find("┌", 1)
            return second if second > 0 else len(line)
    return 0


def service_row(screen, port):
    needle = str(port)
    for line in screen.lines():
        # A log line can mention the port too. The sidebar row is the one
        # that also carries the status.
        if needle in line and "│" in line and any(word in line for word in ("running", "starting", "stopped", "crashed", "idle")):
            return line
    return ""


def chrome_ready(screen):
    last = screen.lines()[-1] if screen.lines() else ""
    return "Quit" in last or "Esc" in last or "Move" in last


def press(fd, screen, data, wait=0.45):
    # ServiceList ignores an input chunk longer than one character, and a
    # single write of "web" can arrive as one chunk.
    before = screen.frames
    if len(data) > 1 and data.isalpha():
        for i in range(len(data)):
            os.write(fd, data[i:i + 1])
            read_for(fd, screen, 0.08)
    else:
        os.write(fd, data)
    # A fixed sleep can expire while Ink is still erasing the previous frame.
    if not wait_until(fd, screen, lambda _t: screen.frames > before and not screen.in_sync, max(wait, 2)):
        read_for(fd, screen, wait)
    wait_until(fd, screen, lambda _t: chrome_ready(screen) and not screen.in_sync, 2)


def alive(pid):
    # kill(pid, 0) stays true for a zombie. Reap it so a finished quit is visible.
    try:
        wpid, _status = os.waitpid(pid, os.WNOHANG)
    except ChildProcessError:
        return False
    return wpid == 0


def port_answers(port):
    sock = socket.socket()
    sock.settimeout(1)
    try:
        sock.connect(("127.0.0.1", port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def latest_beat(screen, svc):
    found = None
    needle = f"{svc} beat "
    for line in screen.lines():
        if needle in line:
            found = int(line.split(needle, 1)[1].split()[0])
    return found


def logs_header(screen):
    for line in screen.lines():
        if "Logs" in line:
            return line
    return ""


def boot(rows, cols, home, need_stats):
    pid, fd = spawn(rows, cols, home)
    screen = attach(Screen(rows, cols), fd)
    ok = wait_until(
        fd, screen,
        lambda t: "web wide" in t and "web tick 20" in t and (not need_stats or ("39101" in t and "39102" in t)),
        15,
    )
    read_for(fd, screen, 0.5)
    return pid, fd, screen, ok


def main():
    for port in PORTS:
        if not port_free(port):
            print(f"port {port} is already in use", file=sys.stderr)
            return 1

    home = tempfile.mkdtemp(prefix="devup-tui-e2e-")

    pid, fd, screen, ok = boot(32, 120, home, True)
    try:
        if not ok:
            return fail("120-col boot never showed both services", screen)
        if sidebar_width(screen) != 60:
            return fail(f"120-col sidebar width {sidebar_width(screen)}, expected 60", screen)
        row = service_row(screen, 39101)
        if "running" not in row or len(row.split("│")[1]) + 2 != 60:
            return fail(f"120-col api row wrapped or lost status: {row!r}", screen)
        payload = next((line for line in screen.lines() if "payload" in line and "…" in line), "")
        if not payload or "x" * 80 in screen.text() or "y" * 80 in screen.text():
            return fail(f"120-col long log was not clipped: {payload!r}", screen)
        if "Tab Switch" not in screen.text():
            return fail("logs footer is missing Tab", screen)
        if not port_answers(39101) or not port_answers(39102):
            return fail("fixture ports were not listening after boot", screen)
        ticks = []
        for line in screen.lines():
            if "web tick " in line:
                ticks.append(int(line.split("web tick ", 1)[1].split()[0]))
        if not ticks or any(n not in ticks for n in range(ticks[0], ticks[-1] + 1)):
            return fail(f"visible web ticks are not contiguous: {ticks}", screen)

        press(fd, screen, b"\x1b[A")
        if "[SCROLL]" not in screen.text() or "[PAUSED]" not in screen.text():
            return fail("scrolling the logs did not show SCROLL and PAUSED", screen)
        press(fd, screen, b"\x05")
        if "[SCROLL]" in logs_header(screen):
            return fail("Ctrl+E did not return the logs to the bottom", screen)

        press(fd, screen, b"f")
        if not wait_until(fd, screen, lambda t: "Filter by service" in t, 3):
            return fail("f did not open the filter modal", screen)
        modal = screen.text()
        if "api :39101" not in modal or "web :39102" not in modal:
            return fail("filter modal hid a service", screen)
        if "System:" not in modal or "└" not in modal:
            return fail("filter modal covered the panel chrome", screen)
        press(fd, screen, b"\x1b")
        if "Filter by service" in screen.text() or "[api]" in logs_header(screen) or "[web]" in logs_header(screen):
            return fail("Esc applied or left the filter modal open", screen)

        press(fd, screen, b"b")
        if "Stats" in screen.text() or sidebar_width(screen) != 120:
            return fail("b did not hide the sidebar", screen)
        if "Tab Switch" in screen.text():
            return fail("hidden sidebar still lists Tab", screen)
        hidden_beat = latest_beat(screen, "web")
        if not wait_until(fd, screen, lambda t: (latest_beat(screen, "web") or 0) > (hidden_beat or 0), 3):
            return fail("hiding the sidebar stopped the log stream", screen)

        press(fd, screen, b"b")
        if sidebar_width(screen) != 60:
            return fail("b did not restore the 60-col sidebar", screen)

        press(fd, screen, b"\t")
        if "s Sort" not in screen.text():
            return fail("Tab did not focus the sidebar", screen)
        press(fd, screen, b"\t")

        if not wait_until(fd, screen, lambda t: "web beat " in t and "api beat " in t, 8):
            return fail("fixture heartbeats never reached the logs", screen)

        press(fd, screen, b"t")
        if not re.search(r"\d\d:\d\d:\d\d \[", screen.text()):
            return fail("t did not show timestamps", screen)
        press(fd, screen, b"t")
        if re.search(r"\d\d:\d\d:\d\d \[", screen.text()):
            return fail("t did not hide timestamps", screen)

        press(fd, screen, b"p")
        if "[PAUSED]" not in logs_header(screen):
            return fail("p did not pause the logs", screen)
        paused_beat = latest_beat(screen, "web")
        read_for(fd, screen, 1.4)
        if latest_beat(screen, "web") != paused_beat:
            return fail("paused logs still followed the heartbeat", screen)
        press(fd, screen, b"p")
        if not wait_until(fd, screen, lambda t: (latest_beat(screen, "web") or 0) > (paused_beat or 0), 3):
            return fail("resume did not show later heartbeats", screen)

        press(fd, screen, b"f")
        if not wait_until(fd, screen, lambda t: "Filter by service" in t, 3):
            return fail("f did not open the filter modal", screen)
        press(fd, screen, b"web")
        if not wait_until(fd, screen, lambda t: "[web]" in t and "api :39101" not in t, 3):
            return fail("typing web did not narrow the filter list", screen)
        press(fd, screen, b"\r", 0.6)
        if "[web]" not in logs_header(screen):
            return fail("filter did not select web", screen)
        if "api beat " in screen.text() or "api tick " in screen.text():
            return fail("web filter still showed api logs", screen)
        if "web beat " not in screen.text():
            return fail("web filter hid the web logs", screen)
        if "39101" not in screen.text():
            return fail("web filter removed api from the sidebar", screen)
        press(fd, screen, b"a")
        if "[web]" in logs_header(screen) or "api beat " not in screen.text():
            return fail("a did not clear the service filter", screen)

        press(fd, screen, b"f")
        press(fd, screen, b"api")
        press(fd, screen, b"\r", 0.6)
        if "[api]" not in logs_header(screen):
            return fail("filter did not select api", screen)
        if "web beat " in screen.text() or "web tick " in screen.text():
            return fail("api filter still showed web logs", screen)
        if "api beat " not in screen.text():
            return fail("api filter hid the api logs", screen)
        press(fd, screen, b"a")

        press(fd, screen, b"/")
        if not wait_until(fd, screen, lambda t: "Search:" in t, 3):
            return fail("/ did not open the search box", screen)
        press(fd, screen, b"payload")
        press(fd, screen, b"\x1b")
        if "/payload" in logs_header(screen) or "Search:" in screen.text():
            return fail("Esc applied the search", screen)

        press(fd, screen, b"/")
        press(fd, screen, b"payload")
        press(fd, screen, b"\r", 0.6)
        if "/payload" not in logs_header(screen):
            return fail("search did not land in the logs header", screen)
        if "web beat " not in screen.text():
            return fail("search hid lines that do not match", screen)
        press(fd, screen, b"a")
        if "/payload" in logs_header(screen):
            return fail("a did not clear the search", screen)

        press(fd, screen, b"/")
        press(fd, screen, b"/foo(/")
        press(fd, screen, b"\r", 0.6)
        if "(invalid regex)" not in logs_header(screen):
            return fail("an invalid regex was not marked in the logs header", screen)
        if "web beat " not in screen.text():
            return fail("invalid regex hid the log stream", screen)
        press(fd, screen, b"a")

        press(fd, screen, b"L")
        if "[level: error]" not in logs_header(screen):
            return fail("L did not switch to the error filter", screen)
        if "api error boom" not in screen.text():
            return fail("error filter hid the error line", screen)
        if "api beat " in screen.text() or "api warn slow" in screen.text():
            return fail("error filter still showed info or warn lines", screen)
        press(fd, screen, b"L")
        if "[level: warn+error]" not in logs_header(screen) or "api warn slow" not in screen.text():
            return fail("L did not include warnings", screen)
        press(fd, screen, b"a")

        before_clear = latest_beat(screen, "web")
        press(fd, screen, b"c", 0.5)
        if before_clear is not None and f"web beat {before_clear}" in screen.text():
            return fail("c did not clear the logs already on screen", screen)
        if not wait_until(fd, screen, lambda t: "web beat " in t, 3):
            return fail("logs did not resume after clear", screen)

        press(fd, screen, b"\t")
        press(fd, screen, b"s")
        if "Sort: mem" not in screen.text():
            return fail("s did not switch the sidebar sort to memory", screen)
        press(fd, screen, b"s")
        if "Sort: errors" not in screen.text():
            return fail("s did not switch the sidebar sort to errors", screen)
        press(fd, screen, b"s")
        if "Sort: mem" in screen.text() or "Sort: errors" in screen.text():
            return fail("s did not cycle the sidebar sort back to name", screen)
        press(fd, screen, b"v")
        if "cmd: node server.js" not in screen.text():
            return fail("v did not show the service command", screen)
        row = service_row(screen, 39101)
        if "running" not in row:
            return fail(f"verbose command pushed status off the service row: {row!r}", screen)
        press(fd, screen, b"v")
        if "cmd: node server.js" in screen.text():
            return fail("v did not hide the service command", screen)
        press(fd, screen, b"\t")

        press(fd, screen, b"o")
        if not wait_until(fd, screen, lambda t: "Open in browser" in t, 3):
            return fail("o did not open the browser modal", screen)
        opened = screen.text()
        if "web :39102" not in opened or "api :39101" in opened:
            return fail("open modal did not list only the web service", screen)
        press(fd, screen, b"\x1b")
        if "Open in browser" in screen.text():
            return fail("Esc did not close the browser modal", screen)

        press(fd, screen, b"f")
        if not wait_until(fd, screen, lambda t: "Filter by service" in t, 3):
            return fail("f did not reopen the filter modal", screen)
        press(fd, screen, b"web")
        if not wait_until(fd, screen, lambda t: "Filter by service [web]" in t, 3):
            return fail("typing web did not show the filter query", screen)
        press(fd, screen, b"\x1b")
        if "Filter by service [web]" in screen.text() or "Filter by service" not in screen.text() or "api :39101" not in screen.text():
            return fail("first Esc did not clear the filter query", screen)
        press(fd, screen, b"\x1b")
        if "Filter by service" in screen.text():
            return fail("second Esc did not close the filter modal", screen)

        press(fd, screen, b"f")
        if not wait_until(fd, screen, lambda t: "Filter by service" in t, 3):
            return fail("f did not open the filter modal before q", screen)
        press(fd, screen, b"q")
        if not alive(pid):
            return fail("q quit the TUI while the filter modal was open", screen)
        if "Filter by service [q]" not in screen.text():
            return fail("q was not typed into the open filter modal", screen)
        press(fd, screen, b"\x1b")
        press(fd, screen, b"\x1b")
        if "Filter by service" in screen.text():
            return fail("Esc did not close the filter modal after q", screen)

        if "api tick 1" in screen.text():
            return fail("api tick 1 was still on screen before restart", screen)
        press(fd, screen, b"r")
        if not wait_until(fd, screen, lambda t: "Restart service" in t, 3):
            return fail("r did not open the restart modal", screen)
        press(fd, screen, b"api")
        if not wait_until(fd, screen, lambda t: "api :39101" in t and "web :39102" not in t, 3):
            return fail("typing api did not narrow the restart list", screen)
        press(fd, screen, b"\r", 0.4)
        if not wait_until(fd, screen, lambda t: "api tick 1" in t, 15):
            return fail("restart did not bring the api back", screen)
        if not port_answers(39101) or "running" not in service_row(screen, 39101):
            return fail("restarted api is not listening", screen)
        if not port_answers(39102) or "running" not in service_row(screen, 39102):
            return fail("restarting api stopped the web service", screen)

        press(fd, screen, b"q", 0.2)
        if not wait_exit(pid, fd, 8):
            return fail("q did not quit the TUI", screen)
        for port in PORTS:
            if not port_free(port):
                return fail(f"q left port {port} held", screen)
    finally:
        stop(pid, fd)

    pid, fd, screen, ok = boot(28, 80, home, True)
    try:
        if not ok:
            return fail("80-col boot never showed both services", screen)
        if sidebar_width(screen) != 36:
            return fail(f"80-col sidebar width {sidebar_width(screen)}, expected 36", screen)
        row = service_row(screen, 39101)
        if "running" not in row:
            return fail(f"80-col status left the service row: {row!r}", screen)
        if "x" * 40 in screen.text():
            return fail("80-col long log was not clipped", screen)
        wide = next((line for line in screen.lines() if "web wide" in line), "")
        if "…" not in wide or "界" * 20 in screen.text():
            return fail(f"80-col wide log was not clipped: {wide!r}", screen)
        row = service_row(screen, 39101)
        if "running" not in row:
            return fail(f"wide log wrapped the sidebar row: {row!r}", screen)
        press(fd, screen, b"f")
        if not wait_until(fd, screen, lambda t: "Filter by service" in t, 3):
            return fail("f did not open the filter modal at 80 columns", screen)
        os.write(fd, b"\x03")
        if not wait_exit(pid, fd, 8):
            return fail("Ctrl+C did not quit while the filter modal was open", screen)
    finally:
        stop(pid, fd)

    pid, fd, screen, ok = boot(28, 79, home, False)
    try:
        if not ok:
            return fail("79-col boot never showed both services", screen)
        if "Stats" in screen.text():
            return fail("sidebar should start hidden below 80 columns", screen)
        press(fd, screen, b"b")
        if sidebar_width(screen) != 36:
            return fail("b did not show the sidebar at 79 columns", screen)
        row = service_row(screen, 39101)
        if "running" not in row:
            return fail(f"79-col status left the service row: {row!r}", screen)
        press(fd, screen, b"b")
        press(fd, screen, b"\t")
        if "s Sort" in screen.text() or "Stats" in screen.text():
            return fail("Tab focused the sidebar while it was hidden", screen)
    finally:
        stop(pid, fd)

    for port in PORTS:
        if not port_free(port):
            print(f"port {port} still held after quit", file=sys.stderr)
            return 1
    print("tui sidebar e2e ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())

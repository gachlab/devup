#!/usr/bin/env python3
"""Drive the real TUI against tests/fixtures/tui-stack and assert the sidebar layout.

Invoked by tests/integration/tui-sidebar.test.ts. Exits 0 only when every frame
check passes and both fixture ports are free after quit.
"""
import codecs
import fcntl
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
                if self.r < self.rows and self.c < self.cols:
                    self.grid[self.r][self.c] = ch
                self.c = min(self.cols - 1, self.c + 1)
            i += 1
        self.buf = s[i:]

    def _csi(self, params, cmd):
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
        return ["".join(row).rstrip() for row in self.grid]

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


def stop(pid, fd):
    try:
        os.write(fd, b"\x03")
    except OSError:
        pass
    deadline = time.time() + 8
    while time.time() < deadline:
        wpid, _status = os.waitpid(pid, os.WNOHANG)
        if wpid == pid:
            return
        time.sleep(0.1)
    os.kill(pid, signal.SIGTERM)
    time.sleep(0.4)
    try:
        os.kill(pid, signal.SIGKILL)
    except OSError:
        pass
    os.waitpid(pid, 0)


def fail(message, screen):
    print(message, file=sys.stderr)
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
        if needle in line and "│" in line:
            return line
    return ""


def boot(rows, cols, home, need_stats):
    pid, fd = spawn(rows, cols, home)
    screen = Screen(rows, cols)
    ok = wait_until(
        fd, screen,
        lambda t: "web payload" in t and "web tick 20" in t and (not need_stats or ("39101" in t and "39102" in t)),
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
        payload = next((line for line in screen.lines() if "api payload" in line), "")
        if "…" not in payload or "x" * 80 in screen.text():
            return fail(f"120-col long log was not clipped: {payload!r}", screen)
        if "Tab Switch" not in screen.text():
            return fail("logs footer is missing Tab", screen)
        ticks = []
        for line in screen.lines():
            if "web tick " in line:
                ticks.append(int(line.split("web tick ", 1)[1].split()[0]))
        if not ticks or any(n not in ticks for n in range(ticks[0], ticks[-1] + 1)):
            return fail(f"visible web ticks are not contiguous: {ticks}", screen)

        os.write(fd, b"\x1b[A")
        read_for(fd, screen, 0.5)
        if "[SCROLL]" not in screen.text() or "[PAUSED]" not in screen.text():
            return fail("scrolling the logs did not show SCROLL and PAUSED", screen)
        os.write(fd, b"\x05")
        read_for(fd, screen, 0.4)

        os.write(fd, b"f")
        read_for(fd, screen, 0.5)
        modal = screen.text()
        if "Filter by service" not in modal or "api :39101" not in modal or "web :39102" not in modal:
            return fail("filter modal hid a service", screen)
        if "System:" not in modal or "└" not in modal:
            return fail("filter modal covered the panel chrome", screen)
        os.write(fd, b"\x1b")
        read_for(fd, screen, 0.5)

        os.write(fd, b"b")
        read_for(fd, screen, 0.5)
        if "Stats" in screen.text() or sidebar_width(screen) != 120:
            return fail("b did not hide the sidebar", screen)
        if "Tab Switch" in screen.text():
            return fail("hidden sidebar still lists Tab", screen)

        os.write(fd, b"b")
        read_for(fd, screen, 0.5)
        if sidebar_width(screen) != 60:
            return fail("b did not restore the 60-col sidebar", screen)

        os.write(fd, b"\t")
        read_for(fd, screen, 0.5)
        if "s Sort" not in screen.text():
            return fail("Tab did not focus the sidebar", screen)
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
    finally:
        stop(pid, fd)

    pid, fd, screen, ok = boot(28, 79, home, False)
    try:
        if not ok:
            return fail("79-col boot never showed both services", screen)
        if "Stats" in screen.text():
            return fail("sidebar should start hidden below 80 columns", screen)
        os.write(fd, b"b")
        read_for(fd, screen, 0.5)
        if sidebar_width(screen) != 36:
            return fail("b did not show the sidebar at 79 columns", screen)
        row = service_row(screen, 39101)
        if "running" not in row:
            return fail(f"79-col status left the service row: {row!r}", screen)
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

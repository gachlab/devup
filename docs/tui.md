# TUI tour

The whole keyboard surface and what each panel shows.

## Layout

```
┌ 📦 MyApp — devup — 12 services (lazy)  · tip: press / to search ──────┐
│ Stats          │ Logs [filter:api] /error [PAUSED] 432 lines          │
│ APIs (5)       │ 10:24:13 [api      ] Listening on port 3000          │
│ ● api    3000  │ 10:24:13 [api      ] Connected to mongo              │
│ ✖ files  3013  │ 10:24:14 [web      ] vite v5 ready in 423 ms         │
│ Webs (7)       │ …                                                    │
│ ● app    4200  │                                                      │
├────────────────┴──────────────────────────────────────────────────────┤
│ System: 8c Load 1.42 RAM 6.2/16.0GB │ Stack: CPU 12.5% RAM 1.1 GB     │
│ q Quit  Tab Switch  b Sidebar  ↑↓ Scroll  / Search  f Filter  …      │
└───────────────────────────────────────────────────────────────────────┘
```

Top: project header. Left: Stats sidebar with APIs and Webs. Right: logs. Bottom: system/stack status line, then a shortcuts bar that lists only the keys for the focused surface. `b` hides and shows the sidebar; below 80 columns it starts hidden.

## Keybindings

| Key | Action |
|---|---|
| `q` / `Ctrl+C` | Quit. Stops every spawned process (kill-tree). Hits the cleanup grace window (3 s) before SIGKILL. `Ctrl+C` works with a modal open too |
| `Tab` | Switch focus between Logs and the Stats sidebar (no-op while the sidebar is hidden) |
| `b` | Hide or show the Stats sidebar |
| `↑` / `↓` | Scroll the focused panel by 1 line/row |
| `PgUp` / `PgDn` (or `[` / `]`, `Ctrl+B` / `Ctrl+F`) | Page up / page down (10 lines) |
| `Ctrl+A` / `Ctrl+E` | Jump to top / bottom of the focused panel |
| `f` | Open the service-filter modal (logs panel) |
| `L` | Cycle log level filter: `all → error → warn+error → all` |
| `a` | Show all logs (clears filter / search / level filter) |
| `/` | Open the search input (accepts `/pattern/flags` regex) |
| `p` | Pause/resume log output (auto-paused while scrolled up) |
| `t` | Toggle timestamps in the logs panel |
| `c` | Clear the logs buffer (does NOT delete the persistent log files) |
| `s` | Cycle stats sort mode: `name → memory → errors → name` |
| `r` | Open the restart modal |
| `o` | Open a web service in the browser (TLS-aware when `--proxy` is active) |
| `e` | Toggle a service between local and the remote environment |
| `v` | Toggle verbose stats (show resolved `cmd`/args/env per service) |
| `T` | Toggle reverse-proxy config sync (writes / pauses the file) |

Service-picker modals (`f`, `r`, `o`, `e`) accept typed characters for fuzzy filtering.

## Logs panel

What you see:

- **Header label**: `Logs [filter] /searchTerm (invalid regex) [level: error] [PAUSED] [SCROLL] N lines (start-end/total)`.
- **Lines**: `[time] [service-name] message`. Time is shown when `t` is on. Service name is color-tagged.
- **Search highlight**: matched substrings get a magenta background.
- **Level filter**: when active, only lines whose detected level matches are shown (see [Health checks](./health-checks.md) for the level grammar).

Behaviors:

- **Auto-scroll**: at the bottom, the panel follows the latest line as new logs arrive.
- **Auto-pause**: scrolling up automatically pauses the log stream so the line you're reading doesn't jump under your cursor. Returning to the bottom (`Ctrl+E`) resumes.
- **Filter by service** (`f`): pick from a fuzzy-filterable modal. The panel border tints to that service's color so you remember context after `Tab`'ing away.
- **Filter by level** (`L`): cycle through all → error → warn+error → all. Error keywords include `error`, `fail(ed|ure)`, `fatal`, `exception`, `crash(ed)`, plus devup's own `❌`/`✗`/`⛔` markers.
- **Search** (`/`): substring by default, vim-style regex when you wrap the term in slashes (`/error: \w+/`). Invalid regex falls back to a substring search for the pattern and surfaces `(invalid regex)` in the header. The `g` and `y` flags are ignored: they would make matching stateful.
- **Clear** (`c`): truncates the in-memory buffer (keeps the persistent log files on disk intact).

## Stats panel

A left sidebar, one column: APIs, then Webs. Compact rows show health, name, port and status. CPU, memory, errors, restarts and uptime appear when the sidebar is wide enough. Each row:

```
H Service          Port  Status    CPU    Mem   Err Rst   Up
● auth-api          3002 running    1.2%  84MB  0   0    23m
● app-api           3000 running   12.5% 256MB  0   1     5m
✖ files-api         3013 looping    0%    -   23   3      -
○ files-svc         3025 idle        -    -    0   0      -
```

- **H (Health)**: `●` (filled) for running, `○` (hollow) for idle/lazy, `✖` (bold red) for crash-looped.
- **Status**: `starting`, `running`, `stopped`, `crashed`, `idle`, `timeout`, `looping` (when restarts exhausted).
- **Port**: the public port. Lazy services listen here but the real service runs on `port + 10000`.
- **CPU / Mem**: refreshed every 3 s via platform-native `ps` (Unix) or CIM (Windows), summed over the service's whole process tree — the server under an `npm run dev` wrapper, not the wrapper. Stopped and crashed services show nothing.
- **Err / Rst**: cumulative errors / restarts since spawn.
- **Up**: uptime since the current spawn (resets on restart).

Sort with `s`: `name` → `mem` (highest first) → `errors` (highest first) → back to `name`.

Verbose mode (`v`) adds two indented dim lines per row:

```
● orders-api 3031 running …
   cmd: node --max-old-space-size=256 dist/index.js
   env: DATABASE_URL=postgres://... API_KEY=***
```

Secret-looking keys (token / password / secret / key / auth, case-insensitive) are redacted to `***`.

A `⚠ N need attention` counter appears on the status line when at least one service is crash-looped. Press `r` and pick the looping service to give it a fresh restart budget.

A `⚠ RAM N%` banner appears when system RAM crosses 80 %, with the top three memory consumers listed. Hysteresis: it stays until usage drops below 75 %.

## Contextual tips

devup surfaces a one-liner in the project header in three teachable moments:

- More than 1000 log lines and no active search → "tip: press / to search in logs"
- More than 500 log lines and no active service filter → "tip: press f to filter logs by service"
- At least one service in crash-loop → "tip: press r to restart, or check the log of the failing service"

Each tip shows at most once per session and auto-clears after 12 s. They're meant as gentle nudges, not nagging — once you've seen one, it's gone.

## What devup does on quit

- `q` or `Ctrl+C` triggers cleanup — and so do closing the terminal (SIGHUP), a `kill` (SIGTERM) and an uncaught error.
- Every spawned process gets a `kill -<pid>` (process-group kill on Unix, `taskkill /T /F` on Windows).
- devup waits up to 3 s for the processes to exit.
- After that grace, sends SIGKILL to anything still alive.
- Lazy proxies are destroyed (TCP sockets closed, pending clients disconnected).
- External `stopCmd`s are run (best-effort, 10 s cap each).
- Unix socket control plane is closed (the socket file is removed).
- Log file streams are flushed and closed.
- Then `process.exit(0)`.

Cleanup runs once, however many ways it is triggered: a second `Ctrl+C` or signal is ignored rather than force-exiting, because exiting mid-cleanup is what leaves detached services running. Every step is bounded (3 s grace + 1 s after SIGKILL, 10 s per `stopCmd`). If devup itself is wedged, `kill -9` it and check for leftovers with `devup status`.

## Resizing the terminal

devup listens for the `resize` event and recomputes the panel size. The sidebar is a left column; logs take the rest. On a wide terminal the sidebar grows enough to show CPU, memory, errors, restarts and uptime. Below 80 columns the sidebar starts hidden. For a very short terminal (less than ~12 rows) the panels still render but most services may not be visible at once — use `↑`/`↓` to scroll.

## Not-TTY mode

If devup is launched without a real TTY (piped output, CI) the TUI doesn't render. Use `--once` for a controlled boot+exit cycle or the standalone subcommands (`devup logs`, `devup status`) instead.

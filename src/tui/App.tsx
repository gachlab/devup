import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Box, Text } from 'ink';
import type { Platform } from '../platform/types.js';
import type { DevStackConfig, ServiceConfig } from '../config/types.js';
import type { CliArgs } from '../config/cli.js';
import type { ProxyConfigProvider, ProxyOpts } from '../proxy-config/types.js';
import type { LogSink } from '../process/log-sink.js';
import { useProcessManager } from './hooks/useProcessManager.js';
import { useKeyBindings } from './hooks/useKeyBindings.js';
import { useProxySync } from './hooks/useProxySync.js';
import { useTerminalSize } from './hooks/useTerminalSize.js';
import { useLogsPause } from './hooks/useLogsPause.js';
import { useControlPlane } from './hooks/useControlPlane.js';
import { useHotReload } from './hooks/useHotReload.js';
import { useContextualTips } from './hooks/useContextualTips.js';
import { useBootSequence } from './hooks/useBootSequence.js';
import { LogsPanel } from './LogsPanel.js';
import { StatsPanel } from './StatsPanel.js';
import { StatusBar } from './StatusBar.js';
import { StatusLine } from './StatusLine.js';
import { ServiceList } from './ServiceList.js';
import { SearchInput } from './SearchInput.js';
import { displayWidth } from './display-width.js';
import { SIDEBAR_METRICS_WIDTH, SIDEBAR_WIDTH, theme } from './theme.js';
import type { RemoteProxy } from '../remote/proxy.js';
import { switchService } from '../remote/switch.js';
import { bootEnvName, resolveToggle } from '../remote/toggle.js';
import type { LazyProxy } from '../lazy/proxy.js';
import { stopExternals, type ExternalProc } from '../process/external.js';
import { onFatal } from '../process/teardown.js';
import { restartService } from '../process/restart-service.js';
import { resolveRemote } from '../remote/classifier.js';

/** Builds the URL to open in the browser when the user picks a service.
 *  Honors the proxy + TLS settings: if --proxy is active and the service has
 *  a route, opens https://<sub>.<domain>; otherwise falls back to http://localhost:<port>. */
export function buildServiceUrl(
  name: string,
  port: number,
  proxyActive: boolean,
  proxyOpts: ProxyOpts | null,
): string {
  if (proxyActive && proxyOpts) {
    const sub = proxyOpts.routes[name];
    if (sub !== undefined) {
      const host = sub ? `${sub}.${proxyOpts.domain}` : proxyOpts.domain;
      const scheme = proxyOpts.tls ? 'https' : 'http';
      return `${scheme}://${host}`;
    }
  }
  return `http://localhost:${port}`;
}

interface Props {
  config: DevStackConfig;
  services: ServiceConfig[];
  cliArgs: CliArgs;
  platform: Platform;
  env: Record<string, string>;
  baseCwd: string;
  proxyProvider: ProxyConfigProvider | null;
  proxyOpts: ProxyOpts | null;
  logSink: LogSink | null;
}

export function App({ config, services, cliArgs, platform, env, baseCwd, proxyProvider, proxyOpts, logSink }: Props) {
  const { rows, columns } = useTerminalSize();
  const maxNameLen = Math.max(...services.map(s => displayWidth(s.name)), 10);

  // Declared before the manager so it can tear a proxy down as part of removal.
  const lazyProxies = useRef<Map<string, LazyProxy>>(new Map());
  const remoteProxies = useRef<Map<string, RemoteProxy>>(new Map());
  const pm = useProcessManager(platform, baseCwd, env, logSink, lazyProxies, remoteProxies);
  const remoteBanner = [...pm.states.values()].some(s => s.remote && !s.remote.readOnly) ? 1 : 0;
  const externals = useRef<ExternalProc[]>([]);
  const bootAbort = useRef(new AbortController());

  const kb = useKeyBindings({
    onQuit: () => { void shutdown(); },
    onClearLogs: pm.clearLogs,
    onToggleProxy: () => {},
    initialProxyEnabled: !!proxyProvider && !!proxyOpts,
    columns,
  });

  // Both memoised because they are `useControlPlane` effect deps, and a fresh
  // object per render tears the socket server down and rebuilds it. Log lines
  // are batched (`LOG_FLUSH_MS`), but a filter or a resize still re-renders,
  // and a fresh object here would rebuild the socket on those too.
  //
  // `config.profiles ?? {}` is the one that bites in practice: with no
  // `profiles` in the config — the common case — the `{}` is new every render.
  const proxyCtx = useMemo(
    () => (proxyProvider && proxyOpts ? { provider: proxyProvider, opts: proxyOpts } : null),
    [proxyProvider, proxyOpts],
  );
  const profiles = useMemo(() => config.profiles ?? {}, [config.profiles]);
  // A ref read through a stable getter, not the boolean: passing the value
  // would make it a `useControlPlane` effect dependency, and every press of
  // `p` would tear down and rebuild the socket server — the churn #79 fixed.
  const proxyEnabledRef = useRef(kb.proxyEnabled);
  proxyEnabledRef.current = kb.proxyEnabled;
  const proxyActive = useCallback(() => proxyEnabledRef.current, []);
  const socketServer = useControlPlane(pm.manager, config.name, logSink, pm.pushLog, pm.logBus, pm.stateBus, pm.removedBus, lazyProxies, remoteProxies, config, env, platform, proxyCtx, profiles, proxyActive, cliArgs.instance);

  // One teardown, however many ways in: `q`, Ctrl+C, a signal and a crash can
  // all arrive close together, and running it twice destroys proxies and
  // closes the log sink under the first run.
  const teardownRun = useRef<Promise<void> | null>(null);
  const teardown = useCallback((): Promise<void> => {
    teardownRun.current ??= (async () => {
      bootAbort.current.abort();
      lazyProxies.current.forEach(p => p.destroy());
      remoteProxies.current.forEach(p => p.destroy());
      await socketServer.current?.close();
      await pm.cleanup();
      if (externals.current.length) {
        await stopExternals(externals.current, platform, {
          baseCwd, env,
          onLog: (svc, msg) => pm.pushLog(`ext:${svc}`, msg, 12),
        });
        externals.current = [];
      }
      // Routes to a stack that is going away. `process.exit` skips effect
      // cleanups, so useProxySync's own clear never runs on quit.
      if (proxyProvider && proxyOpts && proxyEnabledRef.current) {
        try { proxyProvider.clear(proxyOpts); } catch { /* best-effort on the way out */ }
      }
      await logSink?.close();
    })();
    return teardownRun.current;
  }, [pm, logSink, platform, baseCwd, env, socketServer, proxyProvider, proxyOpts]);

  const shutdown = useCallback(async () => {
    await teardown();
    process.exit(0);
  }, [teardown]);

  // Ink only sees Ctrl+C as a key while stdin is a raw TTY. Closing the
  // terminal (SIGHUP), a `kill` (SIGTERM), SIGINT without a TTY, or a throw
  // anywhere in the app all bypassed `shutdown` — and every service, detached
  // in its own process group, kept running with its port.
  const teardownRef = useRef(teardown);
  teardownRef.current = teardown;
  useEffect(() => onFatal(() => teardownRef.current()), []);

  // The run's own selection, not the whole file: a reload that diffs the file
  // starts what `--skip` / `--profile` left out. The remote split is decided
  // once, here, the way the boot decides it — index.ts has already exited on
  // a `--remote` that does not resolve, so this cannot throw.
  const { managed, remoteAtBoot } = useMemo(() => {
    const local = resolveRemote(config, services, cliArgs.remote)?.local ?? services;
    return {
      managed: local,
      remoteAtBoot: new Set(services.filter(s => !local.includes(s)).map(s => s.name)),
    };
  }, [config, services, cliArgs.remote]);
  useHotReload(pm.manager, cliArgs, baseCwd, pm.pushLog, managed, lazyProxies, remoteAtBoot);
  useLogsPause(pm.setPaused, kb.logsPaused, kb.logsScrollOffset);
  const activeTip = useContextualTips(pm.logs.length, !!kb.searchTerm, !!kb.logFilter, pm.states);
  useProxySync(proxyProvider, proxyOpts, pm.states, kb.proxyEnabled, msg => pm.pushLog('devup', msg, 5), lazyProxies);
  useBootSequence(pm.manager, config, services, cliArgs, platform, env, baseCwd,
    { lazyProxies, remoteProxies, externals, bootAbort }, pm.pushLog);

  const handleFilterSelect = useCallback((name: string) => kb.setFilter(name), [kb]);
  // Through `restartService`, like the control plane's `restart`. The
  // manager's own `restart` sleeps a fixed 1.5 s, skips the port check and goes
  // around a lazy service's proxy — whose next request then starts a second
  // process. And its result is said: `ok: false` used to vanish.
  const handleRestartSelect = useCallback((name: string) => {
    kb.setModal('none');
    const mgr = pm.manager;
    if (!mgr) return;
    const ci = pm.states.get(name)?.colorIdx ?? 0;
    // Caught: a rejection left unhandled reaches `onFatal`, which tears the
    // whole stack down over one service's restart.
    void restartService(mgr, lazyProxies.current, name).then(res => {
      if (res.skippedIdle) pm.pushLog(name, '💤 idle — nothing to restart; the next request starts it', ci);
      else if (res.skippedRemote) pm.pushLog(name, `🌐 served from ${res.skippedRemote} — nothing to restart here`, ci);
      // The causes that log nothing of their own are the timeouts: it did not
      // exit within 5 s of SIGTERM, or did not open its port within 45 s.
      else if (!res.ok) pm.pushLog(name, `✗ restart failed — it did not stop within 5 s, or did not come up; \`devup logs ${name}\` has the rest`, ci);
    }, (e: unknown) => pm.pushLog(name, `✗ restart failed: ${(e as Error).message}`, ci));
  }, [pm, kb]);
  const handleRemoteSelect = useCallback((name: string) => {
    kb.setModal('none');
    const st = pm.states.get(name);
    if (!st || !pm.manager) return;
    const target = resolveToggle(config, !!st.remote, bootEnvName(cliArgs.remote));
    if ('error' in target) { pm.pushLog(name, `⚠ ${target.error}`, st.colorIdx); return; }
    void switchService({
      mgr: pm.manager, config,
      remoteProxies: remoteProxies.current,
      lazyProxies: lazyProxies.current,
      processEnv: env,
      onLog: pm.pushLog,
    }, name, target.envName).then(res => {
      if (!res.ok) pm.pushLog(name, `✗ ${res.error ?? 'switch failed'}`, st.colorIdx);
    }, (e: unknown) => {
      pm.pushLog(name, `✗ switch failed: ${(e as Error).message}`, st.colorIdx);
    });
  }, [pm, kb, config, cliArgs.remote, env]);
  const handleOpenSelect = useCallback((name: string) => {
    const st = pm.states.get(name);
    if (st) {
      // The public port (hazard §3): a lazy service's `port` is the internal
      // one, which refuses connections while it sleeps instead of waking it.
      // `kb.proxyEnabled`, not `--proxy`: with sync toggled off the file has
      // just been cleared, and the domain URL leads to a 404.
      const url = buildServiceUrl(name, st.svc.originalPort ?? st.svc.port, kb.proxyEnabled, proxyOpts);
      platform.openBrowser(url);
    }
    kb.setModal('none');
  }, [pm, platform, kb, cliArgs.proxy, proxyOpts]);

  const icon = config.icon ?? '📦';
  const modeLabel = cliArgs.lazy && config.lazy ? 'lazy' : 'normal';

  // Compact by default. On a wide terminal the sidebar grows enough to show
  // CPU / mem / err / rst / up, which the issue asked for when width allows.
  const sidebarWidth = columns >= 120
    ? Math.min(SIDEBAR_METRICS_WIDTH, columns - 40)
    : Math.min(SIDEBAR_WIDTH, Math.max(24, columns - 24));
  const logsWidth = kb.sidebarVisible ? Math.max(20, columns - sidebarWidth) : columns;
  const webCount = [...pm.states.values()].filter(s => s.svc.type === 'web').length;
  // Search is a 3-row box. A service picker is border, title, one row per
  // choice, and the help line. Leaving these out draws the modal on top of
  // the panels and the terminal drops rows from both.
  const modalRows = kb.modal === 'none' ? 0
    : kb.modal === 'search' ? 3
    : kb.modal === 'open' ? 4 + Math.max(1, webCount)
    : 4 + Math.max(1, pm.states.size);
  const bodyHeight = Math.max(4, rows - 3 - remoteBanner - modalRows); // header + status + shortcuts

  return (
    <Box flexDirection="column" height={rows} width={columns} backgroundColor={theme.canvas}>
      <Box>
        <Text bold color={theme.accent}> {icon} {config.name} — devup — {services.length} services ({modeLabel}) </Text>
        {activeTip && <Text color={theme.muted}> · {activeTip}</Text>}
      </Box>

      <Box flexDirection="row" height={bodyHeight} width={columns}>
        {kb.sidebarVisible && (
          <StatsPanel
            states={pm.states} stats={pm.stats} sortMode={kb.sortMode}
            maxNameLen={maxNameLen} height={bodyHeight} width={sidebarWidth}
            focused={kb.panel === 'stats'}
            scrollOffset={kb.statsScrollOffset} resetScroll={kb.resetStatsScroll} onMaxOffset={kb.setStatsMaxOffset}
            verbose={kb.verboseStats}
          />
        )}
        <LogsPanel
          logs={pm.logs} filter={kb.logFilter} searchTerm={kb.searchTerm}
          paused={kb.logsPaused || kb.logsScrollOffset > 0} showTimestamps={kb.showTimestamps}
          maxNameLen={maxNameLen} height={bodyHeight} width={logsWidth} focused={kb.panel === 'logs'}
          scrollOffset={kb.logsScrollOffset} resetScroll={kb.resetLogsScroll} onMaxOffset={kb.setLogsMaxOffset}
          levelFilter={kb.levelFilter}
          filteredColorIdx={kb.logFilter ? (pm.states.get(kb.logFilter)?.colorIdx ?? null) : null}
        />
      </Box>

      {kb.modal === 'filter' && (
        <ServiceList title="Filter by service" services={pm.states} onSelect={handleFilterSelect} onClose={() => kb.setModal('none')} />
      )}
      {kb.modal === 'restart' && (
        <ServiceList title="Restart service" services={pm.states} onSelect={handleRestartSelect} onClose={() => kb.setModal('none')} />
      )}
      {kb.modal === 'remote' && (
        <ServiceList title="Local ⇄ remote" services={pm.states} onSelect={handleRemoteSelect} onClose={() => kb.setModal('none')} />
      )}
      {kb.modal === 'open' && (
        <ServiceList title="Open in browser" services={pm.states} onSelect={handleOpenSelect} onClose={() => kb.setModal('none')} filterType="web" />
      )}
      {kb.modal === 'search' && (
        <SearchInput onSubmit={kb.setSearch} onClose={() => kb.setModal('none')} />
      )}

      <StatusLine states={pm.states} stats={pm.stats} sortMode={kb.sortMode} />
      <StatusBar modal={kb.modal} panel={kb.panel} sidebarVisible={kb.sidebarVisible} />
    </Box>
  );
}

import React, { useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import type { ProcessState } from '../process/types.js';
import type { ServiceStats } from './hooks/useProcessManager.js';
import { fmtUptime, sortServiceNames, tagColors, redactSecrets, buildProcessArgs, nextRamBannerVisibility } from '../utils.js';
import { isCrashLooped } from './crash-loop.js';
import { fitColumns } from './display-width.js';
import { sidebarShowsMetrics, theme } from './theme.js';
import os from 'node:os';

interface Props {
  states: Map<string, ProcessState>;
  stats: Map<string, ServiceStats>;
  sortMode: string;
  maxNameLen: number;
  height: number;
  width?: number;
  focused: boolean;
  scrollOffset: number;
  resetScroll: () => void;
  /** Told how far this panel can scroll, so the key handler can clamp to it. */
  onMaxOffset?: (max: number) => void;
  verbose?: boolean;
}

const H: Record<string, { c: string; color: string }> = {
  up: { c: '●', color: theme.ok }, wait: { c: '●', color: theme.warn },
  down: { c: '●', color: theme.err }, idle: { c: '○', color: theme.idle },
};

/** How a remote service reads in the status column.
 *
 *  It replaces `running`, which would be true and useless: what matters about
 *  this row is that the process is not here and that a request typed against
 *  its port lands in a shared environment. `ro` marks the ones that refuse
 *  writes — the quiet case, and the rare one, since `readOnly` is off by
 *  default. */
export function remoteLabel(remote: { envName: string; readOnly: boolean }): string {
  const suffix = remote.readOnly ? ' ro' : '';
  return `→${remote.envName}${suffix}`.slice(0, 8);
}

function healthColor(health: string): string {
  return (H[health] ?? H['down']!).color;
}

function Row({ name, st, stat, ml, verbose, metrics }: {
  name: string; st: ProcessState; stat?: ServiceStats; ml: number; verbose?: boolean; metrics: boolean;
}) {
  const looped = isCrashLooped(st);
  const remote = st.remote;
  // A different glyph, but the health colour is kept: whether the environment
  // answers is still the question the dot exists to answer, and a marker that
  // discarded it would trade one fact for another instead of adding one.
  const indicator = looped
    ? <Text color={theme.err} bold>✖</Text>
    : remote
      ? <Text color={healthColor(st.health)}>◈</Text>
      : <Text color={healthColor(st.health)}>{(H[st.health] ?? H['down']!).c}</Text>;
  const color = tagColors[st.colorIdx % tagColors.length]!;
  const sc = looped ? theme.err : remote ? theme.accent : st.status === 'running' ? theme.ok : st.status === 'starting' ? theme.warn : st.status === 'idle' ? theme.idle : theme.err;
  const statusLabel = looped ? 'looping' : remote ? remoteLabel(remote) : st.status;
  const up = st.startedAt ? fmtUptime(Date.now() - st.startedAt) : '-';
  const port = String(st.svc.originalPort ?? st.svc.port).padStart(5);

  const main = (
    <Text>
      {indicator} <Text color={color}>{fitColumns(name, ml)}</Text> {port} <Text color={sc} bold={looped || (!!remote && !remote.readOnly)}>{statusLabel.padEnd(8)}</Text>
      {metrics && !remote && <> {(stat?.cpu ?? '-').padStart(6)} {(stat?.mem ?? '-').padStart(8)} {String(st.errors).padStart(3)} {String(st.restarts).padStart(3)} {up.padStart(6)}</>}
      {metrics && remote && <> {'-'.padStart(6)} {'-'.padStart(8)} {String(st.errors).padStart(3)} {String(st.restarts).padStart(3)} {up.padStart(6)}</>}
    </Text>
  );

  if (!verbose) return main;

  if (remote) {
    return (
      <Box flexDirection="column">
        {main}
        <Text color={theme.muted} wrap="truncate-end">   → {remote.target}{remote.readOnly ? ' (read-only)' : ''}</Text>
      </Box>
    );
  }

  const resolvedArgs = buildProcessArgs(st.svc).join(' ');
  const env = redactSecrets(st.svc.extraEnv);
  const envStr = Object.entries(env).map(([k, v]) => `${k}=${v}`).join(' ');
  return (
    <Box flexDirection="column">
      {main}
      <Text color={theme.muted} wrap="truncate-end">   cmd: {st.svc.cmd} {resolvedArgs}</Text>
      {envStr && <Text color={theme.muted} wrap="truncate-end">   env: {envStr}</Text>}
    </Box>
  );
}

type Line =
  | { kind: 'group'; label: string }
  | { kind: 'svc'; name: string };

/** Rows one sidebar line occupies. Verbose services add the command, and the env when there is one. */
export function statsLineRows(line: { kind: 'group' | 'svc'; name?: string }, verbose: boolean, states: Map<string, ProcessState>): number {
  if (line.kind === 'group' || !verbose || !line.name) return 1;
  const st = states.get(line.name);
  if (!st) return 1;
  if (st.remote) return 2;
  return Object.keys(redactSecrets(st.svc.extraEnv)).length > 0 ? 3 : 2;
}

function rowsFrom(lines: Line[], start: number, verbose: boolean, states: Map<string, ProcessState>): number {
  let rows = 0;
  for (let i = start; i < lines.length; i++) rows += statsLineRows(lines[i]!, verbose, states);
  return rows;
}

/** First index of the last page: the earliest start whose tail still fits. */
export function statsMaxOffset(lines: Line[], contentHeight: number, verbose: boolean, states: Map<string, ProcessState>): number {
  if (rowsFrom(lines, 0, verbose, states) <= contentHeight) return 0;
  for (let start = 1; start < lines.length; start++) {
    if (rowsFrom(lines, start, verbose, states) <= contentHeight) return start;
  }
  return Math.max(0, lines.length - 1);
}

export const StatsPanel = React.memo(function StatsPanel({ states, stats, sortMode, maxNameLen, height, width = 36, focused, scrollOffset, resetScroll, onMaxOffset, verbose = false }: Props) {
  const names = [...states.keys()];
  const stObj = Object.fromEntries([...states].map(([k, v]) => [k, { errors: v.errors }]));
  const statsObj = Object.fromEntries([...stats].map(([k, v]) => [k, v]));

  const apis = sortServiceNames(names.filter(n => states.get(n)!.svc.type === 'api'), sortMode, statsObj, stObj);
  const webs = sortServiceNames(names.filter(n => states.get(n)!.svc.type === 'web'), sortMode, statsObj, stObj);

  const lines: Line[] = [
    { kind: 'group', label: `APIs (${apis.length})` },
    ...apis.map(name => ({ kind: 'svc' as const, name })),
    { kind: 'group', label: `Webs (${webs.length})` },
    ...webs.map(name => ({ kind: 'svc' as const, name })),
  ];

  const writableRemotes = [...states.values()].filter(s => s.remote && !s.remote.readOnly);
  const remoteEnvs = [...new Set(writableRemotes.map(s => s.remote!.envName))];

  const totalGB = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);
  const usedGB = (parseFloat(totalGB) - os.freemem() / 1024 / 1024 / 1024).toFixed(1);
  const ramPct = (parseFloat(usedGB) / parseFloat(totalGB)) * 100;
  const [ramBanner, setRamBanner] = useState(false);
  useEffect(() => {
    setRamBanner(prev => nextRamBannerVisibility(ramPct, prev));
  }, [ramPct]);

  const topConsumers = ramBanner
    ? [...stats.entries()]
        .map(([n, s]) => ({ name: n, mb: parseFloat(s.mem) || 0 }))
        .sort((a, b) => b.mb - a.mb)
        .slice(0, 3)
    : [];

  const bannerRows = (writableRemotes.length > 0 ? 1 : 0) + (ramBanner ? 1 : 0);
  const contentHeight = Math.max(1, height - 2 - 1 - bannerRows);
  const maxRows = statsMaxOffset(lines, contentHeight, verbose, states);
  const effectiveOffset = scrollOffset === Number.MAX_SAFE_INTEGER
    ? maxRows
    : Math.min(scrollOffset, maxRows);
  useEffect(() => { onMaxOffset?.(maxRows); }, [maxRows, onMaxOffset]);

  const visible: Line[] = [];
  let usedRows = 0;
  for (let i = effectiveOffset; i < lines.length; i++) {
    const cost = statsLineRows(lines[i]!, verbose, states);
    if (visible.length > 0 && usedRows + cost > contentHeight) break;
    visible.push(lines[i]!);
    usedRows += cost;
    if (usedRows >= contentHeight) break;
  }

  useEffect(() => {
    resetScroll();
  }, [sortMode, resetScroll]);

  const positionInfo = focused && lines.length > 0
    ? `(${effectiveOffset + 1}-${effectiveOffset + visible.length}/${lines.length})`
    : '';
  const scrolled = effectiveOffset > 0;
  const metrics = sidebarShowsMetrics(width);
  // Inner width minus glyph, port, status, and the metric columns. Names wider
  // than this are sliced: padding by string length leaves a wide name able to wrap.
  const inner = Math.max(1, width - 2);
  const reserved = metrics ? 48 : 17;
  const ml = Math.min(maxNameLen, Math.max(4, inner - reserved));

  return (
    <Box flexDirection="column" flexShrink={0} borderStyle="single" borderColor={focused ? theme.accent : theme.border} height={height} width={width}>
      <Box>
        <Text bold color={theme.accent}> Stats {positionInfo}</Text>
        {scrolled && <Text color={theme.warn}> [SCROLL]</Text>}
        {sortMode !== 'name' && <Text color={theme.muted}> {sortMode}</Text>}
      </Box>
      {writableRemotes.length > 0 && (
        <Box>
          <Text color={theme.accent} bold> {writableRemotes.length} remote → {remoteEnvs.join(', ')}</Text>
        </Box>
      )}
      {ramBanner && (
        <Box>
          <Text color={theme.warn} bold> ⚠ RAM {ramPct.toFixed(0)}%</Text>
          <Text color={theme.warn}> {topConsumers.map(c => c.name).join(', ')}</Text>
        </Box>
      )}
      {visible.map((line, i) => (
        line.kind === 'group'
          ? <Text key={`g-${line.label}`} bold color={theme.muted}> {line.label}</Text>
          : <Row key={line.name} name={line.name!} st={states.get(line.name!)!} stat={stats.get(line.name!)} ml={ml} verbose={verbose} metrics={metrics} />
      ))}
    </Box>
  );
});

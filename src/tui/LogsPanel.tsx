import React, { useEffect, useMemo } from 'react';
import { Box, Text } from 'ink';
import type { LogEntry } from './hooks/useProcessManager.js';
import { tagColors, compileSearchPattern } from '../utils.js';
import { theme } from './theme.js';

/** Border color resolution rules:
 *  - focused wins (accent), so the active-pane affordance is never lost
 *  - filtered + we know the service color → use it (subtle reinforcement)
 *  - otherwise the dim border token */
export function resolveBorder(focused: boolean, filter: string | null, filteredColorIdx: number | null): string {
  if (focused) return theme.accent;
  if (filter && filteredColorIdx !== null && filteredColorIdx >= 0) {
    return tagColors[filteredColorIdx % tagColors.length]!;
  }
  return theme.border;
}

interface Props {
  logs: LogEntry[];
  filter: string | null;
  searchTerm: string | null;
  paused: boolean;
  showTimestamps: boolean;
  maxNameLen: number;
  height: number;
  /** Columns this panel may occupy, border included. Long lines are clipped to it. */
  width?: number;
  focused: boolean;
  scrollOffset: number;
  resetScroll: () => void;
  /** Told how far this panel can scroll, so the key handler can clamp to it. */
  onMaxOffset?: (max: number) => void;
  levelFilter?: 'all' | 'error' | 'warn';
  /** When non-null, used to tint the panel border with the filtered service's tag color
   *  (subtle reinforcement of "you're seeing only this service"). */
  filteredColorIdx?: number | null;
}

/** Keep a log row on one terminal line. The tail is replaced by an ellipsis. */
export function clipLine(text: string, budget: number): string {
  if (budget <= 0) return '';
  if (text.length <= budget) return text;
  if (budget === 1) return '…';
  return text.slice(0, budget - 1) + '…';
}

export function LogsPanel({ logs, filter, searchTerm, paused, showTimestamps, maxNameLen, height, width, focused, scrollOffset, resetScroll, onMaxOffset, levelFilter = 'all', filteredColorIdx = null }: Props) {
  const byService = filter ? logs.filter(l => l.svcName === filter) : logs;
  const filtered = levelFilter === 'all'
    ? byService
    : levelFilter === 'error'
      ? byService.filter(l => l.level === 'error')
      : byService.filter(l => l.level === 'error' || l.level === 'warn');
  const contentHeight = Math.max(1, height - 2);
  const totalLines = filtered.length;

  // scrollOffset = "líneas por encima del fondo": 0 = follow latest, N = N líneas atrás.
  const maxOffset = Math.max(0, totalLines - contentHeight);
  const effectiveOffset = scrollOffset === Number.MAX_SAFE_INTEGER
    ? maxOffset
    : Math.min(scrollOffset, maxOffset);
  const startIndex = Math.max(0, totalLines - contentHeight - effectiveOffset);
  useEffect(() => { onMaxOffset?.(maxOffset); }, [maxOffset, onMaxOffset]);
  const endIndex = Math.min(startIndex + contentHeight, totalLines);
  const visible = filtered.slice(startIndex, endIndex);

  // Reset scroll cuando cambia el filtro o búsqueda — vuelve a seguir lo último.
  useEffect(() => {
    resetScroll();
  }, [filter, searchTerm, resetScroll]);

  const matcher = useMemo(() => compileSearchPattern(searchTerm), [searchTerm]);

  const scrolled = effectiveOffset > 0;
  const inner = width === undefined ? undefined : Math.max(1, width - 2);
  const label = [
    'Logs',
    filter ? `[${filter}]` : '',
    searchTerm ? `/${searchTerm}` : '',
    matcher?.invalid ? '(invalid regex)' : '',
    levelFilter !== 'all' ? `[level: ${levelFilter}${levelFilter === 'warn' ? '+error' : ''}]` : '',
    paused ? '[PAUSED]' : '',
    scrolled ? '[SCROLL]' : '',
    `${filtered.length} lines`,
    focused && totalLines > 0 ? `(${startIndex + 1}-${endIndex}/${totalLines})` : '',
  ].filter(Boolean).join(' ');
  const header = inner === undefined ? ` ${label} ` : clipLine(` ${label} `, inner);

  return (
    <Box flexDirection="column" borderStyle="single" borderColor={resolveBorder(focused, filter, filteredColorIdx)} height={height} width={width} flexGrow={width === undefined ? 1 : 0} flexShrink={1} minWidth={0} overflow="hidden">
      <Box><Text bold color={theme.accent} wrap="truncate-end">{header}</Text></Box>
      {visible.map((entry, i) => {
        const color = tagColors[entry.colorIdx % tagColors.length]!;
        const ts = showTimestamps ? new Date(entry.ts).toLocaleTimeString('en-GB') + ' ' : '';
        const tag = `[${entry.svcName.padEnd(maxNameLen)}]`;
        const prefixLen = (showTimestamps ? ts.length : 0) + tag.length + 1;
        const line = inner === undefined ? entry.text : clipLine(entry.text, inner - prefixLen);
        const isMatch = matcher ? matcher.test(entry.text) : false;
        return (
          <Box key={i} width={inner} overflow="hidden">
            {showTimestamps && <Text color={theme.muted}>{ts}</Text>}
            <Text color={color}>{tag}</Text>
            <Text> </Text>
            {isMatch
              ? <Text backgroundColor={theme.searchBg} color={theme.searchFg}>{line}</Text>
              : <Text color={theme.fg}>{line}</Text>}
          </Box>
        );
      })}
    </Box>
  );
}

import React from 'react';
import { Box, Text } from 'ink';
import os from 'node:os';
import type { ProcessState } from '../process/types.js';
import type { ServiceStats } from './hooks/useProcessManager.js';
import { isCrashLooped } from './crash-loop.js';
import { theme } from './theme.js';

interface Props {
  states: Map<string, ProcessState>;
  stats: Map<string, ServiceStats>;
  sortMode: string;
}

export const StatusLine = React.memo(function StatusLine({ states, stats, sortMode }: Props) {
  const names = [...states.keys()];
  const cpus = os.cpus().length;
  const totalGB = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);
  const usedGB = (parseFloat(totalGB) - os.freemem() / 1024 / 1024 / 1024).toFixed(1);
  const load = os.loadavg()[0]!.toFixed(2);

  let totalCpu = 0, totalMemMB = 0, totalErrors = 0, totalRestarts = 0;
  for (const name of names) {
    const s = stats.get(name);
    if (s) {
      const c = parseFloat(s.cpu); if (!isNaN(c)) totalCpu += c;
      const m = parseFloat(s.mem); if (!isNaN(m)) totalMemMB += m;
    }
    totalErrors += states.get(name)?.errors ?? 0;
    totalRestarts += states.get(name)?.restarts ?? 0;
  }
  const stackMem = totalMemMB >= 1024 ? (totalMemMB / 1024).toFixed(2) + ' GB' : totalMemMB.toFixed(1) + ' MB';
  const loopedCount = [...states.values()].filter(isCrashLooped).length;
  // Standing, not transient. `readOnly` is off by default, so for as long as
  // these rows are on screen a request typed against one of their ports
  // changes data somebody else is looking at. Full width here: the sidebar
  // is too narrow to keep this sentence on one line.
  const writableRemotes = [...states.values()].filter(s => s.remote && !s.remote.readOnly);
  const remoteEnvs = [...new Set(writableRemotes.map(s => s.remote!.envName))];

  return (
    <Box flexDirection="column">
      <Box>
        <Text color={theme.muted} wrap="truncate-end">
          System: {cpus}c Load {load} RAM {usedGB}/{totalGB}GB
          {' │ '}
          Stack: CPU {totalCpu.toFixed(1)}% RAM {stackMem} Err {totalErrors} Rst {totalRestarts} Svcs {names.length}
          {sortMode !== 'name' ? ` │ Sort: ${sortMode}` : ''}
        </Text>
        {loopedCount > 0 && <Text color={theme.err} bold>  ⚠ {loopedCount} need attention</Text>}
      </Box>
      {writableRemotes.length > 0 && (
        <Box>
          <Text color={theme.accent} bold wrap="truncate-end"> {writableRemotes.length} remote → {remoteEnvs.join(', ')} — writes reach it: {writableRemotes.map(s => s.svc.name).join(', ')}</Text>
        </Box>
      )}
    </Box>
  );
});

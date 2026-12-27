import React from 'react';
import { Box, Text } from 'ink';
import type { Modal, Panel } from './hooks/useKeyBindings.js';
import { shortcutsFor } from './shortcuts.js';
import { theme } from './theme.js';

interface Props {
  modal?: Modal;
  panel?: Panel;
  sidebarVisible?: boolean;
}

export const StatusBar = React.memo(function StatusBar({ modal = 'none', panel = 'logs', sidebarVisible = true }: Props) {
  const keys = shortcutsFor({ modal, panel, sidebarVisible });
  return (
    <Box>
      <Text wrap="truncate-end">
        {keys.map((s, i) => (
          <Text key={s.key + s.label}>
            {i > 0 ? <Text color={theme.muted}>  </Text> : null}
            <Text bold color={theme.accent}>{s.key}</Text>
            <Text color={theme.muted}> {s.label}</Text>
          </Text>
        ))}
      </Text>
    </Box>
  );
});

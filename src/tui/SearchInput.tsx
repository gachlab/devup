import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { theme } from './theme.js';

interface Props {
  onSubmit: (term: string | null) => void;
  onClose: () => void;
}

export function SearchInput({ onSubmit, onClose }: Props) {
  const [value, setValue] = useState('');

  useInput((input, key) => {
    if (key.escape) onClose();
    else if (key.return) onSubmit(value.trim() || null);
    else if (key.backspace || key.delete) setValue(v => v.slice(0, -1));
    else if (input && !key.ctrl && !key.meta) setValue(v => v + input);
  }, { isActive: process.stdin.isTTY ?? false });

  return (
    <Box borderStyle="single" borderColor={theme.accent} paddingX={1}>
      <Text bold color={theme.accent}>Search: </Text>
      <Text color={theme.fg}>{value}</Text>
      <Text color={theme.muted}>█</Text>
    </Box>
  );
}

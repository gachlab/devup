import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { render } from 'ink-testing-library';
import React from 'react';
import { StatusLine } from '../../../src/tui/StatusLine.js';
import type { ProcessState } from '../../../src/process/types.js';

test('StatusLine shows system and stack totals', () => {
  const states = new Map<string, ProcessState>();
  const { stdout } = render(<StatusLine states={states} stats={new Map()} sortMode="name" />);
  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('System:'));
  assert.ok(output.includes('Load'));
  assert.ok(output.includes('RAM'));
  assert.ok(output.includes('Stack:'));
  assert.ok(output.includes('Svcs'));
});

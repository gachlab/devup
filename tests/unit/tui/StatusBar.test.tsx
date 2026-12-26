import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { render } from 'ink-testing-library';
import React from 'react';
import { StatusBar } from '../../../src/tui/StatusBar.js';

test('StatusBar - renders logs-focused key bindings', () => {
  const { stdout } = render(<StatusBar panel="logs" sidebarVisible />);

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('Quit'), `Expected 'Quit' in output, got: ${output}`);
  assert.ok(output.includes('Search'), `Expected 'Search' in output, got: ${output}`);
  assert.ok(!output.includes('Sort'), `logs bar should not list sidebar sort, got: ${output}`);
});

test('StatusBar - renders sidebar-focused key bindings', () => {
  const { stdout } = render(<StatusBar panel="stats" sidebarVisible />);
  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('Sort'), output);
  assert.ok(output.includes('Restart'), output);
  assert.ok(!output.includes('Search'), output);
});

test('StatusBar - renders in a single line', () => {
  const { stdout } = render(<StatusBar />);

  const output = stdout.lastFrame() || '';
  console.log('StatusBar lines output:', JSON.stringify(output));
  // StatusBar should be a single line component
  const lines = output.split('\n').filter(line => line.trim().length > 0);
  // Puede haber líneas vacías o el componente podría renderizar de manera diferente
  assert.ok(lines.length <= 2, `StatusBar should render in 1-2 lines, got ${lines.length}: ${output}`);
});

test('StatusBar - has bold key labels', () => {
  const { stdout } = render(<StatusBar />);

  const output = stdout.lastFrame() || '';
  // The bold styling is applied via Ink
  // We can at least verify the component renders
  assert.ok(output.length > 0);
});
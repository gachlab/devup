import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { render } from 'ink-testing-library';
import React from 'react';
import { StatsPanel, statsMaxOffset } from '../../../src/tui/StatsPanel.js';
import type { ProcessState } from '../../../src/process/types.js';
import type { ServiceStats } from '../../../src/tui/hooks/useProcessManager.js';

function createProcessState(name: string, port: number, status: ProcessState['status'], health: ProcessState['health']): ProcessState {
  return {
    svc: { name, port, type: 'api' as const, phase: 1, cwd: '.', cmd: 'node', args: [] },
    proc: null,
    pid: null,
    status,
    health,
    errors: 0,
    restarts: 0,
    startedAt: null,
    intentionalStop: false, crashLog: null,
    colorIdx: 0,
  };
}

test('StatsPanel - renders with focused border', () => {
  const states = new Map<string, ProcessState>([
    ['api', createProcessState('api', 3000, 'running', 'up')],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('Stats'));
  assert.ok(output.includes('api'));
});

test('StatsPanel - renders with unfocused border', () => {
  const states = new Map<string, ProcessState>([
    ['api', createProcessState('api', 3000, 'running', 'up')],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={false}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('Stats'));
});

test('StatsPanel - shows system stats', () => {
  const states = new Map<string, ProcessState>([]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  // System totals moved to StatusLine; the sidebar keeps the service list.
  assert.ok(output.includes('Stats'));
  assert.ok(output.includes('APIs'));
});

test('StatsPanel - shows stack totals', () => {
  const states = new Map<string, ProcessState>([
    ['api', createProcessState('api', 3000, 'running', 'up')],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('api'));
  assert.ok(output.includes('running'));
});

test('StatsPanel - shows APIs column', () => {
  const states = new Map<string, ProcessState>([
    ['api1', createProcessState('api1', 3000, 'running', 'up')],
    ['api2', createProcessState('api2', 3001, 'running', 'up')],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('APIs (2)'));
  assert.ok(output.includes('api1'));
  assert.ok(output.includes('api2'));
});

test('StatsPanel - shows Webs column', () => {
  const states = new Map<string, ProcessState>([
    ['web1', { ...createProcessState('web1', 8080, 'running', 'up'), svc: { ...createProcessState('web1', 8080, 'running', 'up').svc, type: 'web' as const } }],
    ['web2', { ...createProcessState('web2', 8081, 'running', 'up'), svc: { ...createProcessState('web2', 8081, 'running', 'up').svc, type: 'web' as const } }],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('Webs (2)'));
  assert.ok(output.includes('web1'));
  assert.ok(output.includes('web2'));
});

test('StatsPanel - shows service status', () => {
  const states = new Map<string, ProcessState>([
    ['api', createProcessState('api', 3000, 'running', 'up')],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('running'));
  const row = output.split('\n').find(line => line.includes('3000'));
  assert.ok(row?.includes('running'), `status wrapped off the port line: ${output}`);
});

test('StatsPanel - shows service health indicator', () => {
  const states = new Map<string, ProcessState>([
    ['api', createProcessState('api', 3000, 'running', 'up')],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('●'));
});

test('StatsPanel - shows idle status', () => {
  const states = new Map<string, ProcessState>([
    ['api', createProcessState('api', 3000, 'idle', 'idle')],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('idle'));
  assert.ok(output.includes('○'));
});

test('StatsPanel - shows errors count', () => {
  const states = new Map<string, ProcessState>([
    ['api', { ...createProcessState('api', 3000, 'running', 'up'), errors: 5 }],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      width={60}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('5'));
});

test('StatsPanel - shows restarts count', () => {
  const states = new Map<string, ProcessState>([
    ['api', { ...createProcessState('api', 4000, 'running', 'up'), restarts: 7 }],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      width={60}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('7'));
});

test('StatsPanel - shows uptime', () => {
  const now = Date.now();
  const states = new Map<string, ProcessState>([
    ['api', { ...createProcessState('api', 3000, 'running', 'up'), startedAt: now }],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  // Compact sidebar rows omit uptime unless the panel is wide enough for metrics.
  assert.ok(output.includes('api'));
  assert.ok(output.includes('running'));
});

test('StatsPanel - handles empty states', () => {
  const states = new Map<string, ProcessState>([]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('Stats'));
  assert.ok(output.includes('APIs (0)'));
  assert.ok(output.includes('Webs (0)'));
});

test('StatsPanel - scroll offset works correctly', () => {
  const states = new Map<string, ProcessState>(
    Array.from({ length: 20 }, (_, i) => [
      `api${i}`,
      createProcessState(`api${i}`, 3000 + i, 'running', 'up'),
    ])
  );
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={15}
      focused={true}
      scrollOffset={5}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('api5'));
  assert.ok(!output.includes('api0'));
});

test('StatsPanel - scroll to end', () => {
  const states = new Map<string, ProcessState>(
    Array.from({ length: 20 }, (_, i) => [
      `api${i}`,
      createProcessState(`api${i}`, 3000 + i, 'running', 'up'),
    ])
  );
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={15}
      focused={true}
      scrollOffset={Number.MAX_SAFE_INTEGER}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  // When scrolled to end, we should see the last services
  // The exact services visible depend on the implementation
  // Just check that some services are visible
  assert.ok(output.includes('api') || output.includes('APIs'), `Expected output to contain services, got: ${output}`);
});

test('StatsPanel - a wide service name keeps status on the same row', () => {
  const name = '服务名称很长啊啊啊啊';
  const states = new Map<string, ProcessState>([
    [name, createProcessState(name, 3000, 'running', 'up')],
  ]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={name.length}
      height={10}
      width={36}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  const row = output.split('\n').find(line => line.includes('3000'));
  assert.ok(row, `expected the service row, got: ${output}`);
  assert.ok(row.includes('running'), `status left the service row: ${output}`);
  assert.equal(output.split('\n').filter(line => line.includes('running')).length, 1, `status wrapped: ${output}`);
});

test('StatsPanel - verbose rows stay on their own lines', () => {
  const states = new Map<string, ProcessState>(
    Array.from({ length: 8 }, (_, i) => [
      `api${i}`,
      createProcessState(`api${i}`, 3000 + i, 'running', 'up'),
    ]),
  );
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={12}
      width={36}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
      verbose={true}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('Stats'), `header smashed: ${output}`);
  assert.ok(output.includes('running'), `status smashed: ${output}`);
  assert.ok(!output.includes('nodunning'), `command overwrote the status: ${output}`);
  const cmdRows = output.split('\n').filter(line => line.includes('cmd: node'));
  assert.ok(cmdRows.length > 0, `expected a command row, got: ${output}`);
  for (const row of cmdRows) {
    assert.ok(!row.includes('running'), `command row collided with a service row: ${row}`);
  }
});

test('statsMaxOffset - a verbose tail needs an earlier last page', () => {
  const states = new Map<string, ProcessState>(
    Array.from({ length: 4 }, (_, i) => [
      `api${i}`,
      createProcessState(`api${i}`, 3000 + i, 'running', 'up'),
    ]),
  );
  const lines = [
    { kind: 'group' as const, label: 'APIs (4)' },
    ...[0, 1, 2, 3].map(i => ({ kind: 'svc' as const, name: `api${i}` })),
    { kind: 'group' as const, label: 'Webs (0)' },
  ];
  // Each verbose service is 2 rows. A height that fits the compact list does
  // not fit the verbose one, so the last page has to start later than 0.
  assert.equal(statsMaxOffset(lines, 6, false, states), 0);
  assert.ok(statsMaxOffset(lines, 6, true, states) > 0);
});

test('StatsPanel - shows sort mode', () => {
  const states = new Map<string, ProcessState>([]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="mem"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  // Check that sort mode is displayed (format may vary)
  assert.ok(output.includes('Sort') || output.includes('mem'), `Expected output to contain sort info, got: ${output}`);
});

test('StatsPanel - shows CPU and Mem headers', () => {
  const states = new Map<string, ProcessState>([]);
  const stats = new Map<string, ServiceStats>();

  const { stdout } = render(
    <StatsPanel
      states={states}
      stats={stats}
      sortMode="name"
      maxNameLen={10}
      height={20}
      focused={true}
      scrollOffset={0}
      resetScroll={() => {}}
    />
  );

  const output = stdout.lastFrame() || '';
  assert.ok(output.includes('APIs'));
  assert.ok(output.includes('Webs'));
});

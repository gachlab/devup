import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { render } from 'ink-testing-library';
import React from 'react';
import { Text } from 'ink';
import { useKeyBindings } from '../../../src/tui/hooks/useKeyBindings.js';

process.stdin.isTTY = true;

const tick = () => new Promise(r => setTimeout(r, 30));

function Harness({ columns }: { columns: number }) {
  const kb = useKeyBindings({
    onQuit: () => {}, onClearLogs: () => {}, onToggleProxy: () => {}, columns,
  });
  return <Text>panel={kb.panel} sidebar={kb.sidebarVisible ? 'on' : 'off'}</Text>;
}

describe('sidebar keys', () => {
  it('starts hidden below 80 columns', async () => {
    const r = render(<Harness columns={79} />);
    await tick();
    assert.match(r.lastFrame() ?? '', /sidebar=off/);
    r.unmount();
  });

  it('b shows a hidden sidebar, and Tab then switches focus', async () => {
    const r = render(<Harness columns={79} />);
    await tick();
    r.stdin.write('b'); await tick();
    assert.match(r.lastFrame() ?? '', /sidebar=on/);
    r.stdin.write('\t'); await tick();
    assert.match(r.lastFrame() ?? '', /panel=stats/);
    r.unmount();
  });

  it('Tab does nothing while the sidebar is hidden', async () => {
    const r = render(<Harness columns={79} />);
    await tick();
    r.stdin.write('\t'); await tick();
    assert.match(r.lastFrame() ?? '', /panel=logs/);
    r.unmount();
  });

  it('hiding the sidebar returns focus to logs', async () => {
    const r = render(<Harness columns={100} />);
    await tick();
    r.stdin.write('\t'); await tick();
    assert.match(r.lastFrame() ?? '', /panel=stats/);
    r.stdin.write('b'); await tick();
    assert.match(r.lastFrame() ?? '', /sidebar=off/);
    assert.match(r.lastFrame() ?? '', /panel=logs/);
    r.unmount();
  });
});

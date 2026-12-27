import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shortcutsFor } from '../../../src/tui/shortcuts.js';

const keys = (opts: Parameters<typeof shortcutsFor>[0]) => shortcutsFor(opts).map(s => s.key);

describe('shortcutsFor', () => {
  it('lists logs keys when logs are focused', () => {
    assert.deepEqual(
      keys({ modal: 'none', panel: 'logs', sidebarVisible: true }),
      ['q', 'Tab', 'b', '↑↓', '/', 'f', 'L', 'p', 'c'],
    );
  });

  it('lists sidebar keys when the sidebar is focused', () => {
    assert.deepEqual(
      keys({ modal: 'none', panel: 'stats', sidebarVisible: true }),
      ['q', 'Tab', 'b', '↑↓', 's', 'v', 'r', 'o', 'e'],
    );
  });

  it('drops Tab when the sidebar is hidden', () => {
    assert.ok(!keys({ modal: 'none', panel: 'logs', sidebarVisible: false }).includes('Tab'));
  });

  it('lists modal keys, with type-to-filter on pickers', () => {
    assert.deepEqual(
      keys({ modal: 'filter', panel: 'logs', sidebarVisible: true }),
      ['↑↓', 'Enter', 'Esc', 'type'],
    );
    assert.deepEqual(
      keys({ modal: 'search', panel: 'logs', sidebarVisible: true }),
      ['↑↓', 'Enter', 'Esc'],
    );
  });
});

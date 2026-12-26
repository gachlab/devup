import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultSidebarVisible,
  resolveSidebarVisible,
  sidebarShowsMetrics,
  SIDEBAR_MIN_COLUMNS,
  SIDEBAR_METRICS_WIDTH,
  theme,
} from '../../../src/tui/theme.js';

describe('sidebar visibility', () => {
  it('starts hidden below 80 columns', () => {
    assert.equal(SIDEBAR_MIN_COLUMNS, 80);
    assert.equal(defaultSidebarVisible(79), false);
    assert.equal(defaultSidebarVisible(80), true);
  });

  it('lets an explicit b override the width default', () => {
    assert.equal(resolveSidebarVisible(null, 79), false);
    assert.equal(resolveSidebarVisible(true, 79), true);
    assert.equal(resolveSidebarVisible(false, 120), false);
  });

  it('shows metrics only when the sidebar is wide enough', () => {
    assert.equal(SIDEBAR_METRICS_WIDTH, 52);
    assert.equal(sidebarShowsMetrics(51), false);
    assert.equal(sidebarShowsMetrics(52), true);
  });
});

describe('theme tokens', () => {
  it('uses a dark canvas and a magenta accent', () => {
    assert.equal(theme.canvas, '#121212');
    assert.equal(theme.accent, '#d75fd7');
  });
});

import type { Modal, Panel } from './hooks/useKeyBindings.js';

export interface Shortcut {
  key: string;
  label: string;
}

/** Keys the footer shows for the surface that currently has the keyboard. */
export function shortcutsFor(opts: {
  modal: Modal;
  panel: Panel;
  sidebarVisible: boolean;
}): Shortcut[] {
  if (opts.modal !== 'none') {
    const keys: Shortcut[] = [
      { key: '↑↓', label: 'Move' },
      { key: 'Enter', label: 'Select' },
      { key: 'Esc', label: 'Close' },
    ];
    if (opts.modal !== 'search') keys.push({ key: 'type', label: 'Filter' });
    return keys;
  }

  const shared: Shortcut[] = [
    { key: 'q', label: 'Quit' },
    { key: 'b', label: 'Sidebar' },
    { key: '↑↓', label: 'Scroll' },
  ];
  if (opts.sidebarVisible) shared.splice(1, 0, { key: 'Tab', label: 'Switch' });

  if (opts.panel === 'stats' && opts.sidebarVisible) {
    return [
      ...shared,
      { key: 's', label: 'Sort' },
      { key: 'v', label: 'Verbose' },
      { key: 'r', label: 'Restart' },
      { key: 'o', label: 'Open' },
      { key: 'e', label: 'Env' },
    ];
  }

  return [
    ...shared,
    { key: '/', label: 'Search' },
    { key: 'f', label: 'Filter' },
    { key: 'L', label: 'Level' },
    { key: 'p', label: 'Pause' },
    { key: 'c', label: 'Clear' },
  ];
}

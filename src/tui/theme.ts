/** GrokNight-inspired tokens. Hex values are chosen to survive 256- and
 *  16-color quantization: neutral greys, one magenta accent. */
export const theme = {
  canvas: '#121212',
  surface: '#1a1a1a',
  border: '#3a3a3a',
  fg: '#e6e6e6',
  muted: '#8a8a8a',
  accent: '#d75fd7',
  ok: '#5faf5f',
  warn: '#d7af5f',
  err: '#d75f5f',
  idle: '#5f87d7',
  searchBg: '#3d2a4a',
  searchFg: '#f4e8f4',
} as const;

/** Below this width the sidebar starts hidden so logs keep a usable column. */
export const SIDEBAR_MIN_COLUMNS = 80;

/** Default sidebar width in columns, including its border. */
export const SIDEBAR_WIDTH = 36;

/** CPU / mem / err / rst / up appear on the row only when the sidebar is this wide.
 *  60 leaves room for the border, a short name, and the five metric columns. */
export const SIDEBAR_METRICS_WIDTH = 60;

export function defaultSidebarVisible(columns: number): boolean {
  return columns >= SIDEBAR_MIN_COLUMNS;
}

export function resolveSidebarVisible(user: boolean | null, columns: number): boolean {
  return user ?? defaultSidebarVisible(columns);
}

export function sidebarShowsMetrics(width: number): boolean {
  return width >= SIDEBAR_METRICS_WIDTH;
}

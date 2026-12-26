import type { ProcessState } from '../process/types.js';

/** Matches the constant in ProcessManager — kept in sync manually. */
export const MAX_RESTARTS = 3;

export function isCrashLooped(st: ProcessState): boolean {
  return st.status === 'crashed' && st.restarts >= MAX_RESTARTS;
}

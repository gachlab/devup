/** NODE_ENV the process had before the CLI switched React to production.
 *  `undefined` means it was unset, and services must keep it unset.
 *
 *  The published bin is `dist/index.js`, which sets NODE_ENV and then imports
 *  the bundle. It stashes the original value in DEVUP_INHERITED_NODE_ENV
 *  because this module loads after that assignment. The stash stays on
 *  `process.env` until `restoreInheritedNodeEnv`, so a daemon child spawned
 *  before the restore still sees the original value. */
function readInheritedNodeEnv(): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(process.env, 'DEVUP_INHERITED_NODE_ENV')) {
    const current = process.env.NODE_ENV;
    // Record it before switching, so a respawn of this process (tsx, no
    // launcher) can recover the value the user started with.
    process.env.DEVUP_INHERITED_NODE_ENV = current === undefined ? '' : current;
    return current;
  }
  const stashed = process.env.DEVUP_INHERITED_NODE_ENV;
  return stashed === '' ? undefined : stashed;
}

export const inheritedNodeEnv = readInheritedNodeEnv();

// React and the reconciler choose development or production when their
// modules load. This file has to be evaluated before those imports.
// An explicit NODE_ENV=development still gets the production build here:
// the development reconciler retained prop-diff records on every log line.
if (process.env.NODE_ENV !== 'production') {
  process.env.NODE_ENV = 'production';
}

/** Put back the NODE_ENV this process inherited.
 *  Call after `react` and `ink` have loaded. Those packages pick the
 *  production build at import time and do not need the variable to stay set.
 *  Leaving it set would make `devup install` run `npm install` as production
 *  and would hand every daemon child the wrong value. */
export function restoreInheritedNodeEnv(): void {
  if (inheritedNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = inheritedNodeEnv;
  delete process.env.DEVUP_INHERITED_NODE_ENV;
}

/** Copy of the service environment with the inherited NODE_ENV restored.
 *  `parseEnvFile` copies `process.env`, which is already `production` by then
 *  if the restore has not run yet. */
export function envForServices(env: Record<string, string | undefined>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) next[key] = value;
  }
  delete next.DEVUP_INHERITED_NODE_ENV;
  if (inheritedNodeEnv === undefined) delete next.NODE_ENV;
  else next.NODE_ENV = inheritedNodeEnv;
  return next;
}

#!/usr/bin/env node
// The published `devup` bin. React and the reconciler choose development or
// production when their modules load, and ESM evaluates those imports before
// any other statement in the bundle. This file sets NODE_ENV first, then
// imports the bundle.
//
// The original NODE_ENV is stashed so the CLI can put it back after React has
// loaded. An unset value is stored as an empty string. A respawn keeps a
// stash that is already present: the parent may have switched NODE_ENV and
// not restored it yet.
if (!Object.prototype.hasOwnProperty.call(process.env, 'DEVUP_INHERITED_NODE_ENV')) {
  const inherited = process.env.NODE_ENV;
  process.env.DEVUP_INHERITED_NODE_ENV = inherited === undefined ? '' : inherited;
}
if (process.env.NODE_ENV !== 'production') process.env.NODE_ENV = 'production';
await import('./cli.js');

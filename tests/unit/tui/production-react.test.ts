import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { envForServices, inheritedNodeEnv, restoreInheritedNodeEnv } from '../../../src/tui/production-react.js';

// Importing the module switches this test process to production React.
// Put NODE_ENV back so later assertions see the value the runner started with.
restoreInheritedNodeEnv();

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('loading the CLI entry selects the production React build', () => {
  const indexUrl = pathToFileURL(join(root, 'src', 'index.ts')).href;
  const script = `
    import { createRequire } from 'node:module';
    const require = createRequire(import.meta.url);
    const Module = require('node:module');
    const loaded = [];
    const orig = Module._load;
    Module._load = function(request, parent, isMain) {
      loaded.push(String(request));
      return orig.call(this, request, parent, isMain);
    };
    await import(${JSON.stringify(indexUrl)});
    const production = loaded.some(r => r.includes('react.production'));
    const development = loaded.some(r => r.includes('react.development'));
    if (!production || development) {
      console.error(loaded.filter(r => r.includes('react')).join('\\n'));
      process.exit(2);
    }
  `;
  const r = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'development' },
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
});

test('the published bin selects the production React build', (t) => {
  const launcher = join(root, 'dist', 'index.js');
  const bundle = join(root, 'dist', 'cli.js');
  if (!existsSync(launcher) || !existsSync(bundle)) {
    t.skip('dist launcher is missing; run npm run build');
    return;
  }
  const hook = join(root, 'tests', 'unit', 'tui', 'record-react-load.mjs');
  // `--import` takes a URL. An absolute Windows path is parsed as a URL whose
  // scheme is the drive letter (`d:`), and Node refuses to load it.
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(hook).href, launcher, '--version'], {
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'development', DEVUP_REACT_LOAD_LOG: hook + '.log' },
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const loaded = readFileSync(hook + '.log', 'utf8');
  assert.match(loaded, /react\.production/);
  assert.doesNotMatch(loaded, /react\.development/);
});

test('loading the CLI entry puts the inherited NODE_ENV back', () => {
  const indexUrl = pathToFileURL(join(root, 'src', 'index.ts')).href;
  const script = `
    delete process.env.NODE_ENV;
    await import(${JSON.stringify(indexUrl)});
    if (Object.prototype.hasOwnProperty.call(process.env, 'NODE_ENV')) {
      console.error('NODE_ENV stayed ' + process.env.NODE_ENV);
      process.exit(2);
    }
    if (Object.prototype.hasOwnProperty.call(process.env, 'DEVUP_INHERITED_NODE_ENV')) {
      console.error('stash stayed on process.env');
      process.exit(3);
    }
  `;
  const env = { ...process.env };
  delete env.NODE_ENV;
  const r = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    encoding: 'utf8',
    env,
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
});

test('the launcher keeps a NODE_ENV stash a parent already wrote', (t) => {
  const launcher = join(root, 'dist', 'index.js');
  const bundle = join(root, 'dist', 'cli.js');
  if (!existsSync(launcher) || !existsSync(bundle)) {
    t.skip('dist launcher is missing; run npm run build');
    return;
  }
  const hook = join(root, 'tests', 'unit', 'tui', 'record-node-env.mjs');
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(hook).href, launcher, '--version'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      DEVUP_INHERITED_NODE_ENV: '',
      DEVUP_NODE_ENV_LOG: hook + '.log',
    },
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const seen = readFileSync(hook + '.log', 'utf8');
  assert.equal(seen, 'unset');
});

test('service env keeps the NODE_ENV the CLI inherited', () => {
  const restored = envForServices({ NODE_ENV: 'production', PATH: '/bin' });
  assert.equal(restored.PATH, '/bin');
  if (inheritedNodeEnv === undefined) assert.equal(restored.NODE_ENV, undefined);
  else assert.equal(restored.NODE_ENV, inheritedNodeEnv);
});

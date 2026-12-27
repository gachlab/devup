import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const loaded = [];
const orig = Module._load;
Module._load = function(request, parent, isMain) {
  loaded.push(String(request));
  return orig.call(this, request, parent, isMain);
};

process.on('exit', () => {
  const log = process.env.DEVUP_REACT_LOAD_LOG;
  if (log) writeFileSync(log, loaded.join('\n'));
});

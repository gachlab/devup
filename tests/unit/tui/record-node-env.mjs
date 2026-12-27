import { writeFileSync } from 'node:fs';

process.on('exit', () => {
  const log = process.env.DEVUP_NODE_ENV_LOG;
  if (!log) return;
  const value = Object.prototype.hasOwnProperty.call(process.env, 'NODE_ENV')
    ? process.env.NODE_ENV
    : 'unset';
  writeFileSync(log, value ?? 'unset');
});

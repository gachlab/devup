import { defineConfig } from 'tsup';

const shared = {
  format: ['esm'] as const,
  dts: false,
  sourcemap: true,
  target: 'node22' as const,
};

// Two builds, not one multi-entry build, because the banner is per-build:
// `#!/usr/bin/env node` belongs on the CLI and not on a library entry point.
//
// Neither cleans. tsup runs the two configs concurrently, so a `clean: true`
// on either one races the other's output — `dist/control-plane/client.js`
// would vanish depending on which finished first. The `clean` npm script does
// it once, before both.
export default defineConfig([
  {
    ...shared,
    // Output is dist/cli.js. dist/index.js is the bin launcher: ESM evaluates
    // `import "react"` before any statement in the same file, so the bundle
    // cannot set NODE_ENV early enough for React to pick the production build.
    entry: { cli: 'src/index.ts' },
    banner: { js: '#!/usr/bin/env node' },
    // `npm run dev` is `tsup --watch` and does not run the build script's copy.
    async onSuccess() {
      const fs = await import('node:fs');
      fs.copyFileSync('src/cli-launcher.js', 'dist/index.js');
      fs.chmodSync('dist/index.js', 0o755);
    },
  },
  {
    // Published as `@gachlab/devup/client`. Keep the output path in step with
    // the `exports` map in package.json and with `tsc --emitDeclarationOnly`,
    // which puts the .d.ts alongside it.
    // `lib` is the package's "." entry (see src/lib.ts). A new subpath export
    // needs an entry here *and* in package.json's `exports` (CLAUDE.md §4).
    ...shared,
    entry: { lib: 'src/lib.ts', 'control-plane/client': 'src/control-plane/client.ts' },
  },
]);

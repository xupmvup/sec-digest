#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { main } from '../src/build-site.mjs';

process.exitCode = await main(process.argv.slice(2), {
  fetch: globalThis.fetch,
  now: () => new Date(),
  outDir: fileURLToPath(new URL('../dist/', import.meta.url)),
  webDir: fileURLToPath(new URL('../web/', import.meta.url)),
  stdout: process.stdout,
  stderr: process.stderr,
});

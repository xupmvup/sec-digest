#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { main } from '../src/serve.mjs';

process.exitCode = await main(process.argv.slice(2), {
  root: fileURLToPath(new URL('../dist/', import.meta.url)),
  stdout: process.stdout,
  stderr: process.stderr,
});

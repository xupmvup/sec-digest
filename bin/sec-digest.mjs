#!/usr/bin/env node
import { main } from '../src/cli.mjs';

process.exitCode = await main(process.argv.slice(2), {
  fetch: globalThis.fetch,
  now: () => new Date(),
  stdout: process.stdout,
  stderr: process.stderr,
});

#!/usr/bin/env node
// The bge-rooms command (package.json bin). The work is in main.mjs, so tests can call it.
import { main } from './main.mjs';

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});

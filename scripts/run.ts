/** @module Runs a script through Vite, which compiles the TypeScript that Node cannot strip. */
import { runnerImport } from 'vite';

await runnerImport(`./scripts/${process.argv[2]}.ts`);

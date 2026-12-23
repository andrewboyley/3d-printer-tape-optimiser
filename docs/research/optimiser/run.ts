/** Runs a script of this folder through Vite: `node docs/research/optimiser/run.ts bench 0 6`. */
import { runnerImport } from 'vite';

await runnerImport(`./docs/research/optimiser/${process.argv[2]}.ts`);

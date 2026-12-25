# Working on the bed tape planner

SvelteKit, Svelte 5 and TypeScript, built to static files. pnpm, Node 24.

Read [ARCHITECTURE.md](ARCHITECTURE.md) for layers and modules, [GLOSSARY.md](GLOSSARY.md) for names,
[CONTRIBUTING.md](CONTRIBUTING.md) for where tests belong, and the [ADRs](docs/adr) for your area.

## Checks

`pnpm check`, `pnpm lint`, `pnpm test` and `pnpm test:e2e` must pass before a change is done.

## Release

`main` only takes commits whose `verify` and `docker` checks passed, and Netlify deploys it at once.
Push a branch, then `gh pr create` and `gh pr merge --auto --merge`. A branch
behind `main` waits for `gh pr update-branch`. Done means merged, deployed and
checked on the live site.

## Rules

- Carry authorized work through review, fixes, checks and deployment; report a blocker only when
  progress requires a user decision or cannot safely continue.
- Never connect to a real printer. Use `pnpm demo` or the fakes.
- Switch the bed heater off after a failed or stopped measurement. Send no command on connect or
  during a print.
- Old session files must keep opening, with their measurements and placed strips.
- The hosted build (`pnpm build:hosted`) offers no printer connection.
- Use the platform, an installed package or existing code before writing your own.
- Every control has a tooltip, works by touch and fits from 320 px wide.
- Keep refactoring in separate commits from changes in behaviour.
- When behaviour changes, update the CHANGELOG, `docs/how-it-works.md` and the help page.

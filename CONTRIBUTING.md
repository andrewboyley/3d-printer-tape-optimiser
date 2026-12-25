# Contributing

Thanks for helping. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Setup

Node 24, pnpm (`corepack enable`) and, for the full check, Docker.

```sh
pnpm install
pnpm exec playwright install chromium   # not needed if /usr/bin/chromium exists
pnpm demo                               # the app with a simulated printer
```

Before opening a pull request, run `pnpm verify`.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/), header at most 100 characters. A husky
hook runs commitlint. Keep commits small and focused.

## Tests

Write the failing test first. Tests belong at these seams and nowhere else:

1. Application use cases, through ports with fakes.
2. The domain's public functions, including planner and fit parity with the original planner.
3. The session file codec, schema and migrations.
4. Adapters against their port contract; the Moonraker one against a fake websocket server.
5. The built app in a browser, with the fake Moonraker.
6. View-model functions, for rules a user can see, such as strip numbers and next-step advice. Not
   for layout internals or exact wording.

Take expected values from the specification or the original, not from a copy of the code's formula.
Fake only the ports and the network, never our own modules.
Never point a test or script at a real printer or any host other than this computer.

## Architecture

Dependencies point inward: `ui` and `infrastructure` use `application`, which uses `domain`. ESLint
enforces it. Read [ARCHITECTURE.md](ARCHITECTURE.md) and use the words in [GLOSSARY.md](GLOSSARY.md).
Record decisions that are hard to reverse in [docs/adr](docs/adr).

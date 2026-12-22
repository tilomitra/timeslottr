# Contributing to timeslottr

Thanks for your interest in contributing! Here's how to get started.

## Setup

1. Fork and clone the repo
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run tests to make sure everything works:
   ```bash
   npm test
   ```

## Development

```bash
npm run build       # Build with tsup (ESM + CJS)
npm run typecheck   # Run TypeScript type checking
npm test            # Run tests with Vitest
npm run coverage    # Run tests with coverage report
```

## Project structure

- `src/` — Library source code (entry: `src/index.ts`)
- `src/internal/` — Internal implementation details
- `demo/` — Next.js demo site ([timeslottr.vercel.app](https://timeslottr.vercel.app))

## Making changes

1. Create a branch from `master`
2. Make your changes
3. Add or update tests as needed
4. Run `npm test` and `npm run typecheck` to verify
5. Open a pull request against `master`

## Guidelines

- Keep the library **zero-dependency** — do not add runtime dependencies
- Ensure your code works with both ESM and CJS consumers
- Node.js 18+ is the minimum supported version
- If you change the public API, update both `README.md` and the docs in `demo/content/` (`api/*.mdx` and any affected `docs/*.mdx` page)

## Releasing

Releases publish to npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers), so no npm token is stored in the repository.

1. Open a pull request that bumps `version` in `package.json` (and `package-lock.json`) and moves the `[Unreleased]` entries in `CHANGELOG.md` under the new version.
2. After it merges, publish a GitHub release with the tag `v<version>` on `master`.
3. The `Publish` workflow checks that the tag matches `package.json`, runs the checks, and publishes to npm with provenance.

If a publish fails, fix the cause and run the `Publish` workflow by hand from the Actions tab with the existing tag. You do not need a new release.

One-time setup on npmjs.com: in the `timeslottr` package's Settings → Trusted publishing, add GitHub Actions with user `tilomitra`, repository `timeslottr` and workflow `publish.yml`.

## Reporting bugs

Open an issue at [github.com/tilomitra/timeslottr/issues](https://github.com/tilomitra/timeslottr/issues) with a minimal reproduction.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).

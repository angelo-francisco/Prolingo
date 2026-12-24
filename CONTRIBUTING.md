# Contributing to Prolingo

Thanks for helping improve Prolingo. Please follow these guidelines when submitting changes.

## Before You Start

- Check existing issues and pull requests to avoid duplicate work.
- For significant changes, open an issue first to discuss the approach.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md) in all interactions.

## Workflow

1. Fork the repository and create a branch from `main` (e.g., `feat/lesson-timer` or `fix/streak-reset`).
2. Copy `.env.example` to `.env` for local configuration.
3. Make focused, minimal commits that keep unrelated code unchanged.
4. Run checks before opening a pull request:
   - `npm run lint`
   - `npm run build`
   - `npx tsx --test server/firebaseConfig.test.ts` (and any tests covering your changes)
5. Open a pull request describing what changed, why, and how you tested it.

## Commit Convention

Use short, clear prefixes:

- `feat:` new feature
- `fix:` bug fix
- `docs:` documentation update
- `refactor:` code cleanup without behavior change
- `chore:` tooling, dependencies, or CI

## Secrets & Security

- Never commit `.env`, `firebase-applet-config.json`, service account files, API keys, or personal data.
- Keep private keys on the server side (`process.env`), never in `VITE_*` variables.
- If you modify Firestore schemas or access logic, update `firestore.rules` accordingly.
- Report security vulnerabilities privately to the repository maintainers instead of opening a public issue.

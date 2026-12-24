# Prolingo

Gamified web app for learning Prolog with an adventure map, daily and weekly missions, competitive leagues, and achievement tracking.

## Quick Start

### 1. Configure environment

```bash
cp .env.example .env
```

Fill in the Firebase values in `.env` (or copy `firebase-applet-config.example.json` to `firebase-applet-config.json`). To try the app locally without Firebase, set `VITE_DATA_SOURCE=mock` in `.env`.

Never commit `.env`, `firebase-applet-config.json`, or any API keys.

### 2. Run locally (Node.js 22+)

```bash
npm install
npm run dev
```

The app runs at `http://localhost:3000`.

### 3. Run with Docker

Production container (non-root, read-only filesystem, hardened defaults):

```bash
docker compose up --build
```

Optional development profile:

```bash
docker compose --profile dev up --build
```

## Scripts

- `npm run dev` — Start the Express + Vite development server
- `npm run build` — Build the production frontend into `dist/`
- `npm start` — Run the production server (`node server.ts`)
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)

## Security & Community

- Firestore access rules live in `firestore.rules` (see `security_spec.md` for invariants).
- Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.
- Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

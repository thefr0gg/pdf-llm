# Frontend

React Router v7 + TypeScript + Tailwind CSS frontend for webapp-template.

## Prerequisites

- Node.js 20+

## Setup

```bash
npm install
cp .env.example .env.local   # adjust VITE_API_URL if needed
npm run dev
```

App runs at `http://localhost:5173`.

## Scripts

- `npm run dev` — start the Vite dev server
- `npm run build` — production build (output in `./build`)
- `npm run start` — serve the production build
- `npm run typecheck` — generate route types and run `tsc`

## Environment variables

See `.env.example`. `VITE_API_URL` should point at the backend host (no path suffix — the API client appends `/api/v1` itself).

## Project structure

- `app/routes/` — page components, registered in `app/routes.ts`
- `app/components/` — shared UI primitives (`common.tsx`: Button, Input, Card, Alert, Loader) and layout (`layout.tsx`, `header-client.tsx`)
- `app/services/` — typed API wrapper classes (`auth.service.ts`, `user.service.ts`)
- `app/lib/` — `api.ts` (fetch client), `auth.ts` (auth state helpers), `hooks.ts` (`useAuthRequired`, `useForm`), `utils.ts` (`cn`, `formatError`, `validatePasswordStrength`), `constants.ts` (`API_ENDPOINTS`)

## Auth flow

Authentication uses httpOnly cookies set by the backend on login/refresh — there is no JS-readable token. `lib/api.ts` sends every request with `credentials: "include"` and transparently retries once via `/auth/refresh` on a 401 before giving up. `lib/auth.ts`'s `isAuthenticated()`/`getCurrentUser()` call `GET /auth/me` as the source of truth for client-side auth state.

## Docker

See the root [`docker-compose.yml`](../docker-compose.yml) to run the full stack (frontend + backend + Postgres) together.

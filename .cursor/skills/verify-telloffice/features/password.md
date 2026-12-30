# Browser password

A server with a password refuses a missing password and a wrong password, and admits the right password to Home.

Recipe: password
Covers: apps/server/src/password.ts, apps/web/src/Home.tsx, apps/web/src/App.tsx

## Sub-features

- `password-missing` returns 401 with no credentials.
- `password-wrong` returns 401 for a wrong password.
- `password-right` opens Home with the right password.

## How to get to it (user POV)

- Open a server that has `TELLOFFICE_PASSWORD`. The browser asks for the password.

## Driving it with Playwright

Preconditions: this recipe starts its own server with password `river stone 42`. Drive uses the recorded page.

- **Missing.** `GET /` with no password returns 401.
- **Wrong.** The recorded page with password `wrong` gets 401.
- **Right.** The recorded page with password `river stone 42` shows `What should the agent make?`

## Gotchas

- Health stays open. This recipe checks the Home page, not `/api/health`.
- The shared verification server has no password. This recipe starts a second server.
- `drive password --record` must capture this page, not a second browser.

# Sharing and access

TellOffice has no share link for one file. Access control is the server password, access keys, and the check on other websites. This recipe makes a read-only key, proves it cannot create a file, and proves a cross-site request is refused.

Recipe: sharing-access
Covers: apps/web/src/Agents.tsx, apps/server/src/keys.ts, apps/server/src/app.ts, apps/server/src/password.ts, apps/server/test/password.test.ts

## Sub-features

- `access-key` makes a read-only key on the Agents screen.
- `access-refuse-write` refuses a create with that key.
- `access-cross-site` refuses a request whose Origin is another site.

## How to get to it (user POV)

- Open **Agents**, name a key, choose **Read files only**, and choose **Make key**.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Make key.** Create the key Verify reader. The page shows a key that starts with `tello_`.
- **Read.** `GET /api/files` with that Bearer key returns 200.
- **Refuse write.** `POST /api/files` with that key returns 403.
- **Refuse cross-site.** `GET /api/files` with `Origin: https://evil.example` returns 403.

## Gotchas

- The full key is shown once. Copy it from the page before leaving.
- Password login in the browser is covered by `apps/server/test/password.test.ts`. A second password server is deferred to PR C.

# InfyStrat Letters

Company letters on InfyStrat letterhead, signed by the right role through [InfyStrat Sign](https://sign.infystrat.com).
Approved staff create a letter, pick the signing role (CEO, CFO, CTO, MD, CHRO, HR, Ops…), and the app builds the PDF,
places the signature, sends it through InfyStrat Sign, and tracks it until it is signed.

It runs at `letters.infystrat.com` as its own container. It never changes InfyStrat Sign; it uses Sign's API v2 and webhooks.

## Status

| Step | What | State |
| --- | --- | --- |
| 1 | Skeleton: Microsoft sign-in, people allow-list, roles, activity log, image build | Done |
| 2 | One letter end to end: letterhead PDF, signature placement, send through Sign | Done |
| 3 | Status from Sign webhooks, signed-PDF storage, completion email | |
| 4 | Letter types with forms, reference numbers per department | |
| 5 | Cancel, declined handling | |
| 6 | Go live: nginx, TLS, DNS, nightly backup, handover | |

## How a letter is made

1. A creator fills in the form at **New letter**: who signs (a role), department, subject, recipient and text.
2. The app takes the next reference for that department and year (`HR/LTR/2026/0001`), fills the InfyStrat letterhead
   (`src/letter/template.ts`) and prints it to A4 PDF with Chromium.
3. The signature block draws a signature box and a date box, each with an invisible marker word. The app reads the
   markers' positions back out of the PDF (`src/letter/locate.ts`), so the fields land on the right page even when the
   letter runs long.
4. The creator checks the PDF and presses **Send for signature**. The app creates an envelope in InfyStrat Sign with the
   role's signer and the two fields, and sends it (`src/sign/client.ts`, Sign API v2). The letter shows as
   *Waiting for signature*.

## Who can do what

- **Creators** make and send letters (from step 2).
- **Admins** manage roles and people, and see the activity log.
- Only people on the People list can sign in, and only from `ALLOWED_DOMAINS`. Turning someone off ends their sign-in at once.
- `BOOTSTRAP_ADMINS` are always admins, so the first admin can get in before anyone is on the list.

## Run locally

```
npm install
cp .env.example .env    # set APP_URL=http://localhost:3000, DEV_LOGIN=1, BOOTSTRAP_ADMINS=you@infystrat.com
set -a; . ./.env; set +a
npm run dev
```

With `DEV_LOGIN=1` the sign-in page offers a plain email box instead of Microsoft. The app refuses to start with it in production.

```
npm test            # unit and route tests
npm run typecheck
```

## Microsoft sign-in

Create an app registration in Microsoft Entra ID (single tenant):

1. Redirect URI (Web): `https://letters.infystrat.com/auth/callback`
2. API permissions: Microsoft Graph delegated `openid`, `profile`, `email` (default, no admin consent needed)
3. Create a client secret and put the tenant ID, client ID and secret in the server's `.env`.

The app accepts only ID tokens from that tenant and that app.

## Build and deploy

GitHub Actions (`.github/workflows/build-image.yml`) tests every push and pull request, builds the image, and on `main`
pushes `ghcr.io/abdulbathish/infystrat-letters` as `sha-<commit>`, `main` and `latest`.

On the server (same one as InfyStrat Sign):

```
mkdir -p /opt/infystrat-letters && cd /opt/infystrat-letters
# copy docker-compose.yml and a filled .env (mode 600) here
docker compose pull && docker compose up -d
```

The app listens on `127.0.0.1:3002`. Data lives in the `letters-data` volume (`/data/letters.db`, SQLite).
nginx, TLS and backups are set up in step 6.

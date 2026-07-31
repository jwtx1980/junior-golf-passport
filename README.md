# Junior Golf Passport Website

Static first version of Junior Golf Passport, currently focused on Kara Walker's living golf passport.

## Local Preview

From this folder:

```powershell
python -m http.server 8766 --bind 127.0.0.1
```

Then open:

```text
http://127.0.0.1:8766/
```

## Pages

- `/` - Kara-first public homepage
- `/golfers/` - searchable directory of public passports (link-only passports are excluded)
- `/Kara/` - Kara Walker's link-only passport and owner editing surface
- `/Kara/map/` - interactive golfed states map
- `/passport/?golfer=slug` - generic passport page for public slugs or complete
  tokenized share links
- `/account/` - authentication, account settings, managed passports, visibility, and share links
- `/dashboard/` - compatibility redirect to `/account/`
- `/privacy/` - privacy policy draft
- `/terms/` - terms draft
- `/support/` - support page

## Build Direction

The public site stays centered on intentionally shared scrapbook posts. Editing
is inline on an owned golfer page; `/account/` is for account-level settings.

Current stack:

- Auth: Supabase Auth with email/password sign in and email magic-link support
- Database: Supabase tables for golfers, courses, canonical scrapbook posts (`memories`), linked golf details, photos, stamps, and share tokens
- Goals: public/private goal tracking for passport milestones
- Editing: owner controls, three-step quick add, publishing, photos, and movable stamps on the golfer page
- Photos: Supabase Storage with dashboard upload, metadata review, and signed public reads
- AI helper: Supabase Edge Function with free pasted-JSON validation and paid/entitled OpenAI path
- Course verification: manual coordinates plus optional server-side Google Places lookup

OpenAI keys should never be placed in public browser code. The browser should send rough notes to an authenticated backend function, receive structured data and a story draft, and save only after parent review.

For the remaining launch steps, real account setup, secrets, and verification
gates, see [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md).

## Supabase Backend

This repo is linked to the dedicated Junior Golf Passport Supabase project:

```text
Project URL: https://znstslovujtpmydnrcxf.supabase.co
Project ref: znstslovujtpmydnrcxf
Edge Function: passport-api
API base: https://znstslovujtpmydnrcxf.functions.supabase.co/passport-api
```

Local checks:

```powershell
deno task check:passport-api
deno task check:bootstrap-account
deno task fmt:check
npm ci
npx playwright install chromium
npm run test:browser
```

CI also starts an isolated Supabase stack and runs `npm run test:api` to verify
unauthorized and non-member writes, draft/publish transitions, share-token
revocation, and stamp validation.

Before a production migration, make a local data-and-storage export (the output
is ignored by git):

```powershell
$env:SUPABASE_URL="https://PROJECT_REF.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="..."
node scripts/backup-production.mjs
```

Deploy database migrations:

```powershell
npx supabase db push
```

Deploy the Edge Function:

```powershell
npx supabase functions deploy passport-api
```

Live API endpoints include:

```text
GET  /me
GET  /features
GET  /passports
GET  /passports/:slug
GET  /passports/share/:token
GET  /media/photos/:id
GET  /dashboard/golfers
GET  /dashboard/golfers/:id/entries
POST /passports/:golferId/share-tokens
POST /passports/:golferId/share-tokens/:tokenId/revoke
POST /posts
PATCH /posts/:id
POST /posts/:id/publish
POST /posts/:id/unpublish
DELETE /posts/:id
PUT  /posts/:id/stamps
POST /golfers
PATCH /golfers/:id
POST /courses
POST /courses/lookup
POST /rounds
POST /memories
POST /achievements
POST /tournaments
POST /goals
POST /photos
PATCH /entries/:kind/:id
DELETE /entries/:kind/:id
POST /ai/parse-pasted-result
POST /ai/draft-entry
```

Already set Edge Function secrets:

```text
JGP_SUPABASE_URL
JGP_SUPABASE_SERVICE_ROLE_KEY
```

Optional secrets:

```powershell
.\scripts\set-live-secrets.ps1
```

`OPENAI_API_KEY` is required before built-in AI works. `GOOGLE_PLACES_API_KEY`
enables dashboard course lookup and verified map pins through Google Places.
Google Places is optional for launch because manual coordinates already work.
Built-in AI drafting is capped server-side at 25 drafts per account per UTC day
by default. Set `JGP_AI_DAILY_LIMIT` as a Supabase secret to change that cap.

The free `Use Your Own AI` flow does not require an OpenAI key because users copy
the generated prompt into their own AI tool and paste JSON back into the
dashboard.

## Account Bootstrap

Create or update the real Kara/Jamie accounts with the local bootstrap wrapper.
It prompts for the Junior Golf Passport service-role key. Do not commit the
service-role key.

```powershell
.\scripts\bootstrap-live-accounts.ps1
```

The wrapper sets:

- Kara: `kara.walker5115@gmail.com`, temporary password `password`, owner access,
  AI access, first-sign-in password update required.
- Jamie/JW: `jwtx1980@gmail.com`, temporary password `password`, admin access,
  AI access, first-sign-in password update required.

## Domain

The `CNAME` file is set to:

```text
juniorgolfpassport.com
```

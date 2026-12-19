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
- `/training/` - single range-day review, opened from an editor's passport or a separate expiring link
- `/passport/?golfer=slug` - generic passport page for public slugs or complete
  tokenized share links
- `/account/` - authentication, account settings, managed passports, visibility, and share links
- `/dashboard/` - compatibility redirect to `/account/`
- `/privacy/` - privacy policy draft
- `/terms/` - terms draft
- `/support/` - support page

## Range days

An editor opens **Range days** on the golfer's passport, selects a session and
uses **Share session** to create a view-only link. Copy it before closing the
dialog. The database retains only a hash of the secret. Each link expires after
30 days and can be revoked from the same dialog. Anyone with a copy can open
that session and download media. No login or feedback form is shown to guests.
Practice scores stay in the tab until exported as CSV.

The site sends the fragment token in a POST body. Keep complete links out of
source control, logs and screenshots. The API issues signed URLs for up to five
minutes. Revocation blocks new requests for the report and new URLs. It cannot
erase a report or media already downloaded. A passport link grants no access
to training, regardless of the golfer's directory settings.

### Import a JW Golf range day

Keep the ZIP outside the website directory. For a version 1.0 export matching
the 5-wood and driver review format, use Python 3.10+ to verify it locally.
Review the images, session, transcript and practice plan before uploading.

```powershell
python scripts/import-range-day.py "C:\private\range-day.zip"
```

Once migration 017 is applied, run the import with the intended golfer slug
and the same server-side environment variables as the backup script.

```powershell
python scripts/import-range-day.py "C:\private\range-day.zip" --upload golfer-slug
```

The import copies selected data, plain-text captions and transcript, and
the review media into private storage. It rejects duplicate session IDs for
the same golfer. The import does not create a share link.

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

Before a production migration, make a local export. The backup includes every
application table, paginated Supabase Auth users, every Storage object, and a
manifest with record counts, byte counts, and SHA-256 checksums:

```powershell
$env:SUPABASE_URL="https://PROJECT_REF.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="..."
node scripts/backup-production.mjs
Remove-Item Env:\SUPABASE_SERVICE_ROLE_KEY
```

Backups are written under `backups/production-TIMESTAMP/` and are ignored by
git. They contain sensitive account data, private passport records, share-token
records, and original uploaded files. Keep them access-restricted and encrypted
at rest, never commit or upload them to an unapproved service, and delete them
according to the project's retention policy.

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
POST /posts/:id/course-photo
GET  /saved
GET  /saved/:id
POST /saved
DELETE /saved/:id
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
enables course lookup and optional course photos through Google Places (New).
The server uses Text Search, Place Details and Place Photos. Story covers
prioritize family photos, with other published visits labeled by date. Google
images load on demand with attribution and are never copied into Storage.
Set `JGP_COURSE_PHOTO_LIMIT` to cap fallback attempts across the site per UTC
day (default 100, zero disables). Each attempt can involve two billable calls.
Lookup works independently of the photo limit. A configured key can still
return 403. Check provider access before assuming search or photos are available.
Manual course entry and illustrated covers work without Google.

The fictional sample lives at `/sample/`. The four owner tabs are Scrapbook,
Courses, Practice and Shared. Published practice notes appear in the scrapbook.
Private range days use separate grants. Saved links reference the original
grant and stop working when revoked or expired.
Built-in AI drafting is capped server-side at 25 drafts per account per UTC day
by default. Set `JGP_AI_DAILY_LIMIT` as a Supabase secret to change that cap.

The free `Use Your Own AI` flow does not require an OpenAI key because users copy
the generated prompt into their own AI tool and paste JSON back into the
dashboard.

## Account Bootstrap

Create or update the launch owner and administrator accounts with the local
bootstrap wrapper. It prompts for any omitted account details, both unique
temporary passwords, and the Junior Golf Passport service-role key. Passwords
and the service-role key are collected through hidden prompts and must never be
committed.

```powershell
.\scripts\bootstrap-live-accounts.ps1 `
  -OwnerEmail owner@example.com `
  -OwnerDisplayName "Passport Owner" `
  -AdminEmail admin@example.com `
  -AdminDisplayName "Passport Administrator"
```

The wrapper grants owner access to the first account and administrator access
to the second. Both receive AI access and must replace the supplied temporary
password on first sign-in.

## Domain

The `CNAME` file is set to:

```text
juniorgolfpassport.com
```

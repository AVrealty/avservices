# AV Services API — Phase 1

Express + TypeScript, Neon PostgreSQL, Drizzle ORM, Nodemailer, Google OpenID Connect, and revocable HTTP-only cookie sessions. See [database tables](../DATABASE_SCHEMA.md) for the implemented schema.

## Production notifications

Use SendGrid and Twilio over HTTPS. See [notification configuration and rollout](NOTIFICATIONS.md) for environment variables, event coverage, sender registration, retries and required schema changes. This supersedes the historical SMTP-only notification instructions below.

## Database schema

The six table definitions and constraints are ready in `src/db/schema`, with one file per table: `users.ts`, `authIdentities.ts`, `authSessions.ts`, `authTokens.ts`, `mediaAssets.ts`, and `technicianProfiles.ts`. `index.ts` re-exports the schema, `enums.ts` contains PostgreSQL enums, and `columns.ts` shares timestamp builders. The user/media circular foreign keys use lazy references. Drizzle maintains its own migration metadata separately. `$onUpdate` maintains update timestamps for Drizzle writes; it is not a PostgreSQL trigger. Any future non-Drizzle writer must set `updated_at` explicitly.

## Local setup

Use Node.js 24 LTS. From `backend`, install dependencies and copy `.env.example` to `.env`. Fill in a **development** Neon pooled URL for runtime, direct URL for migrations, SMTP credentials/from-address, and a random CSRF secret. Never commit secrets.

Generate a local CSRF secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` and save it only in `.env`.

Review the schemas and confirm the target development database, then generate and apply migrations:

```sh
npm run db:generate
# Review generated SQL and confirm target environment before proceeding.
npm run db:migrate
```

Runtime does not use `DATABASE_MIGRATION_URL`. Both the API and migration configuration normalize remote database URLs to `sslmode=verify-full` for certificate and hostname verification. Apply migrations before using account flows; an unavailable database or schema returns a safe service-unavailable response.

```sh
npm run dev
```

Development uses Nodemon with tsx to run TypeScript. Saving files under `src` or changing `.env` restarts the API automatically; a short delay combines rapid saves into one restart. Production continues to use `npm start` with the compiled build.

In another terminal, start the frontend using its existing `npm run dev`. Open **http://localhost:5173**. Vite proxies `/api` to the Express server on port 4000. Use one hostname consistently; cookies are host-bound. Frontend preview on port 4173 requires changing `APP_URL` and `ALLOWED_ORIGINS` accordingly. The API binds to loopback for local development; deployment is outside Phase 1.

## Email/password verification

Register Customer or Technician with email/password to open the verification screen automatically, with the submitted email filled in. Enter the 8-character alphanumeric code from the email. Codes are case-insensitive, expire after 10 minutes, and can be used once. Generated codes contain both letters and numbers and exclude visually ambiguous I/O/0/1. Opening the page does not verify an account; confirmation requires submitting email and code. Successful verification replaces the instructions/form with an “Email verified” confirmation and a Continue to login link. Google registration/login skips emailed codes and opens the role dashboard after Google identity validation.

Verification accepts five attempts/email/15 minutes and ten attempts/IP/15 minutes; issuance/resend limits apply separately. Resending invalidates the previous code and does not reset verification attempt limits. The UI shows a 60-second resend cooldown. Store only an email/purpose-bound HMAC-SHA-256 digest in `auth_tokens.token_hash`, using domain-separated keying with `CSRF_SECRET`; raw codes never appear in API responses, logs, URLs, or browser storage. Rotating the secret invalidates outstanding codes. Session tokens remain separate high-entropy random values. Previously emailed token links are not accepted by the code-entry API; request a new code.

Passwords accept 12–128 characters without trimming, use salted Argon2id, and rehash after successful login if parameters change. Phone is optional and, when supplied, must include the country code. Duplicate registration returns `409`: `EMAIL_REGISTERED_WITH_GOOGLE` directs Google accounts to Continue with Google, and `EMAIL_ALREADY_REGISTERED` directs password accounts to login. The form stays open instead of redirecting to code entry. Existing accounts/identities are never overwritten or automatically linked, including concurrent signup races. Invalid input returns a field-specific message without reflecting submitted values. Customers, technicians, and admins require verified email; admin-provisioned staff do not.

Resend cooldown is 60 seconds and the account limit is five email-token issuance attempts/hour, including initial signup. User-row locking and a partial unique token index serialize replacement. SMTP runs after commit; failures leave an account recoverable through resend. Successful SMTP acceptance does not prove delivery. Use an approved test recipient/fake SMTP inbox for development.

## Google setup

Google is implemented but optional to configure initially. Leave all three `GOOGLE_*` values empty to use email/password only; the Google button returns an explicit unavailable message. To enable it:

1. Configure Google Cloud consent/branding, audience, and test users; create a **Web application** OAuth client.
2. Register exactly `http://localhost:4000/api/v1/auth/google/callback` as an authorized redirect URI.
3. Fill `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in local backend `.env`, then restart the API.
4. Open the frontend on **localhost**, not `127.0.0.1`, so its browser-binding cookie reaches that callback hostname. Use the selected role on Register; Login uses an existing stored role.

Only `openid email profile` is requested. State, browser binding, nonce, PKCE S256, authorization-code exchange, ID-token signature/issuer/audience/expiry checks, verified-email claim, and applicable authorized-party checks protect the flow. Provider tokens are not stored or returned. A validated Google identity with `email_verified=true` satisfies email verification: new Google users have `email_verified_at` set during account creation, receive an app session, and go directly to their role dashboard. No email-verification token or email is issued. Technician professional status remains `unverified`. A Google identity is never auto-linked by matching email. Staff/admin provisioned by the operator use email/password; linking methods is deferred.

Existing linked Google accounts left unverified by the earlier flow are verified at their next Google sign-in only if the validated Google email matches the stored account email. This update revokes old outstanding verification codes in the same transaction. Suspended/deactivated accounts remain blocked, and a mismatched unverified email requires support rather than silently changing or verifying another address. No bulk backfill is required.

After Google identity validation, an unknown email used from Login shows “No account found” and a Create an account action. An email registered with a password shows “Log in with your password” from either Google Login or Register; the account is never linked, overwritten, or signed in automatically. Expired OAuth state and Google provider failures have separate retry messages so they are not presented as account-registration problems. Callback URLs contain only allowlisted outcome codes, not account emails or provider tokens.

OAuth transactions are bounded, one-time, and process-local with ten-minute expiry. Restarting the API invalidates pending flows. A Google redirect clears the existing memory-only service-request draft; the UI warns before leaving that flow. No draft/ticket persistence has been added.

## Privileged accounts

Run the interactive provisioning command below to create the first admin. Password input is hidden and no password is accepted as a CLI argument or stored in a seed file.

```sh
npm run account:create -- --bootstrap
```

Bootstrap only creates an admin when none exists; a transaction-scoped advisory lock prevents simultaneous bootstrap accounts. Then verify its email and log in normally.

For additional staff/admin accounts:

```sh
npm run account:create
```

Supply the creating active admin's user ID at the prompt. The repository validates the creator in the transaction and records `created_by`. Treat this CLI as a trusted operator tool: anyone with its database credentials already has backend-level access. No public privileged-registration, promotion, invitation, or technician-verification endpoint exists. Existing emails are not overwritten; bootstrap after an admin exists is rejected.

## Endpoints

All auth/role endpoints use `/api/v1`:

| Endpoint | Behavior |
|---|---|
| `POST /auth/register` | Strict registration; new account `202`, duplicate email `409` with sign-in guidance; no session |
| `POST /auth/verify-email` | Submit `{ email, code }`; consume the code and verify that user atomically |
| `POST /auth/resend-verification` | Neutral `202`, cooldown and issuance limits |
| `POST /auth/login` | Password login, creates session cookie |
| `POST /auth/change-password` | Restricted staff session and CSRF; `{ currentPassword, newPassword }`; replace temporary password and revoke all sessions |
| `GET /admin/staff?page=1` | Active admin only; at most 20 safe staff rows plus pagination metadata |
| `POST /admin/staff` | Active admin and CSRF; `{ fullName, email, phone? }`; create staff and email temporary credentials |
| `POST /admin/staff/:id/resend-onboarding` | Active admin and CSRF; empty JSON body; replace pending staff credentials and revoke prior sessions |
| `POST /auth/forgot-password` | Submit `{ email }`; neutral `202`, sends a reset code for active password accounts |
| `POST /auth/reset-password` | Submit `{ email, code, password }`; atomically consume code, update password, revoke all sessions |
| `GET /auth/me` | Safe user, current role/status, CSRF token, role dashboard path |
| `POST /auth/logout` | Revoke current session and clear cookie |
| `POST /auth/google/start` | Start browser-bound Google Login/Register |
| `GET /auth/google/callback` | Consume transaction, validate Google identity, fixed frontend redirect |
| `GET /customer/dashboard` | Customer-only sample |
| `GET /technician/dashboard` | Technician-only sample and verification message |
| `GET /staff/dashboard` | Staff-only sample |
| `GET /admin/dashboard` | Admin-only sample |
| `GET /profile` | Current user's safe profile, including nullable secondaryPhone |
| `GET /profile/security` | Fully authenticated account's password capability; no credential hashes returned |
| `POST /profile/password` | CSRF-protected currentPassword/newPassword change; keeps current session, revokes others and outstanding recovery codes |
| `POST /profile/email/request` | CSRF-protected `{ email }`; sends separate authorization/verification codes to current/new addresses |
| `POST /profile/email/confirm` | CSRF-protected `{ email, currentCode, newCode }`; verifies both and atomically changes email, revoking other sessions and recovery codes |
| `GET /payments/history?page=1` | Customer-only confirmed payment history, 10 records/page, with service names and invoice IDs |
| `GET /payments/:id/invoice` | Customer-owned paid invoice HTML based on the paid estimate; no internal payment notes. Add `?download=1` to download a server-generated PDF invoice. Customer request details offer both view and PDF download actions after payment is confirmed. |
| `POST /profile` | CSRF-protected self-update `{ fullName, phone, secondaryPhone? }`; phones may be null; direct email/role/status changes rejected |
| `POST /profile/avatar` | CSRF-protected JPG/PNG/WebP binary body, at most 5 MB; upload to Cloudinary and attach only to current user |
| `POST /profile/avatar/remove` | CSRF-protected empty JSON object; detach current picture and retire its asset |
| `GET /admin/overview` | Admin-only exact staff/total/active/suspended account counts |
| `GET /admin/accounts` | Admin-only paginated directory; optional `role`, `status`, `search`, and `page` |
| `GET /admin/accounts/:id` | Admin-only read-only safe account detail, including contact and technician status |

`GET /api/health` reports process health only, not database readiness. Protected endpoints fail closed if the database cannot authorize access. Status/role are resolved from the database on each request. A missing technician profile blocks access rather than assuming approval.

Browser mutation requests require an exact allowed `Origin` and JSON content type, except the dedicated profile-avatar upload accepts image/jpeg, image/png, or image/webp bytes. Protected mutations require `X-CSRF-Token` from login or `/auth/me`. Session cookies are HTTP-only, SameSite=Lax, expire absolutely after 24 hours, and use Secure + `__Host-` names in production. Logout affects only the current session. Tokens never go into localStorage/sessionStorage.

## Profiles, media, and account visibility

All four roles can edit their own name/phone/secondaryPhone and upload, replace, or remove their profile picture after full authentication. `secondaryPhone` is optional in profile updates (omission preserves the stored value; null clears it). The endpoint derives the user ID from the session, rejects other fields, and rechecks the live session, password-change requirement, and active account inside write transactions. Role, status, and technician approval are not editable through profiles. Email can only change through the dedicated verified flow. Changed details appear in subsequent `/auth/me` responses and immediately update the frontend workspace state.

Primary and secondary phone inputs are independent international strings stored in nullable `users.phone` and `users.secondary_phone`. The shared validator in `modules/users/phone.validation.ts` uses libphonenumber-js with full metadata, requires an international calling code, rejects invalid numbers, extension text, and surrounding prose, and saves normalized values such as `+15125550123`. Registration and staff creation may omit a primary phone; profile removal uses null. Country selection and national-number formatting happen in the frontend. Existing formatted database values are not bulk-rewritten.

Migration `0009_confused_korvac.sql` adds secondary phone and the durable `account_email_changes` challenge table. Apply reviewed pending migrations before deploying these account changes. Email codes are HMAC hashes bound to the account, current email, target email, session and code purpose. They expire after 10 minutes, permit five failed guesses per challenge, and are replaced on resend (one minute cooldown, five sends/hour stored in PostgreSQL). Successful email changes retain issuance counters, consume the codes and revoke other sessions/recovery codes in the same transaction; duplicate-email races roll back. Existing Google provider subjects are preserved, so changing contact email does not move a Google identity. Password changes require the current password and a different new password, retain the current session and revoke other sessions, recovery codes and pending email changes. SMTP delivery uses the existing backend configuration; no live emails are sent by the tests.

Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` together on the backend. Empty values leave text-profile features usable and return a clear unavailable message for new pictures. Credentials never enter frontend configuration. The avatar adapter uses native fetch/FormData; request evidence uses the Cloudinary SDK for independent resource lookup, deletion and signed authenticated delivery.

Pictures are limited to 5 MB and validated against their content signatures before the provider decodes/processes them. Signed upload parameters restrict formats, disable overwrite, and limit the stored image to 1024×1024. The backend accepts no arbitrary URL or remote resource from the client. File bytes exist only transiently in request memory; PostgreSQL stores Cloudinary IDs/metadata in the existing `media_assets` table, and users reference them through the existing avatar FK. Delivery URLs are derived for public avatar images only. Sensitive document upload/delivery is outside this feature.

Replacing/removing an avatar detaches the old reference and marks owned, unreferenced image metadata pending deletion. Provider deletion uses cache invalidation; metadata becomes deleted only after confirmation. Failures remain pending for `npm run media:cleanup`, which processes at most 100 unreferenced pending image rows per invocation. Failed/unconfirmed uploads receive best-effort orphan cleanup; if database attachment and provider cleanup both cannot be confirmed, the server logs the generated public ID for reconciliation. External storage and database transactions are not claimed to be atomic. No cleanup command is run automatically during development.

Admin overview counts come from one aggregate query across all accounts, not from a paginated staff list. Account lists are bounded to 20 rows with `hasMore`, stable ordering, role/status/search filters, and explicit safe projections. Admins can view customer, technician, staff, and admin profile/contact/status data; credentials, hashes, tokens, and OAuth subjects are never returned. Staff and other roles receive 403 for these administrative APIs. Lists default to active accounts; `includeInactive=true` includes suspended/deactivated accounts, and an explicit `status` selects that status. Staff assignment-specific data and service workflows remain deferred; these APIs must not be reused as a staff directory shortcut.

Admin account access actions:

| Endpoint | Body | Behavior |
| --- | --- | --- |
| `POST /api/v1/admin/accounts/:id/status` | `{ status: "active" \| "suspended" \| "deactivated", confirmationEmail }` | Changes status, preserving profile records; actual changes revoke all sessions and verification/reset tokens |
| `POST /api/v1/admin/accounts/:id/delete` | `{ confirmationEmail }` | Permanently deletes the user and sign-in/technician records; queues owned public profile images for Cloudinary deletion |

Both actions require an active unrestricted admin session, allowed Origin, CSRF, UUID validation, strict input validation, matching target email, and rate limits. The database transaction locks the actor and target in UUID order and rechecks current role/status/session/password setup. Admins cannot change their own status or delete themselves. Restored users must log in again. Suspension/deactivation block password and Google sign-in through the existing current-account-status checks.

Permanent deletion preserves other users created by the target admin, clearing only their `created_by` reference. It blocks shared media, non-profile documents, and unexpected restrictive dependencies instead of cascading through them. `media_assets.uploaded_by` is now nullable with `ON DELETE SET NULL`; apply the corresponding reviewed migration before deleting accounts with uploads. Pending media metadata survives the user deletion, and existing `media:cleanup` retries provider failures. The API confirms account deletion after the database commit; Cloudinary cleanup runs afterward and may remain pending. Deleted metadata is retained without an uploader; deletion is not a claim of immediate removal from provider caches or database backups. Audit diagnostics record actor/account IDs and status without credentials or contact details.

## Modules and provider services

`modules/admin/staff.*` implements staff provisioning, bounded staff listing, and credential replacement separately from service operations. Admins do not assign technicians, edit estimates, schedule visits, or verify completed work. New staff skip email verification and receive a generated 12-character temporary password that expires after 24 hours. Staff created through the operator CLI also receive temporary-password state and a credentials email. `users.email_verified_at` is not falsely marked verified for staff.

Temporary login issues only a password-change session, lasting at most 15 minutes and capped by credential expiry. `/auth/me` returns `passwordChangeRequired` and `nextPath`; ordinary authorization rejects these sessions. Staff must use a different 12–128 character password. Initial change/reset clears onboarding flags, revokes all sessions, and requires fresh login. A restricted cookie never becomes a normal session by clearing a flag. Existing accounts keep their original onboarding defaults.

Staff email sending occurs after the transaction. An SMTP error returns `delivery=unconfirmed` while retaining the account; admin resend rotates credentials rather than storing/recovering plaintext. SMTP acceptance is not an inbox delivery guarantee. Resend has a persisted 60-second cooldown using the identity update time, plus process-local five-attempt/account/hour limits; creation is limited per admin and routes per IP. Shared limits are required for a multi-instance deployment. No new environment variables are required. The schema adds two password-identity fields, a restricted-session field, and a role/date/id listing index; apply the reviewed additive schema update before running these queries.

Password recovery starts from “Forgot password?” on login. Reset codes contain eight letters/numbers, expire after ten minutes, and use a separate email/purpose-bound HMAC digest in the existing `auth_tokens` table. Codes never appear in URLs, API responses, or browser storage. Issuance uses a 60-second cooldown and maximum five codes/account/hour; additional limits cover requests per email and IP. Reset attempts allow five/email/15 minutes and ten/IP/15 minutes. Replacements revoke old codes without clearing failed-attempt limits. Unknown, unavailable, and Google-only accounts receive the same response; Google-only accounts retain Google sign-in. Resetting does not verify email or sign in automatically. All existing sessions are revoked atomically with the password update; an in-flight login with the old password cannot create a new session after the reset. SMTP failures are logged and a new code can be requested after the cooldown. No schema migration is required.

`modules/auth` owns validation, auth services, routes/controllers, database queries, and ephemeral OAuth transactions. `modules/users` provides explicit safe response serialization. `modules/dashboard` enforces exact role access. Shared provider adapters live in `services/email` and `services/oauth`. `db` owns the bounded PostgreSQL pool and centralized Drizzle schema. Importing the app for tests creates no database connection.

Runtime uses indexed canonical email/provider-subject/session-token lookups. Session restoration uses bounded joins for the user, password-onboarding flags, technician status, and avatar metadata. It does not load password hashes, token history, or file contents. Role APIs return only safe projections. Pool maximum is ten connections per process; the aggregate across future instances must fit the selected Neon compute/pool capacity. Remote database URLs use `sslmode=verify-full` for certificate/hostname verification. No throughput/concurrency guarantee has been benchmarked.

## Development diagnostics

With `NODE_ENV=development`, API failures log request IDs, request method/path, error messages/codes, stack frames, and nested causes to the terminal. Expected `401 UNAUTHENTICATED` responses from `GET /auth/me` are quiet session checks, including after logout; protected endpoints still reject and log unauthorized access, and database failures remain visible. SMTP, Google sign-in, database pool, startup, and maintenance failures also retain useful diagnostics. Credentials, database URLs, SQL parameters, and auth secrets are redacted; request bodies and provider request/response objects are not dumped. Validation failures report affected fields and issue codes without submitted values.

Production keeps concise error summaries and safe API responses. Browser development builds log original API/network failures to the browser console with the method/path, excluding request bodies, auth headers, and URL query values. Development logging does not require changing API responses or exposing backend stacks to clients.

## Checks and maintenance

Code uses Prettier with two-space indentation and a 100-character print width. Run `npm run format` to format backend source, tests, and configuration, or `npm run format:check` to check formatting. To format on save in VS Code, install the Prettier extension (`esbenp.prettier-vscode`), select it as the formatter for TypeScript, and enable Format On Save. The backend `.prettierrc.json` supplies the shared style. Generated migrations, build output, lockfiles, and environment files are excluded from formatting.

```sh
npm run format:check
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```

Tests exercise real HTTP routes/services, real Argon2 hashing, captured email, mocked Google provider/claims, and an in-memory repository. They do not validate PostgreSQL constraints at runtime or live external delivery. Integration checks should cover registration → email → login → refresh → role dashboard → logout, Google sign-in with a test user, and staff/admin provisioning against development services. Verify database constraints/concurrency and run realistic load tests before public launch.

Maintenance: `npm run sessions:cleanup` deletes expired/revoked session rows. Retain verification-token issuance history for rate limiting; account/token data is not automatically deleted.

The dependency audit identifies moderate development-tool findings through Drizzle Kit's transitive esbuild loader and Nodemon's transitive minimatch dependency. These packages are development-only. Review upstream tooling updates separately; avoid forced downgrades or incompatible transitive overrides.

## Remaining phase boundaries

Rate limiting and OAuth state remain process-local. A multi-instance deployment needs shared limits/state, trusted proxy configuration, measured capacity, HTTPS and deployment review. Account linking, technician verification evidence, inspection reports, estimates and completion workflows remain deferred. Request intake, staff review, technician assignment and planned inspection scheduling are implemented below. All technicians start `unverified`; professional verification requirements await client confirmation.

## Service requests and initial review

Customers select 1–10 distinct service types at one property and enter one common description. Description, timing preference and priority (`low`, `normal`, `high`, default Normal) stay on the parent. The server fixes TX/US and derives customer ownership from the current session. The property address/pin is a snapshot. Staff confirm coverage and actual work scope later.

Seven additive tables are defined in individual schema files: `service_categories`, `service_requests`, `service_request_items`, `service_request_attachments`, `service_request_events`, `media_upload_intents`, `notification_outbox`. See [database tables](../DATABASE_SCHEMA.md) for columns, enums, indexes and retention rules. Existing account/auth/media columns are unchanged. A customer with submitted history cannot be permanently deleted; suspension/deactivation still work. Staging-only media cleanup survives account deletion.

| Endpoint relative to `/api/v1` | Behavior |
| --- | --- |
| `GET /services` | Public active catalogue and intake limits |
| `POST /request-uploads` | Customer signs a scoped staging upload |
| `POST /request-uploads/:id/complete` | Customer owner confirms independently verified media |
| `POST /request-uploads/:id/discard` | Customer owner queues unused upload cleanup |
| `POST /requests` | Customer atomic submission; 201 on creation, 200 on matching replay |
| `GET /customer/requests`, `GET /customer/requests/:id` | Customer's own requests |
| `GET /staff/requests`, `GET /staff/requests/:id` | Staff operational queue/details |
| `GET /admin/requests`, `GET /admin/requests/:id` | Admin read-only visibility |
| `GET /{customer,staff,admin}/request-summary` | Exact-role scoped request counts; customer responses also include the next scheduled visit |
| `POST /staff/requests/:id/start-review` | Staff only; expected version and optional priority; submitted to under_review |
| `GET /requests/:id/attachments/:attachmentId/content` | Authorized private streaming with single byte-range support |

Lists accept `status`, `priority`, `category`, exact `reference`, inclusive `from`/`to` dates, `limit` (1–50, default 20) and a keyset `cursor`. Customer submission dates use America/Chicago day boundaries, including DST; staff/admin dates retain UTC semantics. Customers cannot choose another customer's scope. Detail responses exclude hashes, storage credentials, raw provider URLs and actor IDs; staff/admin get only the required name/email/phone contact projection. Technicians have no access to unassigned requests. Admin cannot perform review operations.

The customer request overview adds `group=active|completed` (closed is completed), `q` (bounded, case-insensitive request-reference or service-name substring search), and `sort=newest|oldest`. Both sort orders use the matching date/ID keyset direction. The UI clears the cursor on filter or ordering changes. Summary counts remain account-wide: `completed`, `scheduled` (requests with a future/current active scheduled visit) and `reviewing` (staff request, inspection or completion review), alongside the existing fields. Customer summary `nextVisit` contains the earliest owned scheduled visit's ID, request ID, date and assigned service names, or null. Customer request-list `nextVisit` now includes the appointment ID and date. Closed requests, ended assignments and cancelled/past visits are excluded from upcoming visit reads. No schema change is required.

Submission uses a dedicated 128 KiB JSON parser; other JSON endpoints retain 16 KiB. Input contains a UUID `submissionKey`, distinct ordered `categoryIds`, a required common `description` (1–2,000 characters), address/pin, preferred timing, priority, and attachments containing `uploadIntentId`. Attachments apply to the whole request. Strict validation rejects per-service descriptions/mappings, duplicate categories, privileged fields and arbitrary URLs. Customer/live-session locks and a unique key/hash prevent duplicate submissions. Request, category links, evidence links, event and email jobs commit together; no provider call runs inside this transaction.

The shared-description schema update adds nullable `service_requests.description` for historical compatibility, permits null item descriptions and generates item keys on insertion. New requests save the description once on the parent; existing item descriptions/notes remain intact and are combined in detail responses when no parent description exists. Deploy the reviewed schema update before this API version; preserve applied migration history.

### Evidence configuration

Request uploads require the three `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` settings. `CLOUDINARY_REQUEST_IMAGE_PRESET` and `CLOUDINARY_REQUEST_VIDEO_PRESET` are optional: leave them blank to upload using explicitly signed parameters. If supplied, use an existing **signed** preset without incoming transformations, because verification requires exact source bytes. Cloudinary presets do not provide per-preset file-size limits; the application validates 20 MB/image and 200 MB/video before issuing an intent and independently checks actual provider bytes on completion. Confirm the provider account supports 200 MB videos and the required storage/bandwidth. See [upload parameters](https://cloudinary.com/documentation/image_upload_api_reference) and [preset limitations](https://cloudinary.com/documentation/upload_presets).

The request permits six files and 1,200 MB total (1.2 GB; binary MB units). Direct browser uploads avoid sending large file bodies through Express; files above 100 MB use 6 MiB chunks. Fixed public IDs, allowed formats, authenticated delivery and overwrite protection are signed, along with an optional preset when configured. The server independently checks resource identity, actual format, exact size and dimensions; audio-only resources are rejected. Only verified, owned, unexpired uploads for the submission draft can attach. Private reads authorize the parent before proxying a signed upstream stream with private/no-store caching. PostgreSQL stores identifiers/metadata only.

Staging expires after one hour. Issuance limits active files per draft/account, and unused intent cleanup has a ten-minute expiry grace period and repeated late-arrival reconciliation for up to 24 hours. Attached evidence is excluded. Public avatar cleanup stays separate.

### Catalogue, mail and cleanup

Request intake reads active service types from `service_categories` through `GET /services`. Service catalogue management has no admin interface in this phase.

Set optional `REQUEST_NOTIFY_EMAILS` to comma-separated staff inboxes (deduplicated, at most ten). Each submission queues a customer receipt and configured staff notifications. An empty list disables staff emails; queue visibility remains available. Messages contain a reference and authenticated link without property/evidence data. Existing SMTP settings are reused.

```sh
npm run notifications:process
npm run request-uploads:cleanup
```

The API automatically sends queued notification emails after successful write actions, without delaying the response for SMTP or inbox delivery. It also checks pending messages at startup and every 30 seconds. No separate notification command or scheduler is required while the API is running; `notifications:process` remains available for manual batches. Notification claims use SKIP LOCKED, five-minute leases/tokens, exponential retry and a five-attempt ceiling. Delivery is at least once; failed jobs remain available for support review. Schedule request-upload cleanup about every ten minutes; that command processes a bounded batch and exits. Upload cleanup checks image/video/raw authenticated endpoints and retains failed cleanup work.

For production installations without development dependencies, build before packaging and run `node dist/scripts/processNotifications.js` and `node dist/scripts/cleanupRequestUploads.js` instead of the TypeScript commands.

Automated tests exercise real routes/services, captured production Drizzle SQL with scripted drivers, role/CSRF/session enforcement, replay/rollback, provider metadata, private range streaming, chunking and SMTP leases without a database connection or live sends/uploads. Deployed PostgreSQL constraints, concurrent API instances, provider presets/quota and live SMTP still need development-environment integration and load checks. Provider behavior follows [Cloudinary uploads](https://cloudinary.com/documentation/upload_images), [restricted delivery](https://cloudinary.com/documentation/control_access_to_media) and [Admin resource lookup](https://cloudinary.com/documentation/admin_api#get_details_of_a_single_resource).

## Technician assignments and inspection appointments

### Workflow emails and templates

All transactional emails use `services/email/email.template.ts`: a navy header, red action button, detail tables, a highlighted verification code when applicable, and a plain-text alternative. User-provided text is HTML-escaped. Email links require the recipient's normal authenticated access; codes and temporary passwords are never put in URLs.

New notification flows:

| Event | Email recipients | Content |
| --- | --- | --- |
| Estimate sent | Request customer | Total, revision, and estimate review link |
| Estimate approved / changes requested | Active staff | Customer decision, estimate total, and request link |
| Accepted completion shared for confirmation | Request customer | Completion confirmation link; no internal report notes |
| Payment confirmed | Request customer | Amount, payment method, current closure status, and attached PDF invoice |
| Request closes after an earlier payment | Request customer | Closure confirmation and attached paid invoice |
| Customer reports a completion issue | Active staff and relevant assigned technician | Follow-up prompt and role-specific request link |
| Upcoming visit | Customer and assigned technician | Visit date/time and request link |

Date-only visit reminders are due at 9 AM America/Chicago on the day before the visit. Legacy timed visits are due 24 hours before their start. The API checks upcoming visits every minute, including previously booked visits; if a reminder was missed during downtime, it can be sent on restart while the visit is still upcoming. Visits booked after the reminder time receive their immediate appointment email rather than another reminder. Rescheduled/cancelled visits and ineligible recipients are checked again before sending. Unique event/kind/recipient keys prevent repeated scheduling.

**Migration prerequisite:** `request_notification_kind` has nine new values in `src/db/schema/requestEnums.ts`: `customer_estimate_ready`, `staff_estimate_decision`, `customer_completion_ready`, `customer_payment_confirmed`, `customer_request_closed`, `staff_completion_issue`, `technician_completion_issue`, `customer_visit_reminder`, and `technician_visit_reminder`. The project owner must generate, review, and apply the migration before using these new workflow actions. No migration was generated or applied as part of this implementation. No SMTP environment variables changed.

Verification: HTML email previews were checked at desktop and mobile widths. Existing transaction fixtures need additional expected recipient/outbox queries for these new side effects; test files were left unchanged at the owner's request. End-to-end sends of the new kinds require the migrated database and configured SMTP.

`modules/assignments` owns staff operations, scoped reads, strict validation, and transaction helpers. Three individual schema files define `service_assignments`, `service_assignment_items`, and `service_appointments`. Events gain operation keys/hash, assignment/appointment context and bounded server audit JSON. The existing notification queue gains event context, partial deduplication and superseded state. Apply the reviewed additive migration before running the new API/worker; existing request descriptions, scope history, receipts and account/auth data are retained. See [database tables](../DATABASE_SCHEMA.md).

| Endpoint relative to `/api/v1` | Behavior |
| --- | --- |
| `GET /staff/technicians` | Limited operational directory; search/name, eligibility, counts, pagination |
| `GET /staff/requests/:id/assignments` | Request coverage and recent assignment history |
| `GET /{staff,admin}/assignments` | Paginated group directory with technician, status, name/city/reference filters |
| `POST /staff/requests/:id/assignments` | Assign selected request item IDs to one eligible technician |
| `POST /staff/assignments/:id/reassign` | Transfer selected current service links to another technician |
| `POST /staff/assignments/:id/end` | Release all remaining links and end the group |
| `POST /staff/assignments/:id/appointments` | Schedule a planned inspection |
| `POST /staff/appointments/:id/reschedule` | Change a scheduled visit and retain previous/new times in audit |
| `POST /staff/appointments/:id/cancel` | Cancel a planned visit |
| `GET /{staff,customer,technician}/appointments` | Role-scoped, paginated date-range visits |
| `GET /technician/jobs`, `GET /technician/jobs/:id` | Current assigned parent requests and read-only detail |
| `GET /technician/job-summary` | Own assigned requests, high-priority requests and upcoming/ongoing visits |

Staff mutation bodies require `operationKey` and `expectedRequestVersion`; existing group/visit operations also require `expectedVersion`. Assign/reassign uses `technicianId` and 1–10 distinct `requestItemIds` belonging to that request. Schedule/reschedule takes only `inspectionDate` in `YYYY-MM-DD` format; time-window and timezone fields are rejected. Today is permitted using the America/Chicago service date. The service rechecks current staff session, active/verified technician, coverage and expected versions under locks. A committed matching operation returns a safe replay before stale-version checks; different data under that key conflicts. All child changes, aggregate request progress, event and mail jobs commit together.

Participating user rows lock in UUID order before session/request/group/scope writes. Inspection visits record a calendar day, without reserving the whole day or enforcing time-overlap checks. Multiple requests may have the same technician and date. Partial reassignment retains the original group's appointments; releasing its last service ends the group and cancels visits dated today or later. Past planned visits never become completed inspections automatically. The current request status derives from complete service coverage and appointment coverage; it can return to `under_review` or `assigned` after removal/cancellation.

Technician list/count/detail/evidence SQL requires an active own group, unreleased scope and current active/verified profile. Parent lists use EXISTS so multiple service types produce one card. Technician details include common description/evidence/location and customer name, primary and secondary phone numbers, and email for visit coordination; administrative account fields are excluded. Reassignment removes access when no own scope remains. Technicians cannot assign, schedule, price, approve or close requests; their own reports and private assignment messages are implemented below. Admins have read-only service visibility. Assignment history blocks permanent technician deletion; suspension/deactivation remains available.

Directory and assignment pages accept `page`/`limit` (maximum 50); directory defaults to eligible technicians. Appointment queries require inclusive `YYYY-MM-DD` `from`/`to` with a maximum 93-day range; a single-day range is valid. Only staff can filter another technician. Customer scope always uses session ownership. Detail embeds at most 200 assignment groups, with active groups first; paginated staff/admin directory and date-range calendars provide further navigation.

Appointment list responses include `services`, an ordered array of service names from the visit's current unreleased assignment scope. The customer month calendar displays these with the existing technician name and scheduled date, fetching successive bounded pages until the month is complete. Service names are projected in the same scoped query; the calendar does not need one detail fetch per visit or access to a technician's broader schedule. No schema migration is required for this projection. PostgreSQL EXPLAIN validates the joined service-name projection.

The existing `notifications:process` worker handles new assignment/appointment kinds using the same SMTP settings, stable message IDs and leases. It suppresses obsolete appointment events and unavailable assignment recipients. No new environment variables or provider calls inside database transactions are added. Driver-based tests verify emitted locking/scope queries, version/replay behavior, reassignment history, date validation/filtering, audit/outbox atomicity and supersession; live PostgreSQL constraint/concurrency and SMTP integration checks remain deployment validation.

Date-only scheduling adds `inspection_date` and updates appointment constraints/indexes. Existing `starts_at`, `ends_at`, and `timezone` columns are retained as nullable legacy fields. Reads derive the original local day when a legacy row has no new date. Rescheduling records its old window in audit before clearing legacy fields. New appointment DTOs and technician `nextVisit` expose `inspectionDate`, without time-window fields. Apply the reviewed schema update before deploying these queries; existing rows require no destructive rewrite.

## Inspection, estimates, repair and closure

`modules/work` owns report revisions/evidence, estimate revisions/pricing, workflow transactions, private conversations and safe read projections. Eight individual table definitions and new request/event enum values are documented in [DATABASE_SCHEMA.md](../DATABASE_SCHEMA.md). Report uploads add `purpose` and `assignment_id` to existing upload intents. Apply the reviewed additive schema update before using the new endpoints. Existing accounts, requests, uploaded files and appointment history are retained. No new environment variables are required.

| Endpoint relative to `/api/v1` | Behavior |
| --- | --- |
| `GET /service-work/requests/:id` | Role-scoped reports, estimates, coverage/readiness and assignments |
| `POST /service-work/requests/:id/actions` | Strict workflow command, validated below |
| `GET /service-work/reviews?kind=inspection\|completion&page=1&limit=20` | Staff queue of latest submitted reports |
| `GET /service-work/estimates?page=1&limit=20` | Staff/admin estimates or customer's own published revisions |
| `GET /service-work/assignments/:id/messages?page=1&limit=20` | Staff/admin or current assigned technician conversation; no customer access |
| `POST /service-work/assignments/:id/messages` | Staff/technician message with stable `operationKey` and nonblank `body` |
| `POST /service-work/uploads` | Signed upload bound to the technician's own editable report draft |
| `POST /service-work/uploads/:id/complete` | Verify provider metadata before making the file attachable |
| `POST /service-work/uploads/:id/discard` | Queue an unused draft upload for cleanup |
| `GET /service-work/reports/:reportId/attachments/:id/content` | Reauthorized private evidence streaming; supports one byte range |

Workflow commands require `operationKey` and `expectedRequestVersion`; existing reports/estimates also require `id` and `expectedVersion`. The action JSON limit is 256 KB and every string/collection is independently bounded. No arbitrary status or actor field is accepted.

| `action` | Role | Behavior |
| --- | --- | --- |
| `report_save` | Technician | Own assignment, kind, actual visit date, outcome, findings/recommendations/parts, verified upload IDs and `submit` flag. Inspection needs its appointment; completion needs the approved estimate and started repair. |
| `report_review` | Staff | Latest submitted report/version, `accept` or `changes_requested`, review note. Completion acceptance requires customerSummary and explicitly chosen sharedAttachmentIds. Unable outcomes cannot be accepted; changes require a note. |
| `estimate_save` | Staff | Accepted coverage for services requiring inspection; direct-quoted services need no assignment first. Scope/notes, 1–50 integer-priced lines and up to 50 required parts, optionally linked to a service. Only drafts can be edited. |
| `estimate_send` | Staff | Valid draft and inspection hash; supersedes prior published revisions while preserving their contents and decisions. |
| `estimate_decide` | Customer | Own current sent revision/version, `accept` or `changes_requested`; changes require a note. |
| `parts_ready` | Customer | Current accepted revision, `confirmed:true`, optional selected partIds. Applicable parts readiness is tracked independently of other work. |
| `repair_start` | Staff | Current accepted revision, selected requestItemIds, ready applicable parts, scheduled visits and active verified assigned technicians checked under locks. |
| `close_request` | Staff | Accepted completion coverage and matching customer confirmation for every service under the current approved estimate. Explicit closure only. |

Mutations recheck the actor/full session, lock the parent and relevant children, increment versions, and save audit plus inbox entries atomically. Matching committed operation-key/hash retries return a replay; changed payloads or stale versions conflict. Deadlock/serialization failures receive at most three transaction attempts, without external side effects. Customer/report privacy and technician scope are enforced in SQL and explicit projections. Published estimates cannot change during work. Direct-quoted services that have not started may be assigned or reassigned after publication; inspected or started scope stays locked. Follow-up visits remain available for open assignments. Visits with submitted reports retain their dates and cannot be cancelled.

Report drafts are persisted before evidence upload; submitted revisions are immutable and corrections create a new revision. Evidence uses the existing private provider abstraction, exact metadata verification and six-file/20 MB image/200 MB video/1.2 GB total limits. Files cannot cross intake/report contexts or report drafts. Cleanup excludes evidence referenced by either attachment table. Account-deletion restrictions preserve service history; suspension/deactivation remains available.

Customers see published estimates, required parts and public lifecycle events. Internal reports, conversations, operation keys and draft events are excluded. Technicians see their own reports, staff feedback, conversation and approved scope/parts, without pricing or customer decision notes. Admins can read submitted history but cannot mutate it. Parts are customer-provided; inventory, procurement and detailed professional verification remain outside this implementation. Stripe and cash payments are described below.

## Website notification inbox

`modules/notifications` writes `user_notifications` in the same transaction as submissions, assignment/date changes, reports/reviews, estimate publication/decisions, parts readiness, repair start, closure and messages. Recipients are active staff or involved customer/technician accounts; the actor is excluded. Source keys deduplicate entries. Draft saves do not notify. Generic reference text avoids property, evidence or message contents in the bell.

| Endpoint relative to `/api/v1` | Behavior |
| --- | --- |
| `GET /notifications?page=1&limit=20` | Own authorized inbox, unread count, pagination and server `asOf` cutoff |
| `POST /notifications/:id/read` | Mark own authorized notification read; body `{}` |
| `POST /notifications/read-all` | Mark own authorized notices created at/before `{before: asOf}` read |

Inbox endpoints require the current session; writes also require Origin and CSRF. Lists/counts/read operations enforce ownership and current request scope. Reassigned technicians lose inaccessible notices. Visible pages refresh every 30 seconds and on focus. No push provider, permission prompt, service worker, PWA or subscription table is added. Existing SMTP receipts/assignment reminders retain their separate outbox worker; the website inbox needs no worker.

Closed requests remain readable history for their authorized participants. They do not count as active technician workload or upcoming visits. Staff/customer calendars retain historical visits with closed-request context. Open assignments can receive follow-up visits after approval or a customer-reported issue without changing approved service scope. A visit with a submitted report cannot be rescheduled or cancelled; staff schedule a new visit to preserve that history.

Tests cover production Drizzle SQL, rollback/replay, role/scope isolation, multi-service coverage, revision rules, integer amounts, approval/parts/closure gates, media context/retention, messages, inbox ownership/cutoffs and HTTP session/CSRF. They use scripted drivers and test repositories without migrations, database connections, live uploads or email. Actual PostgreSQL constraints/concurrency and provider integration still require validation against the migrated development environment.

## Flexible service visits and customer completion acceptance

The customer estimates list reuses the scoped `/service-work/estimates` read, with ordered request service names and the estimate sent date added to each row. The service-name projection is part of the same joined query, retains customer ownership and draft exclusion, and requires no schema migration. Customers open a specific estimate to review the immutable scope, line items, total, parts and version-specific response controls.

Staff select an inspection requirement for each service under Plan the services. Mandatory inspection is the default for existing records. Direct-quoted services can be priced from request details before assigning a technician; customer estimate approval still comes before work. Assignment for unstarted direct-quoted services remains available after approval. Follow-up visits can be scheduled independently of assignment changes; reported visits retain their history. Dates use the existing `inspectionDate` API field for compatibility; the interface says Visit date.

Estimate parts may apply to one service or be explicitly shared across all services. Customers can confirm individual parts. Staff select which approved, assigned, scheduled and ready services to start, so lawn work can proceed while a refrigerator part is unavailable. Technicians report only selected started services and can provide corrected revisions for customer-reported issues. Other confirmed services retain their acceptance.

When accepting completed work, staff write a customer-facing summary and explicitly select any photos/videos to share. Internal findings and staff notes remain private. Customers select the completed services and choose Confirm completion or Report an issue with details. Closure requires every service's technical acceptance, customer confirmation and full payment. Verified Stripe payment or staff-confirmed cash receipt closes automatically. There is no proxy customer confirmation. Existing accepted reports without a shared summary have a staff Share completion summary action; closed history stays closed.

New commands on `POST /api/v1/service-work/requests/:id/actions` are `service_plan` (staff, full services array of id/inspectionRequired), `completion_share` (staff, accepted report id/version, customerSummary/sharedAttachmentIds), and `completion_respond` (customer, report id/version, requestItemIds, confirmed/issue_reported decision and note). `repair_start` accepts selected requestItemIds, `parts_ready` accepts selected partIds, and completion report saves accept selected requestItemIds. Existing CSRF, session, request/report versions and stable retry keys apply. Website notifications cover sharing and customer responses. Push/PWA and inventory remain excluded; payment is implemented separately below.

## Stripe Checkout and cash receipt confirmation

Apply the reviewed migration `0008_polite_warstar.sql` with the project's normal migration procedure before running the new API. No migration is automatically applied at server startup. Configure `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` together in the backend environment; leaving both empty permits staff-confirmed cash while online payment is unavailable. Use Stripe sandbox/test credentials for development and separate live credentials for deployment. No Stripe secret or publishable key is needed in the frontend because the customer is redirected to hosted Checkout.

Register a Stripe **snapshot** webhook at `POST /api/v1/payments/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.expired`. The exact route reads raw JSON and verifies Stripe's timestamped signature and test/live mode. Other browser routes retain session, Origin and CSRF protections. Checkout currently allows card payments, using the full approved USD estimate and fixed server-generated return URLs. See [Stripe webhook documentation](https://docs.stripe.com/webhooks) and [Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment).

For local testing, forward events with `stripe listen --forward-to localhost:4000/api/v1/payments/stripe/webhook` and use that listener's signing secret. Complete a sandbox checkout from a real eligible development request, check that the webhook records payment and closes the ticket, then replay its event to verify no duplicate receipt or notification. Also test declined/cancelled checkout, staff cash receipt, and an open checkout followed by cash confirmation. These live-provider checks have not been run by automated tests.

Payment API (customer-owned requests or staff only):

- `GET /api/v1/payments/requests/:id/payment`: safe receipt, current amount and payment availability. Customers never receive internal cash notes or Stripe secrets.
- `POST /api/v1/payments/requests/:id/payment/checkout`: customer only; `{ expectedRequestVersion }`. Returns hosted `url`, `paid`, or `expired` (start again). Reservations and Stripe idempotency protect retries.
- `POST /api/v1/payments/requests/:id/payment/cash`: staff only; `{ operationKey, expectedRequestVersion, amountCents, receivedBy, note }`. Requires full actual cash receipt. Records confirmer, receiver and time, and atomically closes eligible work. Exact retries remain safe after closure.

Existing `ready_to_close` state now means Awaiting payment. Existing `close_request` remains guarded by full payment for the current approved estimate; the UI uses payment confirmation instead of manual closure. A checkout success URL never marks payment complete. A pending online checkout is reconciled and expired before cash is recorded. If payment won that race, the API settles it as online and records no cash. Failed reconciliation leaves cash unconfirmed. Very old reservations without a stored session ID require operator reconciliation using Stripe paymentId metadata and recovered signed events; the API blocks new collection rather than reusing an expired idempotency guarantee.

Historical closed tickets stay closed without fabricated payments. Refunds, disputes, partial payments and deposits are outside this change and require a separate workflow. Automated tests cover signed webhook validation, amount/currency matching, ownership, staff-only cash, immutable retries, duplicate delivery, closure gates and online/cash reconciliation using isolated fixtures.

Schema details are in [DATABASE_SCHEMA.md](../DATABASE_SCHEMA.md). The update adds one response table, inspection/work fields on service items, applicability/readiness on estimate parts, safe sharing fields on reports/evidence and lifecycle enum values. Run the existing generation/review/migration deployment process before using the new APIs; no new environment variables are needed. Automated tests use scripted database drivers and isolated providers; migrated PostgreSQL concurrency/constraint and live provider checks remain integration validation.

## Focused customer views

`modules/customer` supplies customer-only read models for current progress, selected estimates and selected visits. Session ownership is checked before reading child records. No new tables, columns or migration are introduced by this interface update.

| Endpoint | Response |
| --- | --- |
| `GET /customer/requests/:id/overview` | Current stage/version, per-service progress, current estimate summary/parts, assigned technicians, next visit and relevant staff-shared completion summaries |
| `GET /customer/requests/:id/sections/:section` | One requested section: `details`, `attachments`, `assignments`, `estimates`, `visits`, `completions` or `history` |
| `GET /customer/estimates/:id` | One published, customer-owned estimate with priced lines, parts and the current request/estimate versions |
| `GET /customer/appointments/:id` | One customer-owned visit, assigned technician name/avatar/phone/email, assigned services and service address |
| `POST /customer/requests/:id/actions` | Customer estimate decision, parts readiness or completion response; returns the refreshed overview |

The initial overview does not fetch original attachments, timeline history or historical estimate lines. Section reads are independent; estimates/visits use 20-row pages, and history uses a 20-event descending request-version cursor (`before`). Customer responses exclude internal findings, review notes, audit JSON, credentials and actor IDs. Only explicitly shared evidence on current accepted completion reports is exposed.

Customer mutations reuse the existing locked/versioned/idempotent work transaction and CSRF checks. Other roles and staff operations are rejected at these endpoints. The legacy service-work APIs remain available for other interfaces.

New request, review, assignment and workflow events record the authenticated actor's name in the existing `service_request_events.details.actorName` metadata. History exposes this name, the recorded role and a current ready public avatar; earlier events fall back to the linked user profile. Deleted actors without a recorded name receive a truthful role fallback. Photos are not duplicated into audit metadata, and raw audit data remains private.

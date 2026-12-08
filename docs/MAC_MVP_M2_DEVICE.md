# MAC MVP M2 — Device Delivery Foundation

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- Added a private D1 frame metadata table. Mono1 payload bytes are expected to live in a private R2 bucket; no public schedule/frame asset was added.
- Added bound-device endpoints for config, the current Shanghai-day manifest, frame download, heartbeat, and display-result acknowledgement. A device must present a valid opaque credential and an active one-to-one space binding. Manifest and frame responses are `no-store`; the frame endpoint checks the stored length and SHA-256 before returning bytes.
- Manifest now carries the binding revision and last successful source sync time. The endpoint refuses an incomplete, inconsistent, malformed, or gapped daily frame timeline.
- Added SVG-to-mono1 rendering using an explicit supplied font set. The local test rendered an 800×480 CJK schedule image with 48,000 bytes deterministically. The font was supplied from the host and was not committed.
- Extended the shared display view model with the currently visible planned activity and server-derived availability. The same renderer now shows the activity/plan status on TAB, and those changes participate in `frameRevision`; Web room detail and device frames therefore consume the same server projection rather than separate activity selection logic.
- Connected the device manifest to a server frame producer. It reads the bound space's current-day `calendar_entries` and `schedule_sources`, builds all time-boundary frames through the shared `buildSpaceSnapshot`/`displayViewModel`, rasterizes them with the existing Cloudflare-compatible Resvg adapter, and stores bytes privately in R2 plus metadata in D1. An SHA-256 projection revision includes display-affecting schedule/event/availability input; a matching complete timeline reuses its private frames without re-rendering or refetching the font.
- Added `migrations/0007_device_frame_projection_revision.sql` so course, event, booking, source freshness, and availability changes invalidate the rendered day. The F53 profile is serialized from the actual firmware-supported mono1 wire shape.
- The `esp32l_f53_online` target is the default PlatformIO firmware. It uses TLS-verified HTTPS, bound-device manifest/frame routes, validates the 800×480 mono1 contract, full-day timeline, byte count and SHA-256, refreshes only when frame/date/binding revision changes, reports heartbeat/display acknowledgement, and retries without deep sleep. Credentials and CA are local-only configuration; absent config fails closed. The fixed-frame target is an explicitly selected demo/regression fixture.
- Online target compile: 306,341 bytes / 1,310,720-byte app slot. Host core poll/retry/version tests pass. No board write was performed.

## Checks

- `npm run test:device-api` — PASS using mocked D1/R2 interfaces; this proves authorization scoping and integrity checks in the handler logic, not a live Cloudflare deployment.
- `npm run test:device-frame-producer -- '/System/Library/Fonts/Hiragino Sans GB.ttc'` — PASS: a six-frame day with course/event boundaries is contiguous, yields 48,000-byte images with SHA-256, reuses a matching cache, and invalidates on an event title change.
- `npm run test:epaper-render -- '/System/Library/Fonts/Hiragino Sans GB.ttc'` — PASS under local Node runtime; Cloudflare Workers/Workerd rendering is not verified.
- `npm run test:space-snapshot` — PASS for common schedule projection, event privacy, stale/unknown availability, and public-space read policy.
- `npm run test:tab-firmware-core` — PASS (host C++ contract test).
- `npm run build:tab-firmware-demo` — PASS, ESP32 image 292,845 bytes of 1,310,720-byte app slot; this is compile evidence only, not a flash or panel refresh.
- `npm run build:tab-firmware-online` — PASS, ESP32 online image 306,341 bytes of 1,310,720-byte app slot; compile evidence only, not a live request or panel refresh.
- `npm run validate:m0`, `npm run test:tab-schedule`, `npm run lint`, `npm run build`, `git diff --check` — PASS. Build retains existing Vite `__dirname` and large-chunk warnings.

## Blockers / not verified

- Production Pages `mac-github` now has D1 `general` and private R2 `mac-production` bound as `FRAMES`/`FIRMWARE`; migrations `0001`–`0012` are recorded remotely. Staging remains parked without a D1. No private CJK font object, approved current schedule, device credential/config, or production render is verified, so the real frame producer is not yet ready for a device.
- No current authoritative schedule has been imported into the shared calendar, so generated frames cannot yet be claimed to contain today's real course schedule. The code path fails closed when the bound space/source or frame rendering inputs are unavailable.
- The frame producer was tested locally under Node with the repository's Cloudflare-targeted Resvg WASM package, not in a deployed Pages/Workers runtime. No live R2/D1 writes were performed.
- No deployed Workers runtime test, production request, device registration/credential provisioning, or physical write was performed. Local Wrangler Pages/Workers integration is recorded below.
- The online firmware has not been provisioned with Wi-Fi/device credentials or a verified API CA. It has not been run against live Pages/D1/R2, and no authoritative schedule has populated the shared calendar, so a real daily course timeline is not yet available.
- No physical refresh, offline/recovery, date-transition or current-course boundary has been tested on the panel. The continuous-online environment is now the default PlatformIO target; fixed-frame is explicit demo-only.
- Hardware remains `NOT_TESTED` for this milestone. Firmware compilation does not prove refresh, networking, or recovery on the attached panel.

## Production binding update (2026-12-08)

A read-only query to `general` confirms 12 migration records and 165 spaces, with no `calendar_entries`, events, bookings or devices at audit time. Production `/api/auth/me` returns unauthenticated with Staging login disabled; unauthenticated Admin returns 401. No schedule import, R2 object upload, Cron deployment, authenticated write or physical device request was performed. This is binding/API smoke evidence, not device acceptance.

## 2026-12-08 — Make the online target the default build

- Set PlatformIO's default environment to `esp32l_f53_online`, matching the V1 continuous-online device path. Kept the fixed-frame binary only behind an explicit demo environment/script, so a routine build no longer silently selects a frozen schedule image.
- Validation: `npm run validate:tab-partitions`, `npm run build:tab-firmware-demo`, and an unqualified `uvx --from platformio platformio run -d firmware/tab` all passed. The default invocation selected `esp32l_f53_online` (312,193 / 1,310,720 app-slot bytes); the explicit demo is 292,845 / 1,310,720 bytes. `npm run lint`, `npm run build`, and `git diff --check` passed.
- The online target still fails closed with empty credentials and has not been flashed or run on a device. This changes build selection only; it does not provision credentials or perform a hardware write.

## 2026-12-08 — Isolated Pages/Workers runtime integration

- Ran the existing Pages Functions against an isolated local Wrangler Pages/Workers runtime with local D1 and R2 persistence, a local-only fixture device bound to M123, a synthetic `fixed + demo` schedule source, and a locally uploaded system test font. No production bindings or school data were used.
- End-to-end manifest request returned six contiguous full-day frames. Downloaded every frame through its authenticated Pages route; each response was 48,000 bytes and matched its manifest SHA-256. Authenticated heartbeat returned success.
- This exposed a route bug: `encodeURIComponent()` escaped the colon in `sha256:<digest>`, while Pages provided the route parameter as the encoded string and the handler expected a literal colon. Frame URLs now preserve the colon; producer/API regression assertions cover the route shape.
- This is local runtime integration evidence only. It does not establish production Cloudflare configuration, authoritative schedule correctness, device-side networking, panel refresh, or hardware reliability.

## 2026-12-08 — Event changes reach the TAB frame timeline

- Exercised the admin event API and bound-device manifest together in local Pages/Workers with local D1/R2 and synthetic credentials. Event create appeared in public event reads and added its exact start/end boundaries to the next device manifest; frame revisions changed. Replaying the idempotency key did not duplicate the event, overlapping creation returned 409, and cancellation removed the event and its frame boundaries.
- This exposed a timezone-format edge case in the SQL overlap triggers: imported `+08:00` rows and API-authored UTC `Z` rows were compared as strings. Added migration `0010_calendar_conflicts_compare_instants.sql`, which compares SQLite Julian instants and preserves half-open adjacency; added regression checks for mixed-offset overlaps, adjacency, authoritative-source conflict handling, and concurrent booking attempts.
- Local event/calendar/device integration and focused tests passed. No remote D1/R2, real identity provider, real schedule, hardware refresh, or production behavior is claimed.

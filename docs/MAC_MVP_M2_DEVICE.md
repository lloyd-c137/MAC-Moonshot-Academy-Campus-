# MAC MVP M2 — Device Delivery Foundation

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- Added a private D1 frame metadata table. Mono1 payload bytes are expected to live in a private R2 bucket; no public schedule/frame asset was added.
- Added bound-device endpoints for config, the current Shanghai-day manifest, frame download, heartbeat, and display-result acknowledgement. A device must present a valid opaque credential and an active one-to-one space binding. Manifest and frame responses are `no-store`; the frame endpoint checks the stored length and SHA-256 before returning bytes.
- Manifest now carries the binding revision and last successful source sync time. The endpoint refuses an incomplete, inconsistent, malformed, or gapped daily frame timeline.
- Added SVG-to-mono1 rendering using an explicit supplied font set. The local test rendered an 800×480 CJK schedule image with 48,000 bytes deterministically. The font was supplied from the host and was not committed.
- Extended the shared display view model with the currently visible planned activity and server-derived availability. The same renderer now shows the activity/plan status on TAB, and those changes participate in `frameRevision`; Web room detail and device frames therefore consume the same server projection rather than separate activity selection logic.
- Added a separate `esp32l_f53_online` firmware target. It uses TLS-verified HTTPS, bound-device manifest/frame routes, validates the 800×480 mono1 contract, full-day timeline, byte count and SHA-256, refreshes only when frame/date/binding revision changes, reports heartbeat/display acknowledgement, and retries without deep sleep. Credentials and CA are local-only configuration; absent config fails closed. The old fixed-frame target remains the default build and regression fixture.
- Online target compile: 306,341 bytes / 1,310,720-byte app slot. Host core poll/retry/version tests pass. No board write was performed.

## Checks

- `npm run test:device-api` — PASS using mocked D1/R2 interfaces; this proves authorization scoping and integrity checks in the handler logic, not a live Cloudflare deployment.
- `npm run test:epaper-render -- '/System/Library/Fonts/Hiragino Sans GB.ttc'` — PASS under local Node runtime; Cloudflare Workers/Workerd rendering is not verified.
- `npm run test:space-snapshot` — PASS for common schedule projection, event privacy, stale/unknown availability, and public-space read policy.
- `npm run test:tab-firmware-core` — PASS (host C++ contract test).
- `npm run build:tab-firmware-fixed` — PASS, ESP32 image 292,845 bytes of 1,310,720-byte app slot; this is compile evidence only, not a flash or panel refresh.
- `npm run build:tab-firmware-online` — PASS, ESP32 online image 306,341 bytes of 1,310,720-byte app slot; compile evidence only, not a live request or panel refresh.
- `npm run validate:m0`, `npm run test:tab-schedule`, `npm run lint`, `npm run build`, `git diff --check` — PASS. Build retains existing Vite `__dirname` and large-chunk warnings.

## Blockers / not verified

- No Pages D1 or private R2 binding is configured on this branch, and no frame producer currently builds complete daily frame timelines from the authoritative Space Calendar. The new endpoints therefore fail closed until storage and the producer are configured.
- No live Workers runtime test, production request, device registration/credential provisioning, or physical write was performed.
- The online firmware has not been provisioned with Wi-Fi/device credentials or a verified API CA. It has not been run against live Pages/D1/R2, and the server-side frame producer remains incomplete, so it cannot yet receive a real daily timeline.
- No physical refresh, offline/recovery, date-transition or current-course boundary has been tested on the panel. The fixed-frame demo remains the default PlatformIO environment; online is a separate build target.
- Hardware remains `NOT_TESTED` for this milestone. Firmware compilation does not prove refresh, networking, or recovery on the attached panel.

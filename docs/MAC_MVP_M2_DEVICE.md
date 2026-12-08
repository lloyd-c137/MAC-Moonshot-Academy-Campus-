# MAC MVP M2 — Device Delivery Foundation

Date: 2026-12-08  
State: `IN_PROGRESS / PARTIAL`

## Implemented

- Added a private D1 frame metadata table. Mono1 payload bytes are expected to live in a private R2 bucket; no public schedule/frame asset was added.
- Added bound-device endpoints for config, the current Shanghai-day manifest, frame download, heartbeat, and display-result acknowledgement. A device must present a valid opaque credential and an active one-to-one space binding. Manifest and frame responses are `no-store`; the frame endpoint checks the stored length and SHA-256 before returning bytes.
- Manifest now carries the binding revision and last successful source sync time. The endpoint refuses an incomplete, inconsistent, malformed, or gapped daily frame timeline.
- Added SVG-to-mono1 rendering using an explicit supplied font set. The local test rendered an 800×480 CJK schedule image with 48,000 bytes deterministically. The font was supplied from the host and was not committed.
- Kept the existing F53 fixed-frame firmware behavior. Host core logic and PlatformIO compilation pass; no board write was performed.

## Checks

- `npm run test:device-api` — PASS using mocked D1/R2 interfaces; this proves authorization scoping and integrity checks in the handler logic, not a live Cloudflare deployment.
- `npm run test:epaper-render -- '/System/Library/Fonts/Hiragino Sans GB.ttc'` — PASS under local Node runtime; Cloudflare Workers/Workerd rendering is not verified.
- `npm run test:tab-firmware-core` — PASS (host C++ contract test).
- `npm run build:tab-firmware-fixed` — PASS, ESP32 image 292,845 bytes of 1,310,720-byte app slot; this is compile evidence only, not a flash or panel refresh.
- `npm run validate:m0`, `npm run test:tab-schedule`, `npm run lint`, `npm run build`, `git diff --check` — PASS. Build retains existing Vite `__dirname` and large-chunk warnings.

## Blockers / not verified

- No Pages D1 or private R2 binding is configured on this branch, and no frame producer currently builds complete daily frame timelines from the authoritative Space Calendar. The new endpoints therefore fail closed until storage and the producer are configured.
- No live Workers runtime test, production request, device registration/credential provisioning, or physical write was performed.
- `firmware/tab/src/main.cpp` is still the previously built offline fixed-frame demo. It does not yet perform Wi-Fi polling, TLS download, cache/recovery, or frame-boundary refresh. Do not describe this firmware as online.
- Hardware remains `NOT_TESTED` for this milestone. Firmware compilation does not prove refresh, networking, or recovery on the attached panel.

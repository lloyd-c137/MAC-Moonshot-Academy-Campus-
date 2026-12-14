# Tab firmware boundary

`include/tab/device_core.hpp` contains source-neutral firmware contracts and the wake/fetch/verify/refresh decision loop. It accepts a Manifest/Frame provider, a clock, a persistent revision store, and a panel driver through interfaces; the MCU never receives lesson rules or branches on `fixed` versus `seiue`.

## Physical Tab demo firmware

`platformio.ini` defaults to the continuous-online MAC firmware. The fixed-frame ESP32-L / GDEM075F53 prototype remains available only as an explicitly selected demo environment; its embedded mono1 image is a regression fixture, not a production schedule source. It uses the verified full-refresh F53 adapter once at boot and then idles without redrawing; it does not use deep sleep.

Build from the repository root:

```sh
npm run build:tab-firmware-demo
```

Flash only the active app slot after confirming `/dev/cu.usbserial-1140` is the attached board:

```sh
uvx --from esptool esptool --chip esp32 --port /dev/cu.usbserial-1140 --baud 115200 write-flash 0x10000 firmware/tab/.pio/build/esp32l_f53_demo/firmware.bin
```

The binary ships only when the embedded image fits the existing 1.31 MB app partition; PlatformIO reports the actual size. The firmware is a fixed-frame hardware demo and does not claim cloud fetching, automatic natural-time schedule transitions, battery life, or production authentication.

The archived setup is an ESP32-L / ESP32-D0WD with a Good Display GDEM075F53 800×480 four-color SPI panel and JD79665CA. The checked driver uses BUSY 13, RST 12, DC 14, CS 27, SCK 18, MOSI 23. A prior read-only check reported `/dev/cu.usbserial-1140`, ESP32-D0WD revision 1.1, and 4 MB flash. PSRAM and battery/charge circuitry remain unverified. A current read-only preflight did not find a local device configuration file; it does not claim the panel is attached or wired.

## Continuous online firmware target

`src/main_online.cpp` and the `esp32l_f53_online` PlatformIO environment implement the MAC device contract: TLS-verified HTTPS, a bound-device manifest, complete-day mono1 frame timeline validation, frame byte-length and SHA-256 checks, refresh only when frame/date/binding revision changes, a 3-second content poll, 30-second heartbeat/display acknowledgement, and reconnect/error backoff. It uses the same F53 panel adapter and does not use deep sleep. Time is accepted only after network time synchronization. A failed poll leaves the last e-paper image untouched. The target also polls signed OTA releases, verifies release metadata and image hash before staging to the inactive slot, and requires a successful calendar cycle before marking the new version installed.

Build only (does not flash the board):

```sh
npm run build:tab-firmware-online
```

The online target compiles with safe empty configuration defaults and will refuse to connect or refresh until `include/tab/device_config.local.h` is created from `device_config.example.h`. The API origin is intentionally empty in the example and must be set only to an explicitly approved Staging or Production origin. OTA remains disabled unless that file also supplies the actual hardware model, numeric firmware version, trusted signing-key ID and Ed25519 public-key hex. That local file is Git-ignored. It requires Wi-Fi credentials, a unique device bearer credential, and a PEM CA root that validates the configured HTTPS API host; certificate verification is mandatory and there is no insecure TLS fallback. **The compiled image contains these provisioning values and must be treated as secret; do not commit or publicly distribute a provisioned binary.** The repository's default PlatformIO build is this online target; compilation alone does not provision or enable network access.

Both build environments explicitly use `partitions_mac_tab.csv`. This table matches the archived TAB partition table, with OTA app slots `app0`/`app1` at the same addresses and sizes. `npm run validate:tab-partitions` checks the source CSV against that archived table and any locally generated PlatformIO partition binaries. This preserves the existing flash layout; it does not verify the currently connected board or authorize a flash.

The online firmware has been compile-checked for the existing 1.31 MB app slot. It has not been flashed or exercised against a live API or physical panel. Compile success is not hardware or service acceptance. The fixed-frame environment must be explicitly selected and is retained as a demo/regression fixture only.

The web `mono1` image is a grayscale software contract. The four-color panel adapter must map black/white into the panel's native plane format and retain full-refresh behavior. Do not wire a battery or claim low-power behavior until the power circuit and actual current are measured. Firmware compilation and a fresh screen refresh are not claimed by the host-side core test. Device OTA is not hardware-verified; the app-level fallback code does not prove bootloader rollback or power-loss recovery.

Read-only hardware preflight and UART capture steps are documented in [`docs/MAC_TAB_HARDWARE_READINESS.md`](../../MAC_TAB_HARDWARE_READINESS.md). `npm run preflight:tab-hardware` never writes the device.

The online target uses:

- `ClockProvider`: `DemoClock` with an explicit accelerated 2026-11-10 date, or NTP/RTC-backed `RealClock`.
- `ManifestClient`: separately authenticated production endpoint.
- `FrameClient`: HTTPS certificate validation, complete download, SHA-256 verification.
- `DisplayDriverAdapter`: F53 full-refresh panel adapter is vendored under `src/panel`; partial refresh remains disabled.
- `DeviceStateStore`: persist displayed frame revision and date across deep sleep/reboot.
- Continuous-online polling; long deep sleep is intentionally not used for the MVP.

`tests/test_core.cpp` covers deterministic frame selection and wake/retry calculations without pretending to test GPIO, Wi-Fi, panel refresh, or battery life.

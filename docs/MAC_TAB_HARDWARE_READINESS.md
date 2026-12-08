# MAC TAB Hardware Readiness — No-Flash Closure

Updated: 2026-12-08 (Asia/Singapore)
Hardware writes: **NONE**. No erase, write-flash, eFuse, device config provisioning or panel refresh was run.

## Evidence currently available

| Item | Result | Evidence boundary |
|---|---|---|
| MCU | ESP32-D0WD, revision 1.1 | Prior read-only serial probe recorded in repository history on 2026-11-04. This run did not find a current `/dev/cu.usb*`, `/dev/cu.wch*` or `/dev/cu.SLAB*` port. |
| Flash | 4 MiB reported by prior probe | Current online PlatformIO compile uses the `esp32dev` 4 MiB target, but it is not a fresh connected-device read. |
| Panel | Good Display GDEM075F53, 800×480, four-color; controller JD79665CA | Firmware archive and driver source; not visually or electrically checked during this run. |
| Pin map | BUSY 13, RST 12, DC 14, CS 27, SCK 18, MOSI 23 | Existing F53 source/driver configuration; actual wiring still needs inspection. |
| PSRAM / power | Unknown | Not detected or measured; MVP power assumption is wired continuous supply, not a battery target. |
| Partition | `app0` at `0x10000`, `app1` at `0x150000`, each `0x140000` | `firmware/tab/partitions_mac_tab.csv` compared with archived layout. Current preflight passed. This does not prove a currently attached board has that table. |
| Online firmware | 312,193 bytes / 1,310,720-byte slot | Fresh `npm run preflight:tab-hardware` build passed. No provisioning, flashing or runtime test. |
| Device config | `device_config.local.h` absent | No Wi-Fi, API endpoint, device token or OTA trust key is configured locally. The example API origin was changed to empty so copying it cannot silently target Production. |

## Read-only tooling

- `npm run preflight:tab-hardware` validates the partition table and compiles the online target; by default it performs no serial access.
- With the user-provided serial port, `bash scripts/tab_hardware_preflight.sh /dev/cu.usbserial-XXXX` runs `esptool chip-id` and `flash-id`, which read device identity only. It still does not verify panel wiring.
- `uvx --with pyserial python scripts/capture_tab_serial.py /dev/cu.usbserial-XXXX` records UART output to a mode-700 `/tmp/mac-tab-serial/` directory and writes no bytes to the board.
- Current run: preflight PASS (partition and online compile); current serial read skipped because no port was enumerated. Hardware remains **HARDWARE_UNVERIFIED**.

## Backup and restore plan (not executed)

The original `app0` readback is private and must not enter Git, logs, public artifacts, issue attachments or chat. A safe backup step requires explicit device-read authorization and an owner-approved encrypted local destination. Before any future write:

1. Confirm the physical board, panel, pinout, serial port and stable wired USB/power source.
2. Read chip/flash identity; inspect the active partition table without writing.
3. With explicit authorization, capture only the necessary active application and OTA metadata into an encrypted private backup directory outside the repository. Restrict permissions, hash the files, and verify the restore image/slot size before continuing.
4. Keep a known-good bootable image and serial recovery instructions. Stop if the image does not match the archived 4 MiB / two-slot layout or recovery cannot be proved.
5. Only after separate flash authorization, write to the inactive OTA slot or use an approved USB procedure; verify boot, network, frame integrity, actual display refresh and serial logs. Never change eFuses for this pilot.

Restore artifacts, offsets and rollback method must be checked against the actual board before they are considered ready; the archival partition CSV alone is not a device backup.

## First online acceptance sequence

1. Owner connects the test board over a data-capable USB cable and identifies the serial device.
2. Run the read-only preflight. Confirm panel label and wiring visually.
3. Obtain explicit device write authorization and an approved backup destination before saving an original flash readback.
4. Select a dedicated Staging origin only after that Pages/D1/R2 environment exists. Provision Wi-Fi/device token/CA and OTA public trust key via ignored local config; keep signing private key server-side.
5. Flash only the approved online image after backup/recovery review; capture UART and photographed display proof.
6. Verify manifest/frame SHA, one changed frame, one unchanged poll (no extra refresh), heartbeat, disconnect/reconnect and reboot recovery. Then exercise signed OTA, health confirmation and rollback on the physical test unit.

## Remaining hardware actions

- Current port/device is absent; reconnect the test board for a fresh read-only probe.
- Confirm physical panel label, wiring and power before any display operation.
- Owner must separately authorize original flash backup/readback and, later, test firmware writing.
- Staging API URL, device credentials and signing key are not ready; no hardware runtime test can begin until isolated Staging exists.

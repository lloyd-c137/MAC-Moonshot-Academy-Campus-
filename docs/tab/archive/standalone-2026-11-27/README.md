# Tab · ESP32 e-paper project snapshot

This private repository records the current state of the Good Display ESP32-L + 7.5-inch e-paper device and its firmware investigation.

## Hardware

- Board: Good Display ESP32-L; USB serial bridge enumerates as `/dev/cu.usbserial-1140` (CH340).
- MCU: ESP32-D0WD revision 1.1, 4 MB flash; MAC `58:2a:bd:97:f8:a8`.
- Panel: marking identifies GDEM075F53, 800×480, four-color BWRY, JD79665CA. See [hardware notes](hardware/README.md) and [panel label photos](hardware/photos/).
- ESP32-L panel pins used by the Hello World demo: BUSY 13, RST 12, DC 14, CS 27, SCK 18, MOSI 23.

## Firmware status (2026-11-27)

The active OTA slot is `app0`. The flash readback is an ESP32 image with valid checksum and `TAB_*` runtime strings; it is not the local Hello World demo image. The boot log shows primary Wi-Fi failure, backup Wi-Fi success, time synchronization, `TAB_DATE_SELECTED`, `TAB_SKIP_ALREADY_DISPLAYED`, and then a 73,360-second deep sleep. The course display was therefore not refreshed during that boot cycle.

The source corresponding to the active `TAB_*` binary was not present in the local workspace during this snapshot. The separate `hello_world_f53` folder is a reproducible panel test/demo and is not the active course firmware.

See [the audit report](reports/2026-11-27-current-firmware-audit.md), [flash readback](firmware/current-readback/), and [demo source](firmware/hello_world_f53/).

## Contents

- `firmware/current-readback/`: raw `app0` partition, current OTA metadata, partition table, and captured serial log. NVS is omitted because it may contain Wi-Fi credentials and device tokens.
- `firmware/hello_world_f53/`: source for the static Hello World panel test. Build configuration targets the Good Display ESP32-L and F53 panel.
- `hardware/photos/`: crops of the panel model marking.
- `reports/`: current firmware audit.

The raw partition dump is 1.31 MB and includes unused `0xFF` fill after the application image. SHA-256: `1327710c142754663e04d4553d06ac8532870628ffb6a9cdc9e95c0a8e019d6f`.

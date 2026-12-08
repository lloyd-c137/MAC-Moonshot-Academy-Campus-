#!/usr/bin/env bash
set -euo pipefail

port="${1:-}"
echo "TAB preflight is read-only: it will not write flash, erase flash, provision secrets, or change eFuses."
if [[ -f firmware/tab/include/tab/device_config.local.h ]]; then config_state="present (ignored local file)"; else config_state="absent"; fi
echo "Source configuration: firmware/tab/include/tab/device_config.local.h is $config_state."
echo "USB serial candidates:"
for candidate in /dev/cu.usb* /dev/cu.wch* /dev/cu.SLAB*; do
  [[ -e "$candidate" ]] && echo "  $candidate"
done

npm run validate:tab-partitions
npm run build:tab-firmware-online

if [[ -n "$port" ]]; then
  uvx --from esptool esptool --chip esp32 --port "$port" chip-id
  uvx --from esptool esptool --chip esp32 --port "$port" flash-id
else
  echo "No port supplied; skipped serial chip/flash read. Usage: bash scripts/tab_hardware_preflight.sh /dev/cu.usbserial-XXXX"
fi
echo "Preflight complete. A chip/flash read does not verify panel wiring or authorize firmware writing."

#!/usr/bin/env python3
"""Check that the explicit PlatformIO partition CSV preserves archived TAB flash layout."""
import csv
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = ROOT / "firmware/tab/partitions_mac_tab.csv"
ARCHIVE_PATH = ROOT / "docs/tab/archive/standalone-2026-11-27/firmware/current-readback/partition-table.bin"
TYPE = {"app": 0, "data": 1}
SUBTYPE = {"ota_0": 0x10, "ota_1": 0x11, "nvs": 0x02, "ota": 0x00, "spiffs": 0x82}

def csv_layout():
    result = []
    with CSV_PATH.open(newline="", encoding="utf-8") as source:
        for row in csv.reader(line for line in source if not line.lstrip().startswith("#")):
            if not row or not row[0].strip():
                continue
            name, kind, subtype, offset, size, *_ = (part.strip() for part in row)
            result.append((TYPE[kind], SUBTYPE[subtype], int(offset, 0), int(size, 0), name))
    return result

def binary_layout(path):
    data = path.read_bytes()
    result = []
    for offset in range(0, len(data), 32):
        entry = data[offset:offset + 32]
        if len(entry) < 32 or entry[:2] == b"\xeb\xeb" or entry == b"\xff" * 32:
            break
        magic, kind, subtype, address, size = struct.unpack_from("<HBBII", entry, 0)
        if magic != 0x50AA:
            raise AssertionError(f"Unexpected partition entry at 0x{offset:x}: 0x{magic:04x}")
        name = entry[12:28].split(b"\0", 1)[0].decode("ascii")
        result.append((kind, subtype, address, size, name))
    return result

expected = binary_layout(ARCHIVE_PATH)
actual = csv_layout()
assert actual == expected, f"TAB layout drift:\nCSV: {actual}\narchived device: {expected}"
for environment in ("esp32l_f53_demo", "esp32l_f53_online"):
    built = ROOT / f"firmware/tab/.pio/build/{environment}/partitions.bin"
    if built.exists():
        generated = binary_layout(built)
        assert generated == actual, f"{environment} build ignored the approved partition table: {generated}"
apps = [row for row in actual if row[0] == TYPE["app"]]
assert len(apps) == 2 and {row[1] for row in apps} == {SUBTYPE["ota_0"], SUBTYPE["ota_1"]}
assert all(row[3] == 0x140000 for row in apps)
print("TAB partition layout PASS: matches archived board; two 1,310,720-byte OTA slots.")

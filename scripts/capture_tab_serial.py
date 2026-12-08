#!/usr/bin/env python3
"""Read-only TAB serial log capture. Writes only a private host log, never the device."""
from datetime import datetime
from pathlib import Path
import sys
import time

if len(sys.argv) != 2 or not sys.argv[1].startswith("/dev/"):
    raise SystemExit("Usage: uvx --with pyserial python scripts/capture_tab_serial.py /dev/cu.usbserial-XXXX")

try:
    import serial  # type: ignore[import-not-found]
except ImportError as exc:
    raise SystemExit("pyserial is required: run via `uvx --with pyserial python ...`.") from exc

log_dir = Path("/tmp/mac-tab-serial")
log_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
log_file = log_dir / f"tab-{datetime.now().strftime('%Y%m%d-%H%M%S')}.log"
print(f"Read-only serial capture; local output: {log_file}")
print("Press Ctrl-C to stop. No bytes are written to the device.")
with log_file.open("x", encoding="utf-8") as output:
    with serial.Serial(sys.argv[1], 115200, timeout=1, write_timeout=0, dsrdtr=False, rtscts=False) as port:
        while True:
            try:
                line = port.readline()
            except serial.SerialException as exc:
                print(f"Serial read stopped: {type(exc).__name__}", file=sys.stderr)
                break
            if line:
                text = line.decode("utf-8", errors="replace").rstrip()
                output.write(text + "\n")
                output.flush()
                print(text)
            else:
                time.sleep(0.05)

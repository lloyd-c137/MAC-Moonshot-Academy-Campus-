# Hardware record

The attached panel cable marking was read as `GDEM075F53`; the board silkscreen identifies a Good Display ESP32-L. This panel identification is based on the cable marking and should be rechecked against the actual module label when servicing.

## Panel

- GDEM075F53, 7.5-inch, 800×480, four-color black/white/red/yellow.
- Controller: JD79665CA.
- Panel specification: [Good Display product page](https://www.good-display.com/product/546.html).

The panel uses 2 bits per pixel for a native 4-color frame: 800 × 480 × 2 / 8 = 96,000 bytes. A 48,000-byte frame is 1bpp; verify the active firmware's conversion path before treating this as a fault.

## Board and panel pins

Board MCU read from USB: ESP32-D0WD rev 1.1. The ESP32-L panel connection used by the demo is:

| Signal | GPIO |
| --- | ---: |
| BUSY | 13 |
| RST | 12 |
| DC | 14 |
| CS | 27 |
| SPI SCK | 18 |
| SPI MOSI / SDI | 23 |

The board was read from serial device `/dev/cu.usbserial-1140`; its MAC is `58:2a:bd:97:f8:a8`.

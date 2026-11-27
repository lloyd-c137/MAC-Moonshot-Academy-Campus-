# Standalone Tab snapshot migration (partial)

Source: lloyd-c137/Tab at aaad8486fc760425ec3fdc337bfcfe91bb12459e. Destination: MAC, the sole future development repository. Existing firmware/tab is unchanged and remains the canonical buildable firmware project. This archive preserves the original relative paths for the copied files, not a new build target.

15 of 18 source blobs are included, byte-identical by Git blob SHA. The following three are NOT included; do not delete the standalone repository until they are independently backed up and verified:

- `firmware/current-readback/app0-full-partition.bin` — 1310720 bytes; Git blob SHA `6390332471fc60fcca8f3cdc447f38e433074e6a`
- `hardware/photos/panel-label-crop.png` — 1143820 bytes; Git blob SHA `20dbeab4556cb66173656c90f8af28ef7721e99a`
- `hardware/photos/panel-label-rotated.png` — 1924654 bytes; Git blob SHA `2f7c54777e8884268f573cf383819d63b21b9ac9`

The source is private and MAC is public. The active application dump may contain embedded Wi-Fi credentials or device tokens even though NVS was excluded. Keep it in a private backup until reviewed. The connector could not retrieve the three large files. The original README's references to these files describe the source snapshot, not the completeness of this archive.

No NVS, secrets, new firmware deployment, or change to the existing MAC build was requested or performed. Preserve the source repository until a complete private mirror or Git bundle has been verified. The source commit and original relative paths above enable verification of a later import.

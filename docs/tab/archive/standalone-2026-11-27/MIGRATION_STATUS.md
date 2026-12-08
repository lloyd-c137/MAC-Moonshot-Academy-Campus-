# Standalone TAB snapshot migration — 2026-12-08 update
Source: private lloyd-c137/Tab @ aaad8486fc760425ec3fdc337bfcfe91bb12459e. Destination: public lloyd-c137/MAC-Moonshot-Academy-Campus-, sole future development repository.
- 15 original blobs were already present byte-identical in this archive at the 2026-11-27 baseline.
- The two hardware panel-label photographs have been copied in this update, using their original paths and identical Git blob SHA:
  - hardware/photos/panel-label-crop.png (1143820 bytes), 20dbeab4556cb66173656c90f8af28ef7721e99a
  - hardware/photos/panel-label-rotated.png (1924654 bytes), 2f7c54777e8884268f573cf383819d63b21b9ac9
- 17 of 18 original blobs are now represented in the archive, including all source code and documentation. No second build target: firmware/tab remains canonical. The copied archive is historical, not the production implementation.
- One file is deliberately excluded from public MAC: firmware/current-readback/app0-full-partition.bin (1310720 bytes), Git blob SHA 6390332471fc60fcca8f3cdc447f38e433074e6a. It may contain compiled Wi-Fi credentials/device tokens, even though NVS was excluded. Preserve the private source repo until a complete private backup is verified. Do not publish the dump or import private Git history into public MAC without a separate security review. Do not delete the source repository.
- No NVS, credentials, new deployment, hardware write, or application code change performed in this migration. The original snapshot README describes the source; the sole missing file is intentionally retained privately.
- Current product/implementation authority: [MAC MVP V1](../../../MAC_MVP_V1.md) and [Codex Goal](../../../MAC_MVP_CODEX_GOAL.md). Older TAB product plans are historical where conflicting.

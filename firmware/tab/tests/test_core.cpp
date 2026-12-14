#include <cassert>
#include <iostream>
#include "tab/device_core.hpp"
#include "tab/ota_core.hpp"

struct FakeMillis : tab::MonotonicMillis { uint64_t value = 0; uint64_t millis() override { return value; } };
struct FakeClock : tab::ClockProvider { int64_t value = 150; bool valid = true; bool nowEpoch(int64_t& epoch) override { epoch = value; return valid; } };
struct FakeManifestClient : tab::ManifestClient { explicit FakeManifestClient(tab::Manifest input) : value(input) {} tab::Manifest value; bool ok = true; bool fetch(tab::Manifest& out) override { out = value; return ok; } };
struct FakeFrameClient : tab::FrameClient { tab::DownloadedFrame value; bool ok = true; bool downloadAndHash(const tab::FrameWindow&, tab::DownloadedFrame& out) override { out = value; return ok; } };
struct FakeDisplay : tab::DisplayDriverAdapter { int refreshes = 0; bool ok = true; bool refreshMono1(const uint8_t*, size_t) override { ++refreshes; return ok; } void sleepPanel() override {} };
struct FakeStore : tab::DeviceStateStore { std::string revision; std::string displayedRevision() override { return revision; } bool storeDisplayedRevision(const std::string& value, const std::string&) override { revision = value; return true; } };
int main() {
  tab::OtaReleaseMetadata release;
  release.version = "2.0.0";
  release.hardwareModel = "esp32l-f53";
  release.sha256 = std::string(64, 'a');
  release.signatureAlgorithm = "ed25519";
  release.signingKeyId = "mac-ota-2026";
  release.minimumVersion = "1.0.0";
  release.path = "/api/devices/me/firmware/2.0.0";
  release.byteLength = 300000;
  assert(tab::validOtaRelease(release, "esp32l-f53", "mac-ota-2026", 0x140000));
  release.hardwareModel = "other-board";
  assert(!tab::validOtaRelease(release, "esp32l-f53", "mac-ota-2026", 0x140000));
  release.hardwareModel = "esp32l-f53";
  release.signingKeyId = "untrusted-key";
  assert(!tab::validOtaRelease(release, "esp32l-f53", "mac-ota-2026", 0x140000));
  release.signingKeyId = "mac-ota-2026";
  release.path = "/api/devices/me/firmware/../admin";
  assert(!tab::validOtaRelease(release, "esp32l-f53", "mac-ota-2026", 0x140000));
  release.path = "/api/devices/me/firmware/2.0.0";
  release.byteLength = 0x140001;
  assert(!tab::validOtaRelease(release, "esp32l-f53", "mac-ota-2026", 0x140000));
  assert(tab::firmwareVersionAtLeast("1.4.0", "1.2.3"));
  assert(!tab::firmwareVersionAtLeast("1.2.2", "1.2.3"));
  assert(!tab::firmwareVersionAtLeast("mvp-online-v1", "1.2.3"));
  assert(tab::firmwareVersionIsNewer("1.2.3", "1.2.4"));
  assert(!tab::firmwareVersionIsNewer("1.2.3", "1.2.3"));
  assert(!tab::firmwareVersionIsNewer("1.2.3", "1.2.2"));
  release.byteLength = 300000;
  assert(tab::firmwareReleaseSigningPayload(release) ==
      "MAC-FIRMWARE-RELEASE-V1\nversion=2.0.0\nhardware_model=esp32l-f53\nsha256=" +
      std::string(64, 'a') + "\nbyte_length=300000\nminimum_version=1.0.0\nsigning_key_id=mac-ota-2026\n");

  tab::Manifest manifest{"M123", "2026-11-10", 1, "schedule-v1", 48000, 900, {
    {100, 200, "frame-a", "/a.bin", 48000, "a"},
    {200, 300, "frame-b", "/b.bin", 48000, "b"},
  }};
  assert(tab::selectFrame(manifest, 100)->revision == "frame-a");
  assert(tab::selectFrame(manifest, 200)->revision == "frame-b");
  assert(tab::selectFrame(manifest, 300) == nullptr);
  assert(tab::retryDelaySeconds(0) == 5);
  assert(tab::retryDelaySeconds(4) == 15);
  assert(tab::retryDelaySeconds(10) == 15);

  FakeMillis monotonic;
  tab::DemoClock demo(monotonic, 1000, 60);
  int64_t demoEpoch = 0;
  assert(demo.nowEpoch(demoEpoch) && demoEpoch == 1000);
  monotonic.value = 2000;
  assert(demo.nowEpoch(demoEpoch) && demoEpoch == 1120);

  FakeClock clock;
  FakeManifestClient manifestClient{manifest};
  FakeFrameClient frameClient;
  frameClient.value = {std::vector<uint8_t>(48000, 0), "a"};
  FakeDisplay display;
  FakeStore store;
  tab::Runtime runtime{clock, manifestClient, frameClient, display, store};
  assert(tab::runCycle(runtime) == tab::CycleResult::Refreshed);
  assert(display.refreshes == 1 && store.revision == "frame-a@2026-11-10@1");
  assert(tab::runCycle(runtime) == tab::CycleResult::Unchanged);
  assert(display.refreshes == 1);
  assert(tab::nextPollDelaySeconds(tab::CycleResult::Unchanged, 0) == 3);
  assert(tab::nextPollDelaySeconds(tab::CycleResult::NoEffectiveFrame, 1) == 10);
  assert(tab::nextPollDelaySeconds(tab::CycleResult::ManifestUnavailable, 0) == 5);
  assert(tab::nextPollDelaySeconds(tab::CycleResult::DownloadFailed, 4) == 15);
  assert(tab::nextPollDelaySeconds(tab::CycleResult::Unchanged, 0, 30) == 3);
  manifestClient.value.date = "2026-11-11";
  assert(tab::runCycle(runtime) == tab::CycleResult::Refreshed);
  assert(display.refreshes == 2 && store.revision == "frame-a@2026-11-11@1");
  manifestClient.value.bindingRevision = 2;
  assert(tab::runCycle(runtime) == tab::CycleResult::Refreshed);
  assert(display.refreshes == 3 && store.revision == "frame-a@2026-11-11@2");
  manifestClient.value.frames[0].revision = "frame-new";
  frameClient.value.sha256 = "wrong";
  assert(tab::runCycle(runtime) == tab::CycleResult::InvalidFrame);
  assert(display.refreshes == 3);
  clock.valid = false;
  assert(tab::runCycle(runtime) == tab::CycleResult::ClockUnavailable);
  std::cout << "Tab device core checks passed.\n";
}

#pragma once

#include <algorithm>
#include <cstdint>
#include <string>
#include <vector>

namespace tab {

struct FrameWindow {
  int64_t fromEpoch;
  int64_t untilEpoch;
  std::string revision;
  std::string path;
  size_t byteLength;
  std::string sha256;
};

struct Manifest {
  std::string roomId;
  std::string date;
  uint32_t bindingRevision;
  std::string scheduleRevision;
  size_t expectedFrameBytes;
  int32_t nextSyncAfterSeconds;
  std::vector<FrameWindow> frames;
};

struct DownloadedFrame {
  std::vector<uint8_t> bytes;
  std::string sha256;
};

enum class CycleResult { Refreshed, Unchanged, ClockUnavailable, ManifestUnavailable, NoEffectiveFrame, DownloadFailed, InvalidFrame, DisplayFailed };

class ClockProvider {
 public:
  virtual ~ClockProvider() = default;
  virtual bool nowEpoch(int64_t& epoch) = 0;
};

class MonotonicMillis {
 public:
  virtual ~MonotonicMillis() = default;
  virtual uint64_t millis() = 0;
};

class DemoClock : public ClockProvider {
 public:
  DemoClock(MonotonicMillis& monotonic, int64_t startEpoch, uint32_t acceleratedSecondsPerRealSecond)
      : monotonic_(monotonic), startEpoch_(startEpoch), startMillis_(monotonic.millis()), speed_(acceleratedSecondsPerRealSecond) {}
  bool nowEpoch(int64_t& epoch) override {
    if (speed_ == 0) return false;
    epoch = startEpoch_ + static_cast<int64_t>(((monotonic_.millis() - startMillis_) / 1000) * speed_);
    return true;
  }
 private:
  MonotonicMillis& monotonic_;
  int64_t startEpoch_;
  uint64_t startMillis_;
  uint32_t speed_;
};

class TrustedEpochSource {
 public:
  virtual ~TrustedEpochSource() = default;
  virtual bool readEpoch(int64_t& epoch) = 0;
};

class RealClock : public ClockProvider {
 public:
  explicit RealClock(TrustedEpochSource& source) : source_(source) {}
  bool nowEpoch(int64_t& epoch) override { return source_.readEpoch(epoch); }
 private:
  TrustedEpochSource& source_;
};

class ManifestClient {
 public:
  virtual ~ManifestClient() = default;
  virtual bool fetch(Manifest& manifest) = 0;
};

class FrameClient {
 public:
  virtual ~FrameClient() = default;
  // Implementations must validate TLS and compute SHA-256 over the downloaded bytes.
  virtual bool downloadAndHash(const FrameWindow& frame, DownloadedFrame& output) = 0;
};

class DisplayDriverAdapter {
 public:
  virtual ~DisplayDriverAdapter() = default;
  virtual bool refreshMono1(const uint8_t* bytes, size_t length) = 0;
  virtual void sleepPanel() = 0;
};

class DeviceStateStore {
 public:
  virtual ~DeviceStateStore() = default;
  virtual std::string displayedRevision() = 0;
  virtual bool storeDisplayedRevision(const std::string& revision, const std::string& date) = 0;
};

struct Runtime {
  ClockProvider& clock;
  ManifestClient& manifestClient;
  FrameClient& frameClient;
  DisplayDriverAdapter& display;
  DeviceStateStore& state;
};

inline const FrameWindow* selectFrame(const Manifest& manifest, int64_t nowEpoch) {
  for (const auto& frame : manifest.frames) if (frame.fromEpoch <= nowEpoch && nowEpoch < frame.untilEpoch) return &frame;
  return nullptr;
}

inline CycleResult runCycle(Runtime& runtime) {
  int64_t now = 0;
  if (!runtime.clock.nowEpoch(now)) return CycleResult::ClockUnavailable;
  Manifest manifest;
  if (!runtime.manifestClient.fetch(manifest)) return CycleResult::ManifestUnavailable;
  const FrameWindow* selected = selectFrame(manifest, now);
  if (!selected) return CycleResult::NoEffectiveFrame;
  CycleResult result = CycleResult::Unchanged;
  const std::string stateKey = selected->revision + "@" + manifest.date + "@" + std::to_string(manifest.bindingRevision);
  if (runtime.state.displayedRevision() != stateKey) {
    DownloadedFrame downloaded;
    if (!runtime.frameClient.downloadAndHash(*selected, downloaded)) return CycleResult::DownloadFailed;
    if (downloaded.bytes.size() != selected->byteLength || downloaded.bytes.size() != manifest.expectedFrameBytes || downloaded.sha256 != selected->sha256) return CycleResult::InvalidFrame;
    if (!runtime.display.refreshMono1(downloaded.bytes.data(), downloaded.bytes.size())) return CycleResult::DisplayFailed;
    runtime.display.sleepPanel();
    if (!runtime.state.storeDisplayedRevision(stateKey, manifest.date)) return CycleResult::DisplayFailed;
    result = CycleResult::Refreshed;
  }
  return result;
}

inline uint32_t retryDelaySeconds(uint32_t attempt, uint32_t capSeconds = 15) {
  const uint32_t shift = std::min<uint32_t>(attempt, 10);
  return std::min<uint32_t>(capSeconds, 5U << shift);
}

inline uint32_t nextPollDelaySeconds(CycleResult result, uint32_t errorAttempt,
                                     uint32_t serverHintSeconds = 3) {
  if (result == CycleResult::Refreshed || result == CycleResult::Unchanged) {
    return std::max<uint32_t>(1, std::min<uint32_t>(3, serverHintSeconds));
  }
  return retryDelaySeconds(errorAttempt);
}

}  // namespace tab

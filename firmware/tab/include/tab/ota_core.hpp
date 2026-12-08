#pragma once

#include <cstddef>
#include <string>

namespace tab {

struct OtaReleaseMetadata {
  std::string version;
  std::string hardwareModel;
  std::string sha256;
  std::string signatureAlgorithm;
  std::string signingKeyId;
  std::string minimumVersion;
  std::string path;
  size_t byteLength = 0;
};

inline bool isLowerHex(const std::string& value, size_t length) {
  if (value.size() != length) return false;
  for (char ch : value) if (!((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f'))) return false;
  return true;
}

inline bool parseNumericVersion(const std::string& value, uint32_t parts[3]) {
  if (value.empty() || value.size() > 32) return false;
  size_t part = 0;
  uint64_t number = 0;
  bool digit = false;
  for (char ch : value) {
    if (ch >= '0' && ch <= '9') {
      digit = true;
      number = number * 10 + static_cast<uint32_t>(ch - '0');
      if (number > 0xFFFFFFFFULL) return false;
    } else if (ch == '.' && digit && part < 2) {
      parts[part++] = static_cast<uint32_t>(number);
      number = 0;
      digit = false;
    } else return false;
  }
  if (!digit || part != 2) return false;
  parts[2] = static_cast<uint32_t>(number);
  return true;
}

inline bool firmwareVersionAtLeast(const std::string& current, const std::string& minimum) {
  uint32_t currentParts[3] = {}, minimumParts[3] = {};
  if (!parseNumericVersion(current, currentParts) || !parseNumericVersion(minimum, minimumParts)) return false;
  for (size_t i = 0; i < 3; ++i) {
    if (currentParts[i] > minimumParts[i]) return true;
    if (currentParts[i] < minimumParts[i]) return false;
  }
  return true;
}

inline bool firmwareVersionIsNewer(const std::string& current, const std::string& candidate) {
  uint32_t currentParts[3] = {}, candidateParts[3] = {};
  if (!parseNumericVersion(current, currentParts) || !parseNumericVersion(candidate, candidateParts)) return false;
  for (size_t i = 0; i < 3; ++i) {
    if (candidateParts[i] > currentParts[i]) return true;
    if (candidateParts[i] < currentParts[i]) return false;
  }
  return false;
}

inline std::string firmwareReleaseSigningPayload(const OtaReleaseMetadata& release) {
  return "MAC-FIRMWARE-RELEASE-V1\nversion=" + release.version +
         "\nhardware_model=" + release.hardwareModel +
         "\nsha256=" + release.sha256 +
         "\nbyte_length=" + std::to_string(release.byteLength) +
         "\nminimum_version=" + release.minimumVersion +
         "\nsigning_key_id=" + release.signingKeyId + "\n";
}

inline bool validOtaRelease(const OtaReleaseMetadata& release,
                            const std::string& expectedHardware,
                            const std::string& trustedKeyId,
                            size_t maximumBytes) {
  const std::string prefix = "/api/devices/me/firmware/";
  return !release.version.empty() && release.version.size() <= 64 &&
         !expectedHardware.empty() && release.hardwareModel == expectedHardware &&
         release.signatureAlgorithm == "ed25519" && !trustedKeyId.empty() &&
         release.signingKeyId == trustedKeyId && isLowerHex(release.sha256, 64) &&
         release.byteLength > 0 && release.byteLength <= maximumBytes &&
         release.path.compare(0, prefix.size(), prefix) == 0 &&
         release.path.size() > prefix.size() && release.path.find("..") == std::string::npos &&
         release.path.find('?') == std::string::npos && release.path.find('#') == std::string::npos;
}

}  // namespace tab

#include <Arduino.h>
#include <ArduinoJson.h>
#include <Ed25519.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <SPI.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_ota_ops.h>
#include <esp_partition.h>
#include <mbedtls/base64.h>
#include <mbedtls/sha256.h>
#include <time.h>
#include <GxEPD2_4C.h>

#include "GxEPD2_750c_GDEM075F53.h"
#if __has_include("tab/device_config.local.h")
#include "tab/device_config.local.h"
#endif
#include "tab/device_config.example.h"
#include "tab/device_core.hpp"
#include "tab/ota_core.hpp"

namespace {
constexpr int PIN_CS = 27, PIN_DC = 14, PIN_RST = 12, PIN_BUSY = 13;
constexpr int PIN_SCK = 18, PIN_MOSI = 23;
constexpr uint16_t WIDTH = 800, HEIGHT = 480;
constexpr size_t STRIDE = WIDTH / 8, FRAME_BYTES = STRIDE * HEIGHT;
constexpr uint32_t HEARTBEAT_MS = 30000;
constexpr uint32_t WIFI_RETRY_MS = 5000;
constexpr uint32_t OTA_CHECK_INTERVAL_MS = 6UL * 60UL * 60UL * 1000UL;
constexpr uint32_t OTA_HEALTH_TIMEOUT_MS = 5UL * 60UL * 1000UL;
const char* FRAME_RESPONSE_HEADERS[] = {"x-frame-sha256"};
const char* FIRMWARE_RESPONSE_HEADERS[] = {"x-firmware-sha256", "x-firmware-version", "x-firmware-signature-algorithm", "x-firmware-signing-key-id"};

GxEPD2_4C<GxEPD2_750c_GDEM075F53, 30> panel(
    GxEPD2_750c_GDEM075F53(PIN_CS, PIN_DC, PIN_RST, PIN_BUSY));
Preferences preferences;

bool configured() {
  return strlen(TAB_WIFI_SSID) > 0 && strlen(TAB_WIFI_PASSWORD) > 0 &&
         strlen(TAB_DEVICE_TOKEN) >= 32 && strlen(TAB_TLS_ROOT_CA) > 0 &&
         strncmp(TAB_DEVICE_API_BASE, "https://", 8) == 0;
}

bool parseLocalEpoch(const char* value, int64_t& epoch) {
  if (!value || strlen(value) < 25) return false;
  int year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0;
  char zone[7] = {};
  if (sscanf(value, "%4d-%2d-%2dT%2d:%2d:%2d%6s", &year, &month, &day,
             &hour, &minute, &second, zone) != 7 || strcmp(zone, "+08:00") != 0) return false;
  tm localTime = {};
  localTime.tm_year = year - 1900;
  localTime.tm_mon = month - 1;
  localTime.tm_mday = day;
  localTime.tm_hour = hour;
  localTime.tm_min = minute;
  localTime.tm_sec = second;
  const time_t parsed = mktime(&localTime);
  if (parsed < 1700000000) return false;
  epoch = static_cast<int64_t>(parsed);
  return true;
}

String urlFor(const String& path) {
  String base = TAB_DEVICE_API_BASE;
  while (base.endsWith("/")) base.remove(base.length() - 1);
  return base + path;
}

bool beginAuthorized(HTTPClient& http, WiFiClientSecure& client, const String& path,
                     const char* accept = "application/json") {
  if (!configured()) return false;
  client.setCACert(TAB_TLS_ROOT_CA);
  client.setTimeout(12000);
  if (!http.begin(client, urlFor(path))) return false;
  http.setConnectTimeout(10000);
  http.setTimeout(12000);
  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  http.addHeader("Authorization", String("Bearer ") + TAB_DEVICE_TOKEN);
  http.addHeader("Accept", accept);
  return true;
}

String sha256Hex(const uint8_t* bytes, size_t length) {
  uint8_t digest[32];
  if (mbedtls_sha256_ret(bytes, length, digest, 0) != 0) return String();
  static const char hex[] = "0123456789abcdef";
  String result;
  result.reserve(64);
  for (uint8_t byte : digest) {
    result += hex[byte >> 4];
    result += hex[byte & 0x0f];
  }
  return result;
}

struct HttpManifestClient : tab::ManifestClient {
  bool fetch(tab::Manifest& manifest) override {
    WiFiClientSecure client;
    HTTPClient http;
    if (!beginAuthorized(http, client, "/api/devices/me/manifest")) return false;
    const int status = http.GET();
    if (status != HTTP_CODE_OK) { http.end(); return false; }
    JsonDocument doc;
    const DeserializationError error = deserializeJson(doc, http.getStream());
    http.end();
    if (error) return false;
    JsonObjectConst root = doc.as<JsonObjectConst>();
    if (root["schema_version"].as<int>() != 1 ||
        strcmp(root["timezone"] | "", "Asia/Shanghai") != 0) return false;
    JsonObjectConst profile = root["display_profile"].as<JsonObjectConst>();
    if (profile["width"] != WIDTH || profile["height"] != HEIGHT ||
        profile["format"] != "mono1" || profile["bit_order"] != "msb_first" ||
        profile["one_bit"] != "black" || profile["stride_bytes"] != STRIDE) return false;
    manifest.roomId = root["room_id"].as<String>().c_str();
    manifest.date = root["date"].as<String>().c_str();
    manifest.bindingRevision = root["binding_revision"] | 0;
    manifest.scheduleRevision = root["schedule_revision"].as<String>().c_str();
    if (manifest.roomId.empty() || manifest.date.length() != 10 || manifest.bindingRevision == 0) return false;
    manifest.expectedFrameBytes = FRAME_BYTES;
    manifest.nextSyncAfterSeconds = root["next_sync_after_seconds"] | 3;
    manifest.frames.clear();
    JsonArrayConst frames = root["frames"].as<JsonArrayConst>();
    if (frames.isNull() || frames.size() == 0 || frames.size() > 48) return false;
    for (JsonObjectConst item : frames) {
      tab::FrameWindow frame{};
      const char* from = item["effective_from"] | "";
      const char* until = item["effective_until"] | "";
      if (!parseLocalEpoch(from, frame.fromEpoch) || !parseLocalEpoch(until, frame.untilEpoch)) return false;
      frame.revision = item["frame_revision"].as<String>().c_str();
      frame.path = item["path"].as<String>().c_str();
      frame.byteLength = item["byte_length"] | 0;
      frame.sha256 = item["sha256"].as<String>().c_str();
      if (frame.path.rfind("/api/devices/me/frames/", 0) != 0 ||
          frame.byteLength != FRAME_BYTES || frame.sha256.length() != 64 ||
          frame.revision.rfind("sha256:", 0) != 0 || frame.untilEpoch <= frame.fromEpoch) return false;
      if (!manifest.frames.empty() && manifest.frames.back().untilEpoch != frame.fromEpoch) return false;
      manifest.frames.push_back(frame);
    }
    int64_t expectedStart = 0;
    String startText = String(manifest.date.c_str()) + "T00:00:00+08:00";
    if (!parseLocalEpoch(startText.c_str(), expectedStart) || manifest.frames.front().fromEpoch != expectedStart ||
        manifest.frames.back().untilEpoch != expectedStart + 86400) return false;
    return true;
  }
};

struct HttpFrameClient : tab::FrameClient {
  bool downloadAndHash(const tab::FrameWindow& frame, tab::DownloadedFrame& output) override {
    WiFiClientSecure client;
    HTTPClient http;
    if (!beginAuthorized(http, client, String(frame.path.c_str()))) return false;
    http.addHeader("Accept", "application/vnd.mac.mono1");
    http.collectHeaders(FRAME_RESPONSE_HEADERS, 1);
    const int status = http.GET();
    if (status != HTTP_CODE_OK || http.getSize() != static_cast<int>(frame.byteLength)) {
      http.end();
      return false;
    }
    WiFiClient* stream = http.getStreamPtr();
    output.bytes.resize(frame.byteLength);
    size_t received = 0;
    const uint32_t started = millis();
    while (received < frame.byteLength && millis() - started < 20000) {
      const int available = stream->available();
      if (available > 0) {
        const size_t count = std::min<size_t>(available, frame.byteLength - received);
        const int read = stream->readBytes(output.bytes.data() + received, count);
        if (read <= 0) break;
        received += static_cast<size_t>(read);
      } else {
        delay(2);
      }
    }
    const String headerHash = http.header("x-frame-sha256");
    http.end();
    if (received != frame.byteLength) { output.bytes.clear(); return false; }
    output.sha256 = sha256Hex(output.bytes.data(), output.bytes.size()).c_str();
    return output.sha256 == frame.sha256 &&
           (headerHash.isEmpty() || std::string(headerHash.c_str()) == frame.sha256);
  }
};

struct TrustedClock : tab::TrustedEpochSource {
  bool readEpoch(int64_t& epoch) override {
    const time_t now = time(nullptr);
    if (now < 1700000000) return false;
    epoch = static_cast<int64_t>(now);
    return true;
  }
};

struct StoredState : tab::DeviceStateStore {
  std::string displayedRevision() override { return preferences.getString("displayed", "").c_str(); }
  bool storeDisplayedRevision(const std::string& revision, const std::string&) override {
    return preferences.putString("displayed", revision.c_str()) == revision.size();
  }
};

struct PanelAdapter : tab::DisplayDriverAdapter {
  bool refreshMono1(const uint8_t* bytes, size_t length) override {
    if (!bytes || length != FRAME_BYTES) return false;
    panel.setRotation(0);
    panel.setFullWindow();
    const uint16_t pageHeight = panel.pageHeight();
    uint16_t page = 0;
    panel.firstPage();
    do {
      panel.fillScreen(GxEPD_WHITE);
      const uint16_t y0 = page * pageHeight;
      const uint16_t y1 = min<uint16_t>(HEIGHT, y0 + pageHeight);
      for (uint16_t y = y0; y < y1; ++y) {
        const size_t row = static_cast<size_t>(y) * STRIDE;
        for (uint16_t x = 0; x < WIDTH; ++x) {
          if (bytes[row + (x >> 3)] & (0x80 >> (x & 7))) panel.drawPixel(x, y, GxEPD_BLACK);
        }
      }
      ++page;
    } while (panel.nextPage());
    return true;
  }
  void sleepPanel() override { panel.hibernate(); }
};

HttpManifestClient manifestClient;
HttpFrameClient frameClient;
TrustedClock trustedClock;
tab::RealClock clockProvider(trustedClock);
StoredState stateStore;
PanelAdapter displayAdapter;
tab::Runtime runtime{clockProvider, manifestClient, frameClient, displayAdapter, stateStore};
uint32_t nextPollAt = 0;
uint32_t lastWifiAttempt = 0;
uint32_t lastHeartbeat = 0;
uint32_t errorAttempt = 0;
uint32_t lastOtaCheckAt = 0;
bool otaCheckAttempted = false;
uint32_t lastOtaReportAt = 0;
uint32_t otaHealthStartedAt = 0;

bool decodeHex(const char* text, uint8_t* output, size_t outputLength) {
  if (!text || strlen(text) != outputLength * 2) return false;
  for (size_t i = 0; i < outputLength; ++i) {
    const char high = text[i * 2], low = text[i * 2 + 1];
    auto value = [](char ch) -> int {
      if (ch >= '0' && ch <= '9') return ch - '0';
      if (ch >= 'a' && ch <= 'f') return ch - 'a' + 10;
      if (ch >= 'A' && ch <= 'F') return ch - 'A' + 10;
      return -1;
    };
    const int a = value(high), b = value(low);
    if (a < 0 || b < 0) return false;
    output[i] = static_cast<uint8_t>((a << 4) | b);
  }
  return true;
}

void clearPendingOta() {
  preferences.remove("ota_pending");
  preferences.remove("ota_target");
  preferences.remove("ota_previous");
  preferences.remove("ota_attempts");
}

void queueOtaResult(const String& version, const char* result, const char* errorCode = "") {
  if (version.isEmpty()) return;
  preferences.putString("ota_report_v", version);
  preferences.putString("ota_report_r", result);
  preferences.putString("ota_report_e", errorCode);
}

void rejectOtaRelease(const String& version, const char* errorCode) {
  if (version.isEmpty()) return;
  preferences.putString("ota_blocked_v", version);
  queueOtaResult(version, "failed", errorCode);
}

void otaBootGuard() {
  const String pending = preferences.getString("ota_pending", "");
  if (pending.isEmpty()) return;
  const esp_partition_t* running = esp_ota_get_running_partition();
  const uint32_t targetAddress = preferences.getUInt("ota_target", 0);
  const uint32_t previousAddress = preferences.getUInt("ota_previous", 0);
  if (!running || targetAddress == 0) {
    queueOtaResult(pending, "failed", "OTA_BOOT_STATE_INVALID");
    clearPendingOta();
    return;
  }
  if (running->address != targetAddress) {
    preferences.putString("ota_blocked_v", pending);
    queueOtaResult(pending, "rolled_back", "OTA_BOOT_REVERTED");
    clearPendingOta();
    Serial.printf("TAB_OTA rollback_detected version=%s\n", pending.c_str());
    return;
  }
  if (preferences.getUChar("ota_attempts", 0) > 0) {
    const esp_partition_t* slot0 = esp_partition_find_first(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_0, nullptr);
    const esp_partition_t* slot1 = esp_partition_find_first(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_1, nullptr);
    const esp_partition_t* previous = slot0 && slot0->address == previousAddress ? slot0
      : slot1 && slot1->address == previousAddress ? slot1 : nullptr;
    if (previous && previous->address != running->address &&
        (previous->subtype == ESP_PARTITION_SUBTYPE_APP_OTA_0 || previous->subtype == ESP_PARTITION_SUBTYPE_APP_OTA_1) &&
        esp_ota_set_boot_partition(previous) == ESP_OK) {
      preferences.putString("ota_blocked_v", pending);
      queueOtaResult(pending, "rolled_back", "OTA_HEALTH_TIMEOUT");
      clearPendingOta();
      Serial.printf("TAB_OTA rollback_to=0x%lx version=%s\n", static_cast<unsigned long>(previous->address), pending.c_str());
      ESP.restart();
      return;
    }
    preferences.putString("ota_blocked_v", pending);
    queueOtaResult(pending, "failed", "OTA_ROLLBACK_UNAVAILABLE");
    clearPendingOta();
    Serial.printf("TAB_OTA rollback_unavailable version=%s\n", pending.c_str());
    return;
  }
  preferences.putUChar("ota_attempts", 1);
  Serial.printf("TAB_OTA health_check_pending version=%s\n", pending.c_str());
}

void confirmOtaHealth(tab::CycleResult result) {
  const String pending = preferences.getString("ota_pending", "");
  if (pending.isEmpty() || (result != tab::CycleResult::Refreshed && result != tab::CycleResult::Unchanged)) return;
  const esp_partition_t* running = esp_ota_get_running_partition();
  if (!running || running->address != preferences.getUInt("ota_target", 0)) return;
  queueOtaResult(pending, "installed");
  preferences.remove("ota_blocked_v");
  clearPendingOta();
  Serial.printf("TAB_OTA health_confirmed version=%s\n", pending.c_str());
}

bool postQueuedOtaResult() {
  const String version = preferences.getString("ota_report_v", "");
  if (version.isEmpty()) return true;
  const String result = preferences.getString("ota_report_r", "");
  const String error = preferences.getString("ota_report_e", "");
  WiFiClientSecure client;
  HTTPClient http;
  if (!beginAuthorized(http, client, "/api/devices/me/update-result")) return false;
  http.addHeader("Content-Type", "application/json");
  JsonDocument doc;
  doc["version"] = version;
  doc["result"] = result;
  if (!error.isEmpty()) doc["error_code"] = error;
  String body;
  serializeJson(doc, body);
  const int status = http.POST(body);
  http.end();
  if (status < 200 || status >= 300) return false;
  preferences.remove("ota_report_v");
  preferences.remove("ota_report_r");
  preferences.remove("ota_report_e");
  Serial.printf("TAB_OTA report=%s version=%s\n", result.c_str(), version.c_str());
  return true;
}

bool installFirmwareUpdate() {
  if (strlen(TAB_FIRMWARE_HARDWARE_MODEL) == 0 || strlen(TAB_OTA_SIGNING_KEY_ID) == 0 || strlen(TAB_OTA_PUBLIC_KEY_HEX) != 64) return false;
  WiFiClientSecure manifestClientSecure;
  HTTPClient manifestHttp;
  if (!beginAuthorized(manifestHttp, manifestClientSecure, "/api/devices/me/firmware")) return false;
  const int manifestStatus = manifestHttp.GET();
  if (manifestStatus != HTTP_CODE_OK) { manifestHttp.end(); return false; }
  JsonDocument manifest;
  const DeserializationError manifestError = deserializeJson(manifest, manifestHttp.getStream());
  manifestHttp.end();
  if (manifestError || !manifest["update_available"].as<bool>()) return false;

  tab::OtaReleaseMetadata release;
  release.version = manifest["version"] | "";
  release.hardwareModel = manifest["hardware_model"] | "";
  release.sha256 = manifest["sha256"] | "";
  release.signatureAlgorithm = manifest["signature_algorithm"] | "";
  release.signingKeyId = manifest["signing_key_id"] | "";
  release.path = manifest["path"] | "";
  release.byteLength = manifest["byte_length"] | 0;
  release.minimumVersion = manifest["minimum_version"] | "";
  const String blockedVersion = preferences.getString("ota_blocked_v", "");
  if (release.version == TAB_FIRMWARE_VERSION || release.version == blockedVersion.c_str() ||
      !tab::firmwareVersionIsNewer(TAB_FIRMWARE_VERSION, release.version)) return false;
  const char* minimumVersion = manifest["minimum_version"] | "";
  if (minimumVersion[0] != '\0' && !tab::firmwareVersionAtLeast(TAB_FIRMWARE_VERSION, minimumVersion)) {
    rejectOtaRelease(String(release.version.c_str()), "OTA_MINIMUM_VERSION_NOT_MET");
    return false;
  }
  const esp_partition_t* target = esp_ota_get_next_update_partition(nullptr);
  if (!target || !tab::validOtaRelease(release, TAB_FIRMWARE_HARDWARE_MODEL, TAB_OTA_SIGNING_KEY_ID, target->size)) {
    rejectOtaRelease(String(release.version.c_str()), "OTA_RELEASE_METADATA_INVALID");
    return false;
  }
  const String signatureText = manifest["signature"] | "";
  uint8_t signature[64] = {};
  size_t signatureLength = 0;
  if (mbedtls_base64_decode(signature, sizeof(signature), &signatureLength,
                            reinterpret_cast<const unsigned char*>(signatureText.c_str()), signatureText.length()) != 0 || signatureLength != sizeof(signature)) {
    rejectOtaRelease(String(release.version.c_str()), "OTA_SIGNATURE_ENCODING_INVALID");
    return false;
  }
  uint8_t publicKey[32] = {};
  if (!decodeHex(TAB_OTA_PUBLIC_KEY_HEX, publicKey, sizeof(publicKey))) {
    rejectOtaRelease(String(release.version.c_str()), "OTA_TRUST_KEY_INVALID");
    return false;
  }

  WiFiClientSecure firmwareClient;
  HTTPClient firmwareHttp;
  if (!beginAuthorized(firmwareHttp, firmwareClient, String(release.path.c_str()), "application/octet-stream")) return false;
  firmwareHttp.collectHeaders(FIRMWARE_RESPONSE_HEADERS, 4);
  const int firmwareStatus = firmwareHttp.GET();
  if (firmwareStatus != HTTP_CODE_OK || firmwareHttp.getSize() != static_cast<int>(release.byteLength)) {
    firmwareHttp.end();
    queueOtaResult(String(release.version.c_str()), "failed", "OTA_DOWNLOAD_LENGTH_INVALID");
    return false;
  }
  const String responseHash = firmwareHttp.header("x-firmware-sha256");
  const String responseVersion = firmwareHttp.header("x-firmware-version");
  const String responseAlgorithm = firmwareHttp.header("x-firmware-signature-algorithm");
  const String responseKeyId = firmwareHttp.header("x-firmware-signing-key-id");
  if (responseHash != release.sha256.c_str() || responseVersion != release.version.c_str() ||
      responseAlgorithm != "ed25519" || responseKeyId != release.signingKeyId.c_str()) {
    firmwareHttp.end();
    rejectOtaRelease(String(release.version.c_str()), "OTA_RESPONSE_METADATA_MISMATCH");
    return false;
  }

  esp_ota_handle_t handle = 0;
  if (esp_ota_begin(target, release.byteLength, &handle) != ESP_OK) {
    firmwareHttp.end();
    queueOtaResult(String(release.version.c_str()), "failed", "OTA_SLOT_BEGIN_FAILED");
    return false;
  }
  WiFiClient* stream = firmwareHttp.getStreamPtr();
  uint8_t chunk[1024];
  size_t received = 0;
  const uint32_t started = millis();
  while (received < release.byteLength && millis() - started < 120000) {
    const int available = stream->available();
    if (available <= 0) { delay(2); continue; }
    const size_t wanted = std::min<size_t>(sizeof(chunk), std::min<size_t>(available, release.byteLength - received));
    const int count = stream->readBytes(chunk, wanted);
    if (count <= 0 || esp_ota_write(handle, chunk, static_cast<size_t>(count)) != ESP_OK) break;
    received += static_cast<size_t>(count);
  }
  firmwareHttp.end();
  if (received != release.byteLength) {
    esp_ota_abort(handle);
    queueOtaResult(String(release.version.c_str()), "failed", "OTA_DOWNLOAD_INCOMPLETE");
    return false;
  }
  if (esp_ota_end(handle) != ESP_OK) {
    queueOtaResult(String(release.version.c_str()), "failed", "OTA_IMAGE_INVALID");
    return false;
  }

  const void* mapped = nullptr;
  spi_flash_mmap_handle_t mapHandle = 0;
  if (esp_partition_mmap(target, 0, release.byteLength, SPI_FLASH_MMAP_DATA, &mapped, &mapHandle) != ESP_OK || !mapped) {
    queueOtaResult(String(release.version.c_str()), "failed", "OTA_VERIFY_MAP_FAILED");
    return false;
  }
  const String actualHash = sha256Hex(static_cast<const uint8_t*>(mapped), release.byteLength);
  const bool hashMatches = actualHash == release.sha256.c_str();
  const std::string signedMetadata = tab::firmwareReleaseSigningPayload(release);
  const bool signatureMatches = hashMatches && Ed25519::verify(signature, publicKey,
      reinterpret_cast<const uint8_t*>(signedMetadata.data()), signedMetadata.size());
  spi_flash_munmap(mapHandle);
  if (!hashMatches || !signatureMatches) {
    rejectOtaRelease(String(release.version.c_str()), hashMatches ? "OTA_SIGNATURE_INVALID" : "OTA_SHA256_MISMATCH");
    return false;
  }

  const esp_partition_t* running = esp_ota_get_running_partition();
  if (!running || preferences.putString("ota_pending", release.version.c_str()) != release.version.size() ||
      preferences.putUInt("ota_target", target->address) != sizeof(uint32_t) ||
      preferences.putUInt("ota_previous", running->address) != sizeof(uint32_t) ||
      preferences.putUChar("ota_attempts", 0) != sizeof(uint8_t)) {
    clearPendingOta();
    queueOtaResult(String(release.version.c_str()), "failed", "OTA_PENDING_STATE_WRITE_FAILED");
    return false;
  }
  if (esp_ota_set_boot_partition(target) != ESP_OK) {
    clearPendingOta();
    queueOtaResult(String(release.version.c_str()), "failed", "OTA_BOOT_TARGET_REJECTED");
    return false;
  }
  Serial.printf("TAB_OTA staged version=%s bytes=%u slot=0x%lx; rebooting for health check\n",
                release.version.c_str(), static_cast<unsigned>(release.byteLength), static_cast<unsigned long>(target->address));
  delay(100);
  ESP.restart();
  return true;
}

void checkFirmwareUpdate() {
  if (strlen(TAB_FIRMWARE_HARDWARE_MODEL) == 0 || strlen(TAB_OTA_SIGNING_KEY_ID) == 0 || strlen(TAB_OTA_PUBLIC_KEY_HEX) != 64) return;
  if (!preferences.getString("ota_report_v", "").isEmpty()) return;
  const uint32_t now = millis();
  if (otaCheckAttempted && now - lastOtaCheckAt < OTA_CHECK_INTERVAL_MS) return;
  otaCheckAttempted = true;
  lastOtaCheckAt = now;
  installFirmwareUpdate();
}

void postHeartbeat() {
  WiFiClientSecure client;
  HTTPClient http;
  if (!beginAuthorized(http, client, "/api/devices/me/heartbeat")) return;
  http.addHeader("Content-Type", "application/json");
  String body = String("{\"firmware_version\":\"") + TAB_FIRMWARE_VERSION + "\",\"rssi_dbm\":" + WiFi.RSSI() + "}";
  const int status = http.POST(body);
  Serial.printf("TAB_HEARTBEAT status=%d\n", status);
  http.end();
}

void postDisplayResult() {
  const String state = String(stateStore.displayedRevision().c_str());
  const int first = state.indexOf('@');
  const int second = state.indexOf('@', first + 1);
  if (first < 0 || second < 0) return;
  const String revision = state.substring(0, first);
  const String date = state.substring(first + 1, second);
  WiFiClientSecure client;
  HTTPClient http;
  if (!beginAuthorized(http, client, "/api/devices/me/display-result")) return;
  http.addHeader("Content-Type", "application/json");
  const String body = String("{\"local_date\":\"") + date + "\",\"frame_revision\":\"" + revision + "\"}";
  const int status = http.POST(body);
  Serial.printf("TAB_DISPLAY_ACK status=%d\n", status);
  http.end();
}
}  // namespace

void setup() {
  Serial.begin(115200);
  delay(250);
  SPI.begin(PIN_SCK, -1, PIN_MOSI, PIN_CS);
  panel.init(115200);
  preferences.begin("mac-tab", false);
  otaBootGuard();
  if (!preferences.getString("ota_pending", "").isEmpty()) otaHealthStartedAt = millis();
  setenv("TZ", "CST-8", 1);
  tzset();
  if (!configured()) {
    Serial.println("TAB_ONLINE_BLOCKED missing private device_config.h fields; no network or panel refresh attempted");
    return;
  }
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(TAB_WIFI_SSID, TAB_WIFI_PASSWORD);
  configTime(8 * 3600, 0, "time.cloudflare.com", "pool.ntp.org");
  Serial.println("TAB_ONLINE_BOOT tls=verified poll_seconds=3 heartbeat_seconds=30 panel_policy=refresh-on-new-revision");
}

void loop() {
  if (otaHealthStartedAt != 0 && !preferences.getString("ota_pending", "").isEmpty() &&
      millis() - otaHealthStartedAt >= OTA_HEALTH_TIMEOUT_MS) {
    Serial.println("TAB_OTA health_timeout; rebooting once to activate previous-slot fallback");
    delay(100);
    ESP.restart();
  }
  if (!configured()) { delay(1000); return; }
  if (WiFi.status() != WL_CONNECTED) {
    const uint32_t now = millis();
    if (now - lastWifiAttempt >= WIFI_RETRY_MS) {
      lastWifiAttempt = now;
      WiFi.reconnect();
    }
    delay(100);
    return;
  }
  const uint32_t now = millis();
  if (static_cast<int32_t>(now - nextPollAt) < 0) { delay(50); return; }
  const tab::CycleResult result = tab::runCycle(runtime);
  Serial.printf("TAB_SYNC result=%d rssi=%d\n", static_cast<int>(result), WiFi.RSSI());
  if (result == tab::CycleResult::Refreshed || result == tab::CycleResult::Unchanged) {
    errorAttempt = 0;
  } else {
    ++errorAttempt;
  }
  confirmOtaHealth(result);
  if (now - lastHeartbeat >= HEARTBEAT_MS) {
    postHeartbeat();
    postDisplayResult();
    postQueuedOtaResult();
    lastHeartbeat = now;
    lastOtaReportAt = now;
  } else if (result == tab::CycleResult::Refreshed) {
    postDisplayResult();
  }
  if (result == tab::CycleResult::Refreshed || result == tab::CycleResult::Unchanged) checkFirmwareUpdate();
  if (preferences.getString("ota_report_v", "").length() > 0 && now - lastOtaReportAt >= HEARTBEAT_MS) {
    postQueuedOtaResult();
    lastOtaReportAt = now;
  }
  const uint32_t delaySeconds = tab::nextPollDelaySeconds(result, errorAttempt, 3);
  nextPollAt = millis() + delaySeconds * 1000;
}

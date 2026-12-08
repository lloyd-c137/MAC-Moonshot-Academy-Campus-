#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <SPI.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <mbedtls/sha256.h>
#include <time.h>
#include <GxEPD2_4C.h>

#include "GxEPD2_750c_GDEM075F53.h"
#if __has_include("tab/device_config.local.h")
#include "tab/device_config.local.h"
#endif
#include "tab/device_config.example.h"
#include "tab/device_core.hpp"

namespace {
constexpr int PIN_CS = 27, PIN_DC = 14, PIN_RST = 12, PIN_BUSY = 13;
constexpr int PIN_SCK = 18, PIN_MOSI = 23;
constexpr uint16_t WIDTH = 800, HEIGHT = 480;
constexpr size_t STRIDE = WIDTH / 8, FRAME_BYTES = STRIDE * HEIGHT;
constexpr uint32_t HEARTBEAT_MS = 30000;
constexpr uint32_t WIFI_RETRY_MS = 5000;
const char* FRAME_RESPONSE_HEADERS[] = {"x-frame-sha256"};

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

bool beginAuthorized(HTTPClient& http, WiFiClientSecure& client, const String& path) {
  if (!configured()) return false;
  client.setCACert(TAB_TLS_ROOT_CA);
  client.setTimeout(12000);
  if (!http.begin(client, urlFor(path))) return false;
  http.setConnectTimeout(10000);
  http.setTimeout(12000);
  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  http.addHeader("Authorization", String("Bearer ") + TAB_DEVICE_TOKEN);
  http.addHeader("Accept", "application/json");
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

void postHeartbeat() {
  WiFiClientSecure client;
  HTTPClient http;
  if (!beginAuthorized(http, client, "/api/devices/me/heartbeat")) return;
  http.addHeader("Content-Type", "application/json");
  String body = String("{\"firmware_version\":\"mvp-online-v1\",\"rssi_dbm\":") + WiFi.RSSI() + "}";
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
  if (now - lastHeartbeat >= HEARTBEAT_MS) {
    postHeartbeat();
    postDisplayResult();
    lastHeartbeat = now;
  } else if (result == tab::CycleResult::Refreshed) {
    postDisplayResult();
  }
  const uint32_t delaySeconds = tab::nextPollDelaySeconds(result, errorAttempt, 3);
  nextPollAt = millis() + delaySeconds * 1000;
}

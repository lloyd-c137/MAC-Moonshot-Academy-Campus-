#pragma once

// Copy to device_config.h and keep it out of version control.
// The online firmware fails closed unless all fields are supplied.
#ifndef TAB_WIFI_SSID
#define TAB_WIFI_SSID ""
#endif
#ifndef TAB_WIFI_PASSWORD
#define TAB_WIFI_PASSWORD ""
#endif
#ifndef TAB_DEVICE_TOKEN
#define TAB_DEVICE_TOKEN ""
#endif
#ifndef TAB_DEVICE_API_BASE
#define TAB_DEVICE_API_BASE "https://mac.moonshotacademy.space"
#endif

// Supply the PEM root CA that validates the configured API host.
// Never replace certificate validation with setInsecure().
#ifndef TAB_TLS_ROOT_CA
#define TAB_TLS_ROOT_CA ""
#endif

// OTA stays disabled until these match the authorized release channel.
// The Ed25519 public key is not secret; never place a private signing key here.
#ifndef TAB_FIRMWARE_HARDWARE_MODEL
#define TAB_FIRMWARE_HARDWARE_MODEL ""
#endif
#ifndef TAB_FIRMWARE_VERSION
#define TAB_FIRMWARE_VERSION "mvp-online-v1"
#endif
#ifndef TAB_OTA_SIGNING_KEY_ID
#define TAB_OTA_SIGNING_KEY_ID ""
#endif
#ifndef TAB_OTA_PUBLIC_KEY_HEX
#define TAB_OTA_PUBLIC_KEY_HEX ""
#endif

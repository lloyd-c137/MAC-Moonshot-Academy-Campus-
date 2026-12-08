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

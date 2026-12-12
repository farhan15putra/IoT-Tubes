#pragma once

#define MBG_WIFI_SSID "NAMA_WIFI_KAMU"
#define MBG_WIFI_PASSWORD "PASSWORD_WIFI_KAMU"
#define MBG_OTA_PASSWORD "GANTI_PASSWORD_OTA"
// IP LAN laptop, bukan 127.0.0.1. Isi sebelum flash hardware.
#define MBG_MQTT_HOST "IP_LAN_LAPTOP"
#define MBG_MQTT_PORT 1884
#define MBG_MQTT_USERNAME "mbg-device"
#define MBG_MQTT_PASSWORD "DEVICE_MQTT_PASSWORD"
#define MBG_DEVICE_ID "MBG-001"
// Kosong berarti metadata belum diketahui: worker tidak membuat prediksi.
// Pilihan model: ayam, nasi, sayur. Umur makanan dihitung sejak boot.
#define MBG_FOOD_TYPE ""
#define MBG_MINUTES_SINCE_COOKED_AT_BOOT -1

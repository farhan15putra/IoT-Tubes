#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <DHT.h>
#include <WiFi.h>
#include <ArduinoOTA.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// ==========================================
// 1. KONFIGURASI PIN & PENGATURAN UMUM
// ==========================================
#define PIN_DS18B20 4
#define PIN_DHT     16
#define PIN_SDA     21
#define PIN_SCL     22
#define PIN_MQ135   34      // ADC1, aman dipakai bersama WiFi
#define PIN_FAN     25      // ke gate MOSFET IRLZ44N
#define PIN_LED_G   26
#define PIN_LED_Y   27
#define PIN_LED_R   14
#define PIN_BTN     12

#define DHTTYPE DHT11       // Ubah ke DHT22 jika memakai DHT22

// LCD dipasang kebalik (180 derajat). Ubah ke false jika dipasang tegak.
const bool MODE_LCD_TERBALIK = true;

// Durasi Tiap Sesi (dalam milidetik)
const unsigned long DURASI_PURGE  = 30000; // 30 detik
const unsigned long DURASI_SAMPLE = 90000; // 90 detik
const unsigned long DURASI_CLEAN  = 20000; // 20 detik

// Ambang Batas Lokal Kenaikan Gas (Selisih avgGas - baselineGas)
const int BATAS_WASPADA = 150;
const int BATAS_BASI    = 400;

// ==========================================
// 2. KONFIGURASI WIFI & MQTT (DASHBOARD)
// ==========================================
// >>> GANTI SESUAI JARINGAN & SERVER KAMU <<<
const char* WIFI_SSID       = "NAMA_WIFI_KAMU";        // SSID WiFi 2.4 GHz (ESP32 tidak support 5 GHz)
const char* WIFI_PASSWORD   = "PASSWORD_WIFI_KAMU";    // Password WiFi
const char* OTA_PASSWORD    = "GANTI_PASSWORD_OTA";   // Ganti sebelum flash pertama

const char* MQTT_BROKER     = "IP_ATAU_HOST_BROKER";   // Contoh: "192.168.1.100" atau "broker.hivemq.com"
const int   MQTT_PORT       = 1883;                    // Port MQTT standar (1883 non-TLS, 8883 TLS)
const char* MQTT_USERNAME   = "";                      // Kosongkan jika broker tidak butuh auth
const char* MQTT_PASSWORD   = "";                      // Kosongkan jika broker tidak butuh auth

// Topik MQTT (flat topics sesuai spec tim dashboard)
const char* MQTT_TOPIC_SENSOR    = "mbg/sensor";           // Data sensor mentah
const char* MQTT_TOPIC_ML_RESULT = "mbg/hasil-ml";         // Hasil klasifikasi ML
const char* MQTT_TOPIC_STATUS    = "mbg/%s/status";        // %s = device_id (heartbeat)
const char* MQTT_TOPIC_COMMAND   = "mbg/%s/command";       // %s = device_id (subscribe)

// Identitas Device (HARUS UNIK PER DEVICE)
const char* DEVICE_ID       = "MBG-001";                 // Ganti: MBG-001, MBG-002, dst.
const char* DEVICE_NAME     = "MBG Sensor Node 1";       // Nama tampilan di dashboard
const char* FIRMWARE_VERSION = "1.0.0";                  // Versi firmware untuk OTA/check

// Interval kirim telemetry saat sampling (ms) - default 5000 = 5 detik
const unsigned long MQTT_PUBLISH_INTERVAL = 5000;

// Reconnect settings
const unsigned long WIFI_RECONNECT_INTERVAL   = 10000; // Coba reconnect WiFi tiap 10 detik
const unsigned long MQTT_RECONNECT_INTERVAL   = 5000;  // Coba reconnect MQTT tiap 5 detik
const int         MQTT_KEEPALIVE              = 60;    // Keepalive detik

// ==========================================
// 2. INISIALISASI OBJEK & VARIABEL STATE
// ==========================================
DHT dht(PIN_DHT, DHTTYPE);
OneWire oneWire(PIN_DS18B20);
DallasTemperature ds18b20(&oneWire);
LiquidCrystal_I2C* lcd = nullptr;
bool lcdSiap = false;

enum StateSistem {
  STATE_IDLE,
  STATE_PURGE,
  STATE_SAMPLE,
  STATE_CLEAN,
  STATE_HASIL
};

StateSistem stateSekarang = STATE_IDLE;
unsigned long waktuMulaiState = 0;
unsigned long waktuKedipLED = 0;
unsigned long waktuGantiHalaman = 0;
unsigned long waktuBacaSensor = 0;

int langkahLED = 0;
bool statusKedip = false;
int halamanLCD = 0;

// ==========================================
// 3. VARIABEL WIFI & MQTT
// ==========================================
WiFiClient wifiClient;
PubSubClient mqttClient(wifiClient);

char mqttTopicTelemetry[64];       // mbg/sensor
char mqttTopicMLResult[64];        // mbg/hasil-ml
char mqttTopicStatus[64];
char mqttTopicCommand[64];

unsigned long lastWifiReconnect   = 0;
unsigned long lastMqttReconnect   = 0;
unsigned long lastTelemetryPublish = 0;
bool mqttConnected = false;
bool otaInitialized = false;

// Variabel Data Sensor Live & Hasil Sampling
float liveDS = 0.0;
float liveDHT_T = 0.0;
float liveDHT_H = 0.0;
int   liveMQ = 0;

int   baselineGas = 0;
long  totalSampleGas = 0;
float totalSampleDS = 0.0;
float totalSampleHum = 0.0;
int   jumlahSampleTerkumpul = 0;

int   hasilSelisihGas = 0;
float hasilRataDS = 0.0;
float hasilRataHum = 0.0;
String statusKesegaran = "AMAN";

// ==========================================
// 3. GENERATOR FONT TERBALIK 180 DERAJAT (5x8)
// ==========================================
const byte FONT_5X8[][5] = {
  {0x00,0x00,0x00,0x00,0x00}, // ' ' (0)
  {0x3E,0x51,0x49,0x45,0x3E}, // '0' (1)
  {0x00,0x42,0x7F,0x40,0x00}, // '1' (2)
  {0x42,0x61,0x51,0x49,0x46}, // '2' (3)
  {0x21,0x41,0x45,0x4B,0x31}, // '3' (4)
  {0x18,0x14,0x12,0x7F,0x10}, // '4' (5)
  {0x27,0x45,0x45,0x45,0x39}, // '5' (6)
  {0x3C,0x4A,0x49,0x49,0x30}, // '6' (7)
  {0x01,0x71,0x09,0x05,0x03}, // '7' (8)
  {0x36,0x49,0x49,0x49,0x36}, // '8' (9)
  {0x06,0x49,0x49,0x29,0x1E}, // '9' (10)
  {0x7E,0x11,0x11,0x11,0x7E}, // 'A' (11)
  {0x7F,0x49,0x49,0x49,0x36}, // 'B' (12)
  {0x3E,0x41,0x41,0x41,0x22}, // 'C' (13)
  {0x7F,0x41,0x41,0x22,0x1C}, // 'D' (14)
  {0x7F,0x49,0x49,0x49,0x41}, // 'E' (15)
  {0x7F,0x09,0x09,0x09,0x01}, // 'F' (16)
  {0x3E,0x41,0x49,0x49,0x7A}, // 'G' (17)
  {0x7F,0x08,0x08,0x08,0x7F}, // 'H' (18)
  {0x00,0x41,0x7F,0x41,0x00}, // 'I' (19)
  {0x20,0x40,0x41,0x3F,0x01}, // 'J' (20)
  {0x7F,0x08,0x14,0x22,0x41}, // 'K' (21)
  {0x7F,0x40,0x40,0x40,0x40}, // 'L' (22)
  {0x7F,0x02,0x0C,0x02,0x7F}, // 'M' (23)
  {0x7F,0x04,0x08,0x10,0x7F}, // 'N' (24)
  {0x3E,0x41,0x41,0x41,0x3E}, // 'O' (25)
  {0x7F,0x09,0x09,0x09,0x06}, // 'P' (26)
  {0x3E,0x41,0x51,0x21,0x5E}, // 'Q' (27)
  {0x7F,0x09,0x19,0x29,0x46}, // 'R' (28)
  {0x46,0x49,0x49,0x49,0x31}, // 'S' (29)
  {0x01,0x01,0x7F,0x01,0x01}, // 'T' (30)
  {0x3F,0x40,0x40,0x40,0x3F}, // 'U' (31)
  {0x1F,0x20,0x40,0x20,0x1F}, // 'V' (32)
  {0x3F,0x40,0x38,0x40,0x3F}, // 'W' (33)
  {0x63,0x14,0x08,0x14,0x63}, // 'X' (34)
  {0x07,0x08,0x70,0x08,0x07}, // 'Y' (35)
  {0x61,0x51,0x49,0x45,0x43}, // 'Z' (36)
  {0x00,0x36,0x36,0x00,0x00}, // ':' (37)
  {0x00,0x60,0x60,0x00,0x00}, // '.' (38)
  {0x08,0x08,0x08,0x08,0x08}, // '-' (39)
  {0x23,0x13,0x08,0x64,0x62}, // '%' (40)
  {0x08,0x1C,0x2A,0x08,0x08}  // '>' (41)
};

int cariIndeksFont(char c) {
  if (c >= 'a' && c <= 'z') c -= 32; // Konversi ke huruf besar
  if (c == ' ') return 0;
  if (c >= '0' && c <= '9') return 1 + (c - '0');
  if (c >= 'A' && c <= 'Z') return 11 + (c - 'A');
  if (c == ':') return 37;
  if (c == '.') return 38;
  if (c == '-') return 39;
  if (c == '%') return 40;
  if (c == '>') return 41;
  return 0;
}

void buatKarakterTerbalik(byte slot, char c) {
  int idx = cariIndeksFont(c);
  byte bitmap[8];
  for (int baris = 0; baris < 8; baris++) {
    byte dataBaris = 0;
    int bitAsli = 6 - baris; // Membalik atas ke bawah, sejajar dengan font bawaan
    for (int kolom = 0; bitAsli >= 0 && kolom < 5; kolom++) {
      // Membalik kiri ke kanan
      if (FONT_5X8[idx][4 - kolom] & (1 << bitAsli)) {
        dataBaris |= (1 << (4 - kolom));
      }
    }
    bitmap[baris] = dataBaris;
  }
  lcd->createChar(slot, bitmap);
}

// Karakter bawaan LCD yang tetap terbaca benar saat diputar 180 derajat,
// jadi tidak perlu memakai slot custom char. Return 0 jika harus dibuat manual.
char penggantiBawaan(char c) {
  switch (c) {
    case ' ': case '-': case '0': case '8':
    case 'H': case 'I': case 'N': case 'O': case 'S': case 'X': case 'Z':
      return c;
    case '6': return '9';
    case '9': return '6';
    case 'M': return 'W';
    case 'W': return 'M';
    default:  return 0;
  }
}

// Fungsi cetak LCD yang mendukung tampilan normal maupun terbalik 180 derajat.
// Mode terbalik: maksimal 8 karakter custom per layar. Kalau mengubah teks,
// pastikan batas ini tidak terlampaui.
void tampilkanKeLCD(String barisAtas, String barisBawah) {
  if (!lcdSiap) return;

  while (barisAtas.length() < 16) barisAtas += " ";
  while (barisBawah.length() < 16) barisBawah += " ";
  barisAtas = barisAtas.substring(0, 16);
  barisBawah = barisBawah.substring(0, 16);

  static String layarTerakhir;
  String gabungan = barisAtas + barisBawah;
  if (gabungan == layarTerakhir) return;   // tidak berubah, tidak perlu digambar
  layarTerakhir = gabungan;

  if (!MODE_LCD_TERBALIK) {
    lcd->setCursor(0, 0);
    lcd->print(barisAtas);
    lcd->setCursor(0, 1);
    lcd->print(barisBawah);
    return;
  }

  // Isi 8 slot custom char. Slot yang sudah terisi dipertahankan jika bisa.
  static char isiSlot[8] = {0};
  bool dipakai[8] = {false};
  for (int i = 0; i < 32; i++)
    for (int j = 0; j < 8; j++)
      if (isiSlot[j] == gabungan[i]) dipakai[j] = true;

  bool slotBerubah = false;
  for (int i = 0; i < 32; i++) {
    char ch = gabungan[i];
    if (penggantiBawaan(ch)) continue;
    bool sudahAda = false;
    for (int j = 0; j < 8; j++)
      if (isiSlot[j] == ch) { sudahAda = true; break; }
    if (sudahAda) continue;
    for (int j = 0; j < 8; j++) {
      if (dipakai[j]) continue;
      if (!slotBerubah) { lcd->clear(); slotBerubah = true; }  // cegah huruf "loncat"
      isiSlot[j] = ch;
      dipakai[j] = true;
      buatKarakterTerbalik(j, ch);
      break;
    }
  }

  // Baris atas ditulis ke baris 1, baris bawah ke baris 0, dari kanan ke kiri
  for (int i = 0; i < 32; i++) {
    char ch = gabungan[i];
    lcd->setCursor(15 - (i % 16), i < 16 ? 1 : 0);
    char bawaan = penggantiBawaan(ch);
    if (bawaan) { lcd->write(bawaan); continue; }
    int slot = -1;
    for (int j = 0; j < 8; j++)
      if (isiSlot[j] == ch) { slot = j; break; }
    if (slot >= 0) lcd->write((byte)slot);
    else lcd->write('?');              // penanda: karakter custom lebih dari 8
  }
}

// ==========================================
// 4. FUNGSI BANTU HARDWARE & MQTT
// ==========================================
bool cekAlamatI2C(byte alamat) {
  Wire.beginTransmission(alamat);
  return (Wire.endTransmission() == 0);
}

void aturSemuaLED(bool g, bool y, bool r) {
  digitalWrite(PIN_LED_G, g ? HIGH : LOW);
  digitalWrite(PIN_LED_Y, y ? HIGH : LOW);
  digitalWrite(PIN_LED_R, r ? HIGH : LOW);
}

bool tombolDitekanSekali() {
  static bool statusSebelumnya = HIGH;
  bool statusSekarang = digitalRead(PIN_BTN);
  bool ditekan = false;

  if (statusSebelumnya == HIGH && statusSekarang == LOW) {
    delay(40); // Debounce singkat
    if (digitalRead(PIN_BTN) == LOW) {
      ditekan = true;
    }
  }
  statusSebelumnya = statusSekarang;
  return ditekan;
}

void bacaSensorLive() {
  // Ambil hasil konversi sebelumnya, lalu minta konversi baru
  float tDS = ds18b20.getTempCByIndex(0);
  if (tDS != -127.00) liveDS = tDS;
  ds18b20.requestTemperatures();

  float tDHT = dht.readTemperature();
  float hDHT = dht.readHumidity();
  if (!isnan(tDHT)) liveDHT_T = tDHT;
  if (!isnan(hDHT)) liveDHT_H = hDHT;

  liveMQ = analogRead(PIN_MQ135);
}

// ==========================================
// 5. FUNGSI WIFI & MQTT
// ==========================================
void setupMQTTTopics() {
  // Flat topics (tidak pakai device_id di topic)
  strncpy(mqttTopicTelemetry, MQTT_TOPIC_SENSOR, sizeof(mqttTopicTelemetry));
  strncpy(mqttTopicMLResult, MQTT_TOPIC_ML_RESULT, sizeof(mqttTopicMLResult));
  snprintf(mqttTopicCommand, sizeof(mqttTopicCommand), MQTT_TOPIC_COMMAND, DEVICE_ID);
  snprintf(mqttTopicStatus, sizeof(mqttTopicStatus), MQTT_TOPIC_STATUS, DEVICE_ID);
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  // Handle command dari dashboard (opsional)
  Serial.print("MQTT Command received [");
  Serial.print(topic);
  Serial.print("]: ");
  for (unsigned int i = 0; i < length; i++) Serial.print((char)payload[i]);
  Serial.println();

  // Contoh: {"command": "reset"} -> reset ke IDLE
  // Bisa diperluangkan untuk start_sampling, calibrate, dll.
}

bool connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return true;

  Serial.print("Menghubungkan ke WiFi: ");
  Serial.println(WIFI_SSID);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(500);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    otaInitialized = false;
    Serial.println();
    Serial.print("WiFi terhubung! IP: ");
    Serial.println(WiFi.localIP());
    return true;
  }

  Serial.println("\nWiFi gagal terhubung");
  return false;
}

bool connectMQTT() {
  if (mqttClient.connected()) return true;

  if (!connectWiFi()) return false;

  mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
  mqttClient.setCallback(mqttCallback);
  mqttClient.setKeepAlive(MQTT_KEEPALIVE);

  Serial.print("Menghubungkan ke MQTT: ");
  Serial.print(MQTT_BROKER);
  Serial.print(":");
  Serial.println(MQTT_PORT);

  bool connected = false;
  if (strlen(MQTT_USERNAME) > 0) {
    connected = mqttClient.connect(DEVICE_ID, MQTT_USERNAME, MQTT_PASSWORD);
  } else {
    connected = mqttClient.connect(DEVICE_ID);
  }

  if (connected) {
    Serial.println("MQTT terhubung!");
    mqttClient.subscribe(mqttTopicCommand);
    publishStatus("online");
    mqttConnected = true;
    return true;
  }

  Serial.print("MQTT gagal, rc=");
  Serial.println(mqttClient.state());
  mqttConnected = false;
  return false;
}

void publishStatus(const char* status) {
  StaticJsonDocument<256> doc;
  doc["device_id"] = DEVICE_ID;
  doc["device_name"] = DEVICE_NAME;
  doc["firmware_version"] = FIRMWARE_VERSION;
  doc["status"] = status;
  doc["wifi_rssi"] = WiFi.RSSI();
  doc["free_heap"] = ESP.getFreeHeap();
  doc["uptime_ms"] = millis();

  char buffer[256];
  serializeJson(doc, buffer);
  mqttClient.publish(mqttTopicStatus, buffer, true); // retain = true
}

// ==========================================
// PUBLISH KE mbg/sensor (data sensor mentah)
// ==========================================
void publishSensorData(int baseGas, int avgGas, int deltaGas, float suhu, float lembap, String stateStr) {
  if (!mqttClient.connected()) return;

  StaticJsonDocument<384> doc;
  doc["device_id"] = DEVICE_ID;
  doc["timestamp"] = millis();
  doc["session_state"] = stateStr;
  doc["gas_baseline"] = baseGas;
  doc["gas_current"] = avgGas;
  doc["gas_delta"] = deltaGas;
  doc["temp_food"] = suhu;
  doc["temp_air"] = liveDHT_T;
  doc["humidity"] = lembap;

  char buffer[384];
  serializeJson(doc, buffer);

  if (mqttClient.publish(mqttTopicTelemetry, buffer)) {
    Serial.println("Sensor data terkirim ke mbg/sensor");
  } else {
    Serial.println("Sensor data GAGAL terkirim");
  }
}

// ==========================================
// PUBLISH KE mbg/hasil-ml (hasil klasifikasi)
// ==========================================
void publishMLResult(int baseGas, int avgGas, int deltaGas, float suhu, float lembap, String statusLokal, String stateStr) {
  if (!mqttClient.connected()) return;

  // Hitung probabilitas sederhana berdasarkan threshold (placeholder untuk ML asli)
  float probAman = 0, probWaspada = 0, probBasi = 0;
  if (statusLokal == "AMAN") { probAman = 0.90; probWaspada = 0.08; probBasi = 0.02; }
  else if (statusLokal == "WASPADA") { probAman = 0.20; probWaspada = 0.70; probBasi = 0.10; }
  else { probAman = 0.05; probWaspada = 0.25; probBasi = 0.70; }

  // Danger minutes placeholder (butuh logika akumulasi + RTC di production)
  int dangerMinutes = (statusLokal == "AMAN") ? 0 : (statusLokal == "WASPADA") ? 60 : 180;

  StaticJsonDocument<512> doc;
  doc["device_id"] = DEVICE_ID;
  doc["timestamp"] = millis();
  doc["session_state"] = stateStr;
  doc["status"] = statusLokal;
  doc["probabilities"]["aman"] = probAman;
  doc["probabilities"]["waspada"] = probWaspada;
  doc["probabilities"]["basi"] = probBasi;
  doc["danger_minutes"] = dangerMinutes;
  doc["food_type"] = "Tidak diketahui";      // Placeholder - butuh input user/command
  doc["minutes_since_cooked"] = 0;           // Placeholder - butuh RTC/logika waktu masak
  doc["gas_baseline"] = baseGas;
  doc["gas_current"] = avgGas;
  doc["gas_delta"] = deltaGas;
  doc["temp_food"] = suhu;
  doc["temp_air"] = liveDHT_T;
  doc["humidity"] = lembap;

  char buffer[512];
  serializeJson(doc, buffer);

  if (mqttClient.publish(mqttTopicMLResult, buffer)) {
    Serial.println("ML Result terkirim ke mbg/hasil-ml");
  } else {
    Serial.println("ML Result GAGAL terkirim");
  }
}

// ==========================================
// WRAPPER: Kirim keduanya sekaligus
// ==========================================
void kirimDataKeMQTT(int baseGas, int avgGas, int deltaGas, float suhu, float lembap, String statusLokal, String stateStr) {
  if (!mqttClient.connected()) return;

  publishSensorData(baseGas, avgGas, deltaGas, suhu, lembap, stateStr);
  publishMLResult(baseGas, avgGas, deltaGas, suhu, lembap, statusLokal, stateStr);
}

void handleWiFiMQTT() {
  unsigned long now = millis();

  // Reconnect WiFi jika putus
  if (WiFi.status() != WL_CONNECTED) {
    otaInitialized = false;
    if (now - lastWifiReconnect >= WIFI_RECONNECT_INTERVAL) {
      lastWifiReconnect = now;
      Serial.println("WiFi terputus, mencoba reconnect...");
      connectWiFi();
    }
    return; // Skip MQTT jika WiFi belum nyambung
  }

  if (!otaInitialized) {
    ArduinoOTA.setHostname(DEVICE_ID);
    ArduinoOTA.setPassword(OTA_PASSWORD);
    ArduinoOTA.onStart([]() { Serial.println("OTA mulai"); });
    ArduinoOTA.onEnd([]() { Serial.println("OTA selesai"); });
    ArduinoOTA.onError([](ota_error_t error) {
      Serial.printf("OTA gagal, error[%u]\n", error);
    });
    ArduinoOTA.begin();
    otaInitialized = true;
    Serial.printf("OTA siap: %s.local\n", DEVICE_ID);
  }
  ArduinoOTA.handle();

  // Reconnect MQTT jika putus
  if (!mqttClient.connected()) {
    if (now - lastMqttReconnect >= MQTT_RECONNECT_INTERVAL) {
      lastMqttReconnect = now;
      connectMQTT();
    }
    return;
  }

  // Loop MQTT (handle incoming messages, keepalive)
  mqttClient.loop();
  mqttConnected = true;

  // Publish periodic status (heartbeat) setiap 30 detik
  static unsigned long lastStatusPublish = 0;
  if (now - lastStatusPublish >= 30000) {
    lastStatusPublish = now;
    publishStatus("online");
  }
}

String getStateString(StateSistem state) {
  switch (state) {
    case STATE_IDLE:    return "idle";
    case STATE_PURGE:   return "purge";
    case STATE_SAMPLE:  return "sampling";
    case STATE_CLEAN:   return "clean";
    case STATE_HASIL:   return "result";
    default:            return "unknown";
  }
}

// ==========================================
// FUNGSI STATE & TAMPILAN
// ==========================================
void masukState(StateSistem stateBaru) {
  stateSekarang = stateBaru;
  waktuMulaiState = millis();
  waktuKedipLED = waktuMulaiState;
  waktuGantiHalaman = waktuMulaiState;
  langkahLED = 0;
  statusKedip = true;
  halamanLCD = 0;

  switch (stateBaru) {
    case STATE_IDLE:
      digitalWrite(PIN_FAN, LOW);
      aturSemuaLED(false, false, false);
      break;
    case STATE_PURGE:
      digitalWrite(PIN_FAN, HIGH);
      aturSemuaLED(true, true, true);
      break;
    case STATE_SAMPLE:
      digitalWrite(PIN_FAN, LOW);
      aturSemuaLED(false, false, true);   // mulai dari Merah
      totalSampleGas = 0;
      totalSampleDS = 0.0;
      totalSampleHum = 0.0;
      jumlahSampleTerkumpul = 0;
      break;
    case STATE_CLEAN:
      digitalWrite(PIN_FAN, HIGH);
      aturSemuaLED(true, true, true);
      break;
    case STATE_HASIL:
      digitalWrite(PIN_FAN, LOW);
      aturSemuaLED(statusKesegaran == "AMAN",
                   statusKesegaran == "WASPADA",
                   statusKesegaran == "BASI");
      break;
  }
}

void hitungHasil() {
  int rataGas;
  if (jumlahSampleTerkumpul > 0) {
    rataGas      = totalSampleGas / jumlahSampleTerkumpul;
    hasilRataDS  = totalSampleDS  / jumlahSampleTerkumpul;
    hasilRataHum = totalSampleHum / jumlahSampleTerkumpul;
  } else {                              // jaga-jaga, hindari bagi nol
    rataGas      = liveMQ;
    hasilRataDS  = liveDS;
    hasilRataHum = liveDHT_H;
  }

  hasilSelisihGas = rataGas - baselineGas;

  if (hasilSelisihGas >= BATAS_BASI)         statusKesegaran = "BASI";
  else if (hasilSelisihGas >= BATAS_WASPADA) statusKesegaran = "WASPADA";
  else                                       statusKesegaran = "AMAN";
}

void perbaruiLED(unsigned long sekarang) {
  if (stateSekarang == STATE_SAMPLE && sekarang - waktuKedipLED >= 300) {
    waktuKedipLED = sekarang;
    langkahLED = (langkahLED + 1) % 3;  // Merah -> Kuning -> Hijau
    aturSemuaLED(langkahLED == 2, langkahLED == 1, langkahLED == 0);
  } else if (stateSekarang == STATE_CLEAN && sekarang - waktuKedipLED >= 500) {
    waktuKedipLED = sekarang;
    statusKedip = !statusKedip;
    aturSemuaLED(statusKedip, statusKedip, statusKedip);
  }
}

int sisaDetik(unsigned long durasi) {
  unsigned long lewat = millis() - waktuMulaiState;
  if (lewat >= durasi) return 0;
  return (durasi - lewat + 999) / 1000;
}

// Teks sengaja dibuat pendek dan tanpa desimal agar muat di 8 slot custom char
void perbaruiLCD() {
  char atas[24] = "";
  char bawah[24] = "";

  // Satu data sensor per halaman: gas, suhu, kelembapan
  char sensor[3][24];
  snprintf(sensor[0], 24, "GAS %d", liveMQ);
  snprintf(sensor[1], 24, "SUHU %.0f", liveDS);
  snprintf(sensor[2], 24, "RH %.0f", liveDHT_H);

  switch (stateSekarang) {
    case STATE_IDLE:
      snprintf(atas, sizeof(atas), "SIAP");
      snprintf(bawah, sizeof(bawah), "%s", sensor[halamanLCD % 3]);
      break;

    case STATE_PURGE:
    case STATE_CLEAN: {
      bool purge = (stateSekarang == STATE_PURGE);
      int h = halamanLCD % 4;   // 0 = nama sesi, 1-3 = sensor
      if (h == 0) snprintf(atas, sizeof(atas), "%s", purge ? "PURGE" : "CLEAN");
      else        snprintf(atas, sizeof(atas), "%s", sensor[h - 1]);
      snprintf(bawah, sizeof(bawah), "SISA %d", sisaDetik(purge ? DURASI_PURGE : DURASI_CLEAN));
      break;
    }

    case STATE_SAMPLE: {
      int h = halamanLCD % 3;
      if (h == 0)      snprintf(atas, sizeof(atas), "SAMPLE");
      else if (h == 1) snprintf(atas, sizeof(atas), "GAS %d", liveMQ);
      else             snprintf(atas, sizeof(atas), "AWAL %d", baselineGas);
      snprintf(bawah, sizeof(bawah), "SISA %d", sisaDetik(DURASI_SAMPLE));
      break;
    }

    case STATE_HASIL: {
      snprintf(atas, sizeof(atas), "%s", statusKesegaran.c_str());
      int h = halamanLCD % 4;
      if (h == 0)      snprintf(bawah, sizeof(bawah), "NAIK %d", hasilSelisihGas);
      else if (h == 1) snprintf(bawah, sizeof(bawah), "AWAL %d", baselineGas);
      else if (h == 2) snprintf(bawah, sizeof(bawah), "SUHU %.0f", hasilRataDS);
      else             snprintf(bawah, sizeof(bawah), "RH %.0f", hasilRataHum);
      break;
    }
  }

  tampilkanKeLCD(atas, bawah);
}

// ==========================================
// 5. SETUP UTAMA
// ==========================================
void setup() {
  Serial.begin(115200);
  delay(500);

  pinMode(PIN_FAN, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_Y, OUTPUT);
  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_BTN, INPUT_PULLUP);

  digitalWrite(PIN_FAN, LOW);
  aturSemuaLED(false, false, false);

  Wire.begin(PIN_SDA, PIN_SCL);
  if (cekAlamatI2C(0x27)) {
    lcd = new LiquidCrystal_I2C(0x27, 16, 2);
    lcdSiap = true;
  } else if (cekAlamatI2C(0x3F)) {
    lcd = new LiquidCrystal_I2C(0x3F, 16, 2);
    lcdSiap = true;
  }

  if (lcdSiap) {
    lcd->init();
    lcd->backlight();
    lcd->clear();
  }

  ds18b20.begin();
  dht.begin();
  ds18b20.requestTemperatures();        // konversi pertama ditunggu sampai selesai
  bacaSensorLive();
  ds18b20.setWaitForConversion(false);  // selanjutnya tidak menahan program

  // >>> WiFi & MQTT INIT <<<
  setupMQTTTopics();
  connectWiFi();        // Non-blocking, akan reconnect di loop jika gagal
  connectMQTT();        // Akan otomatis reconnect di loop

  masukState(STATE_IDLE);

  Serial.println("Sistem Siap (IDLE). Tekan tombol untuk memulai.");
}

// ==========================================
// 6. LOOP UTAMA (STATE MACHINE)
// ==========================================
void loop() {
  static unsigned long waktuRefreshLCD = 0;
  bool tombol = tombolDitekanSekali();

  // >>> Handle WiFi & MQTT (non-blocking) <<<
  handleWiFiMQTT();

  // Baca sensor setiap 1 detik
  bool dataBaru = false;
  if (millis() - waktuBacaSensor >= 1000) {
    waktuBacaSensor = millis();
    bacaSensorLive();
    dataBaru = true;
  }

  unsigned long sekarang = millis();
  unsigned long lewat = sekarang - waktuMulaiState;
  StateSistem stateAwal = stateSekarang;

  switch (stateSekarang) {
    case STATE_IDLE:
      if (tombol) masukState(STATE_PURGE);
      break;

    case STATE_PURGE:
      if (lewat >= DURASI_PURGE) {
        bacaSensorLive();
        baselineGas = liveMQ;
        masukState(STATE_SAMPLE);
      }
      break;

    case STATE_SAMPLE:
      // Kumpulkan data pada 10 detik terakhir
      if (dataBaru && lewat >= DURASI_SAMPLE - 10000) {
        totalSampleGas += liveMQ;
        totalSampleDS  += liveDS;
        totalSampleHum += liveDHT_H;
        jumlahSampleTerkumpul++;
      }

      // >>> Kirim sensor data periodik saat sampling (untuk real-time chart di dashboard) <<<
      if (mqttClient.connected() && sekarang - lastTelemetryPublish >= MQTT_PUBLISH_INTERVAL) {
        lastTelemetryPublish = sekarang;
        int avgGasSementara = (jumlahSampleTerkumpul > 0) ? (totalSampleGas / jumlahSampleTerkumpul) : liveMQ;
        int deltaSementara = avgGasSementara - baselineGas;
        float suhuSementara = (jumlahSampleTerkumpul > 0) ? (totalSampleDS / jumlahSampleTerkumpul) : liveDS;
        float humSementara = (jumlahSampleTerkumpul > 0) ? (totalSampleHum / jumlahSampleTerkumpul) : liveDHT_H;

        publishSensorData(baselineGas, avgGasSementara, deltaSementara,
                          suhuSementara, humSementara, getStateString(stateSekarang));
      }

      if (lewat >= DURASI_SAMPLE) {
        hitungHasil();
        kirimDataKeMQTT(baselineGas, baselineGas + hasilSelisihGas, hasilSelisihGas,
                        hasilRataDS, hasilRataHum, statusKesegaran, getStateString(STATE_SAMPLE));
        masukState(STATE_CLEAN);
      }
      break;

    case STATE_CLEAN:
      if (lewat >= DURASI_CLEAN) masukState(STATE_HASIL);
      break;

    case STATE_HASIL:
      // Kirim status final ke dashboard (sensor + ML result)
      if (mqttClient.connected() && stateAwal != STATE_HASIL) {
        kirimDataKeMQTT(baselineGas, baselineGas + hasilSelisihGas, hasilSelisihGas,
                        hasilRataDS, hasilRataHum, statusKesegaran, getStateString(stateSekarang));
      }
      if (tombol) masukState(STATE_IDLE);
      break;
  }

  perbaruiLED(millis());

  // Ganti halaman tampilan data bergantian setiap 2.5 detik
  if (millis() - waktuGantiHalaman >= 2500) {
    waktuGantiHalaman = millis();
    halamanLCD++;
  }

  // Refresh LCD tiap 250 ms, atau langsung saat ganti sesi
  if (stateSekarang != stateAwal || millis() - waktuRefreshLCD >= 250) {
    waktuRefreshLCD = millis();
    perbaruiLCD();
  }
}

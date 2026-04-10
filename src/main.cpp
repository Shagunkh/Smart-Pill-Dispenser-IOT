#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <RTClib.h>
#include <ESP32Servo.h>
#include <DHT.h>
#include <LiquidCrystal_I2C.h>

// ─── CONFIGURATION ───────────────────────────────────────────
const char* ssid = "Wokwi-GUEST"; 
const char* password = "";

// ⚠️ IMPORTANT: Replace this with your actual ngrok or local IP URL
const char* serverUrl = "https://shrapnel-smirk-crusader.ngrok-free.dev/api/esp32/update?patientId=1"; 

// ─── PIN MAPPING (Matched to diagram) ────────────────────
#define DHTPIN    15
#define TOUCH     13
#define IR_SENSOR 18
#define REED      19
#define SERVO_PIN 23
#define BUZZER    25
#define LED       26
#define SDA_PIN   21
#define SCL_PIN   22

// ─── OBJECTS (Dynamic) ────────────────────────────────────────
RTC_DS1307* rtc;
Servo* servo;
DHT* dht;
LiquidCrystal_I2C* lcd;

// ─── GLOBALS ──────────────────────────────────────────────────
bool alarmActive = false;
unsigned long lastUpdateTime = 0;
const int updateInterval = 2000; 

// Forward Declarations
void updateDisplay(DateTime now, float t, float h);
void postDataToBackend(DateTime now, float t, float h);
void runDispenseCycle();

void setup() {
  Serial.begin(115200);
  delay(100);
  Serial.println("\n--- Smart Pill Box Booting ---");

  pinMode(BUZZER, OUTPUT);
  pinMode(LED, OUTPUT);
  pinMode(TOUCH, INPUT);
  pinMode(IR_SENSOR, INPUT);
  pinMode(REED, INPUT_PULLUP);

  Serial.println("Init I2C...");
  Wire.begin(SDA_PIN, SCL_PIN);

  Serial.println("Init LCD...");
  lcd = new LiquidCrystal_I2C(0x27, 16, 2);
  lcd->init();
  lcd->backlight();
  lcd->print("System Booting..");

  Serial.println("Init Servo...");
  servo = new Servo();
  servo->attach(SERVO_PIN, 500, 2400);
  servo->write(0);

  Serial.println("Init RTC...");
  rtc = new RTC_DS1307();
  if (!rtc->begin()) {
    Serial.println("❌ RTC not found!");
  } else {
    rtc->adjust(DateTime(F(__DATE__), F(__TIME__)));
  }

  Serial.println("Init DHT...");
  dht = new DHT(DHTPIN, DHT22);
  dht->begin();

  Serial.print("Connecting to Wi-Fi: ");
  Serial.println(ssid);
  WiFi.begin(ssid, password);
  
  int retryCount = 0;
  while (WiFi.status() != WL_CONNECTED && retryCount < 20) {
    delay(500);
    Serial.print(".");
    retryCount++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✅ Wi-Fi Connected!");
    lcd->clear();
    lcd->print("IoT Connected");
  } else {
    Serial.println("\n⚠️ Wi-Fi Failed!");
    lcd->clear();
    lcd->print("Offline Mode");
  }
  
  delay(1000);
  lcd->clear();
}

void loop() {
  DateTime now = rtc->now();
  float t = dht->readTemperature();
  float h = dht->readHumidity();

  updateDisplay(now, t, h);

  if (now.second() == 0 && !alarmActive) {
    alarmActive = true;
    runDispenseCycle();
  }
  if (now.second() != 0) {
    alarmActive = false;
  }

  if (millis() - lastUpdateTime >= updateInterval) {
    postDataToBackend(now, t, h);
    lastUpdateTime = millis();
  }

  delay(200);
}

// ─── CORE FUNCTIONS ───────────────────────────────────────────

void updateDisplay(DateTime now, float t, float h) {
  lcd->setCursor(0, 0);
  lcd->print("T: ");
  if(now.hour() < 10) lcd->print('0'); lcd->print(now.hour()); lcd->print(':');
  if(now.minute() < 10) lcd->print('0'); lcd->print(now.minute()); lcd->print(':');
  if(now.second() < 10) lcd->print('0'); lcd->print(now.second());

  lcd->setCursor(0, 1);
  if (isnan(t)) {
    lcd->print("Sensor Error...");
  } else {
    lcd->print("T:"); lcd->print(t, 1);
    lcd->print("C H:"); lcd->print(h, 0); lcd->print("%");
  }
}

void postDataToBackend(DateTime now, float t, float h) {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(serverUrl);
  http.addHeader("Content-Type", "application/json");

  JsonDocument doc;
  char timeStr[9];
  sprintf(timeStr, "%02d:%02d:%02d", now.hour(), now.minute(), now.second());
  
  doc["time"] = timeStr;
  doc["temperature"] = isnan(t) ? 24.0 : t;
  doc["humidity"] = isnan(h) ? 50.0 : h;
  doc["touch"] = digitalRead(TOUCH);
  doc["ir"] = !digitalRead(IR_SENSOR); 
  doc["reed"] = digitalRead(REED);     
  doc["alarmActive"] = alarmActive;

  String body;
  serializeJson(doc, body);

  int httpCode = http.POST(body);
  if (httpCode > 0) {
    Serial.printf("[IoT] Data Sent. Status: %d\n", httpCode);
  } else {
    Serial.print("[IoT] Connection Error: ");
    Serial.println(http.errorToString(httpCode));
  }
  http.end();
}

void runDispenseCycle() {
  Serial.println(">>> STARTING DISPENSE CYCLE <<<");
  lcd->clear();
  lcd->print("TAKE MEDICINE!");
  
  digitalWrite(LED, HIGH);
  tone(BUZZER, 1000);
  
  servo->write(90);
  delay(1500);
  servo->write(0);

  unsigned long startTime = millis();
  bool taken = false;
  
  while (millis() - startTime < 10000) {
    if (digitalRead(TOUCH)) {
      taken = true;
      break;
    }
    delay(50);
  }

  if (taken) {
    Serial.println("✅ Pill Taken");
    lcd->clear();
    lcd->print("PILL TAKEN");
  } else {
    Serial.println("❌ Pill Missed");
    lcd->clear();
    lcd->print("MISSED DOSE!");
  }

  digitalWrite(LED, LOW);
  noTone(BUZZER);
  delay(2000);
  lcd->clear();
}

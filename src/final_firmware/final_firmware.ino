#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <ESP32Servo.h>

// ---------------- WIFI CONFIG ----------------
const char* ssid = "vivo T2 Pro 5G";      
const char* password = "onetwo34"; 
const char* serverUrl = "http://10.189.158.59:3001/api/esp32/update"; 

// ---------------- PIN DEFINITIONS ----------------
#define DHTPIN 15
#define DHTTYPE DHT11
#define SERVO_PIN 23
#define BUZZER_PIN 25
#define LED_PIN 26

// ---------------- OBJECTS ----------------
DHT dht(DHTPIN, DHTTYPE);
Servo servo;

// ---------------- VARIABLES ----------------
unsigned long lastSendTime = 0;
const int sendInterval = 2000; 

void setup() {
  Serial.begin(115200);
  
  pinMode(LED_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  
  dht.begin();
  servo.attach(SERVO_PIN);
  servo.write(0);

  // Blink while connecting
  Serial.println("Connecting to WiFi...");
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
    digitalWrite(LED_PIN, !digitalRead(LED_PIN)); 
  }
  
  // TURN OFF LED after connection (as requested)
  digitalWrite(LED_PIN, LOW); 
  Serial.println("\nWiFi Connected!");
}

void loop() {
  if (millis() - lastSendTime > sendInterval) {
    sendTelemetry();
    lastSendTime = millis();
  }
}

void sendTelemetry() {
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(serverUrl);
    http.addHeader("Content-Type", "application/json");

    float h = dht.readHumidity();
    float t = dht.readTemperature();

    if (isnan(h) || isnan(t)) return;

    StaticJsonDocument<256> doc;
    doc["temperature"] = t;
    doc["humidity"] = h;
    doc["uptime"] = millis() / 1000;
    doc["rssi"] = WiFi.RSSI();
    doc["touch"] = 0; doc["ir"] = 1; doc["reed"] = 0;

    String jsonStr;
    serializeJson(doc, jsonStr);

    int httpResponseCode = http.POST(jsonStr);

    if (httpResponseCode > 0) {
      String response = http.getString();
      StaticJsonDocument<768> resDoc;
      DeserializationError error = deserializeJson(resDoc, response);
      
      if (!error) {
        JsonObject actuators = resDoc["actuators"];
        if (!actuators.isNull()) {
          // 1. Servo
          int angle = actuators["servo"]["angle"] | 0;
          servo.write(angle);
          
          // 2. Buzzer
          bool buzzerActive = actuators["buzzer"]["active"] | false;
          digitalWrite(BUZZER_PIN, buzzerActive ? HIGH : LOW);
          
          // 3. LED - ONLY HIGH DURING DISPENSE
          bool ledActive = actuators["led"]["active"] | false;
          digitalWrite(LED_PIN, ledActive ? HIGH : LOW);
          
          Serial.print("Commands -> Servo: "); Serial.print(angle);
          Serial.print(", Buzzer: "); Serial.print(buzzerActive ? "ON" : "OFF");
          Serial.print(", LED: "); Serial.println(ledActive ? "ON (Dispensing)" : "OFF");
        }
      }
    }
    http.end();
  }
}

/**
 * Smart Pill Dispenser - ESP32 Simulation Engine
 * Simulates all 6 sensors and 4 actuators
 */

const { v4: uuidv4 } = require('uuid');

class PillDispenserSimulation {
  constructor(patientId = '1') {
    this.patientId = patientId;
    const isP2 = patientId === '2';

    // ========== SENSOR STATES ==========
    this.sensors = {
      // HX711 Load Cell - Weight in grams
      weight: {
        value: 150.0,    // starts with 10 pills ~15g each
        baseline: 0.0,   // tare baseline
        pillWeight: 0.35, // grams per pill
        pillCount: 10
      },

      // DS3231 RTC - Current simulation time
      rtc: {
        realTime: new Date(),
        fastClock: false,
        fastMultiplier: 60  // 1 real sec = 1 sim minute
      },

      // IR Obstacle Sensor
      ir: {
        state: 'HIGH',       // HIGH=no obstacle, LOW=pill detected
        triggered: false,
        lastTriggerTime: null
      },

      // TTP223 Capacitive Touch
      touch: {
        state: 'LOW',        // HIGH=touched
        acknowledged: false,
        lastTouchTime: null
      },

      // DHT11 - Temperature & Humidity
      dht11: {
        temperature: 24.5,   // °C
        humidity: 58.2,      // %
        tempMin: 15,
        tempMax: 35,
        humidityMin: 30,
        humidityMax: 80
      },

      // Reed Switch - Lid detection
      reedSwitch: {
        state: 'CLOSED',     // CLOSED=safe, OPEN=lid opened
        lidOpen: false,
        lastOpenTime: null
      }
    };

    // ========== ACTUATOR STATES ==========
    this.actuators = {
      // SG90 Servo Motor
      servo: {
        angle: 0,           // 0=closed, 90=dispensing
        target: 0,
        moving: false,
        position: 'CLOSED'  // CLOSED / DISPENSING
      },

      // Piezo Buzzer
      buzzer: {
        active: false,
        frequency: 1000,
        pattern: 'none',    // none / beep / alarm / success
        volume: 100
      },

      // LED Indicator
      led: {
        active: false,
        color: '#00ff88',
        pattern: 'none',    // none / blink / solid / pulse
        blinkRate: 500
      },

      // LCD 16x2 Display
      lcd: {
        line1: 'System Ready',
        line2: 'ESP32 Dispenser',
        backlight: true
      }
    };

    // ========== SYSTEM STATE ==========
    this.system = {
      status: 'idle',      // idle / dispensing / waiting_ack / missed / alert
      currentDoseId: null,
      dispensingStartTime: null,
      ackWindowSeconds: 30,
      ackTimer: null,
      iotConnected: true,
      wifiRSSI: -67,
      uptime: 0,
      lastDispenseTime: null
    };

    // ========== MEDICATION SCHEDULE ==========
    this.schedule = [
      {
        id: uuidv4(),
        medicineName: 'Metformin 500mg',
        hour: 8,
        minute: 0,
        enabled: true,
        color: '#00d4ff'
      },
      {
        id: uuidv4(),
        medicineName: 'Amlodipine 5mg',
        hour: 14,
        minute: 0,
        enabled: true,
        color: '#7c3aed'
      },
      {
        id: uuidv4(),
        medicineName: 'Atorvastatin 10mg',
        hour: 21,
        minute: 0,
        enabled: true,
        color: '#f59e0b'
      }
    ];

    if (isP2) {
      this.schedule = [
        { id: uuidv4(), medicineName: 'Lisinopril 10mg', hour: 9, minute: 30, enabled: true, color: '#f43f5e' },
        { id: uuidv4(), medicineName: 'Vitamin D3', hour: 18, minute: 0, enabled: true, color: '#eab308' }
      ];
      this.sensors.weight.value = 80.0;
      this.sensors.weight.pillCount = 15;
    }

    // ========== LOGS ==========
    this.logs = [];
    this.sensorHistory = {
      temperature: [],
      humidity: [],
      weight: []
    };

    // Simulation clock (fast or real)
    this.simTime = new Date();
    this.simTime.setHours(7, 55, 0, 0); // Start at 7:55 AM for quick demo

    // Intervals
    this.sensorInterval = null;
    this.schedulerInterval = null;
    this.uptimeInterval = null;

    // Event listeners
    this.listeners = {};
  }

  // ========== EVENT SYSTEM ==========
  on(event, callback) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
  }

  emit(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(cb => cb(data));
    }
  }

  // ========== SENSOR SIMULATION ==========
  updateSensors() {
    // DHT11 - random walk with bounds
    this.sensors.dht11.temperature = this._randomWalk(
      this.sensors.dht11.temperature, 0.3, 20, 32
    );
    this.sensors.dht11.humidity = this._randomWalk(
      this.sensors.dht11.humidity, 0.8, 35, 78
    );

    // Weight - slight noise
    const pillsWeight = this.sensors.weight.pillCount * this.sensors.weight.pillWeight * 1000;
    this.sensors.weight.value = pillsWeight + this._randomWalk(0, 0.02, -0.1, 0.1);
    if (this.sensors.weight.value < 0) this.sensors.weight.value = 0;

    // WiFi RSSI signal variation
    this.system.wifiRSSI = this._randomWalk(this.system.wifiRSSI, 2, -85, -45);
    this.system.uptime += 2;

    // Update simulation time
    if (this.sensors.rtc.fastClock) {
      // Fast clock: each tick = 2 real seconds = 2 simulated minutes
      this.simTime = new Date(this.simTime.getTime() + (2 * 60 * 1000));
    } else {
      this.simTime = new Date(this.simTime.getTime() + 2000);
    }

    // Record history (keep last 60 points)
    const now = new Date();
    this.sensorHistory.temperature.push({ t: now.toISOString(), v: this.sensors.dht11.temperature });
    this.sensorHistory.humidity.push({ t: now.toISOString(), v: this.sensors.dht11.humidity });
    this.sensorHistory.weight.push({ t: now.toISOString(), v: this.sensors.weight.value });

    if (this.sensorHistory.temperature.length > 60) {
      this.sensorHistory.temperature.shift();
      this.sensorHistory.humidity.shift();
      this.sensorHistory.weight.shift();
    }

    // Check environment alerts
    if (this.sensors.dht11.temperature > 30) {
      this.emit('alert', {
        type: 'environment',
        severity: 'warning',
        message: `High temperature detected: ${this.sensors.dht11.temperature.toFixed(1)}°C`
      });
    }

    this.checkSchedule();
    this.emit('sensorUpdate', this.getState());
  }

  // ========== SCHEDULE CHECKER (RTC Simulation) ==========
  checkSchedule() {
    if (this.system.status === 'dispensing' || this.system.status === 'waiting_ack') return;

    const simH = this.simTime.getHours();
    const simM = this.simTime.getMinutes();

    for (const dose of this.schedule) {
      if (!dose.enabled) continue;
      if (dose.hour === simH && dose.minute === simM) {
        // Don't re-trigger same dose if dispensed in last 5 minutes
        if (this.system.lastDispenseTime) {
          const diff = this.simTime - this.system.lastDispenseTime;
          if (diff < 5 * 60 * 1000) continue;
        }
        this.triggerDispense(dose);
        break;
      }
    }
  }

  // ========== DISPENSING SEQUENCE ==========
  triggerDispense(dose) {
    const doseId = uuidv4();
    this.system.currentDoseId = doseId;
    this.system.status = 'dispensing';
    this.system.dispensingStartTime = Date.now();
    this.system.lastDispenseTime = new Date(this.simTime);

    console.log(`[SERVO] Rotating to 90° - Dispensing ${dose.medicineName}`);

    // === ACTUATOR SEQUENCE ===

    // 1. LCD Update
    this.setLCD(`TIME: ${this._pad(dose.hour)}:${this._pad(dose.minute)}`, `Take ${dose.medicineName.split(' ')[0]}`);

    // 2. Servo rotates to 90°
    this.setServo(90);

    // 3. Buzzer starts alarm
    this.setBuzzer(true, 1000, 'alarm');

    // 4. LED blinks
    this.setLED(true, '#ff6600', 'blink');

    // 5. Emit dispense event
    this.emit('dispensing', {
      doseId,
      medicine: dose.medicineName,
      color: dose.color,
      scheduledTime: `${this._pad(dose.hour)}:${this._pad(dose.minute)}`
    });

    this.logEvent('dispensed', dose.medicineName, doseId, dose.color);

    // 6. After 2s - IR sensor triggers (pill falls)
    setTimeout(() => {
      this.sensors.ir.state = 'LOW';
      this.sensors.ir.triggered = true;
      this.sensors.ir.lastTriggerTime = new Date();
      this.emit('irTriggered', { time: new Date().toISOString() });

      // Pill count decrements
      if (this.sensors.weight.pillCount > 0) {
        this.sensors.weight.pillCount -= 1;
      }

      setTimeout(() => {
        this.sensors.ir.state = 'HIGH';
        this.sensors.ir.triggered = false;
      }, 1000);
    }, 2000);

    // 7. After 3s - servo returns to 0°
    setTimeout(() => {
      this.setServo(0);
      this.system.status = 'waiting_ack';
      this.setLCD(`WAITING...`, `Touch to confirm`);

      this.emit('waitingAck', { doseId, timeoutSeconds: this.system.ackWindowSeconds });

      // 8. Start acknowledgment timer
      this.startAckTimer(dose, doseId);
    }, 3000);
  }

  startAckTimer(dose, doseId) {
    const timeoutMs = this.system.ackWindowSeconds * 1000;

    this.system.ackTimer = setTimeout(() => {
      if (this.system.status === 'waiting_ack' && this.system.currentDoseId === doseId) {
        this.handleMissedDose(dose, doseId);
      }
    }, timeoutMs);
  }

  handleMissedDose(dose, doseId) {
    this.system.status = 'missed';
    console.log(`[ALERT] Missed dose: ${dose.medicineName}`);

    this.setBuzzer(true, 500, 'alarm');
    this.setLED(true, '#ff0000', 'pulse');
    this.setLCD(`MISSED DOSE!`, dose.medicineName.split(' ')[0]);

    this.emit('missedDose', {
      doseId,
      medicine: dose.medicineName,
      time: new Date().toISOString(),
      notification: `📱 SMS/Push sent to caregiver: "${dose.medicineName} missed at ${this._pad(dose.hour)}:${this._pad(dose.minute)}"`
    });

    this.logEvent('missed', dose.medicineName, doseId, '#ff0000');

    // Auto-reset after 5 seconds
    setTimeout(() => this.resetSystem(), 5000);
  }

  // ========== USER INTERACTIONS ==========
  handleTouch() {
    if (this.system.status !== 'waiting_ack') return false;

    this.sensors.touch.state = 'HIGH';
    this.sensors.touch.acknowledged = true;
    this.sensors.touch.lastTouchTime = new Date();

    clearTimeout(this.system.ackTimer);
    this.system.ackTimer = null;

    // Success sequence
    this.setBuzzer(true, 2000, 'success');
    this.setLED(true, '#00ff88', 'solid');
    this.setLCD(`Pill Taken!`, 'Thank you :)');

    // Update the dispensed log to "taken"
    const log = this.logs.find(l => l.id === this.system.currentDoseId);
    if (log) {
      log.status = 'taken';
      log.acknowledgedAt = new Date().toISOString();
    }

    this.emit('pillTaken', {
      doseId: this.system.currentDoseId,
      time: new Date().toISOString()
    });

    setTimeout(() => {
      this.sensors.touch.state = 'LOW';
      this.sensors.touch.acknowledged = false;
      this.resetSystem();
    }, 2000);

    return true;
  }

  handleLidToggle(open) {
    this.sensors.reedSwitch.lidOpen = open;
    this.sensors.reedSwitch.state = open ? 'OPEN' : 'CLOSED';

    if (open) {
      this.sensors.reedSwitch.lastOpenTime = new Date();
      this.setLED(true, '#ff0000', 'blink');
      this.setLCD('LID OPEN!', 'Tamper Alert');
      this.emit('alert', {
        type: 'tamper',
        severity: 'critical',
        message: '⚠️ Unauthorized lid access detected!'
      });
      this.logEvent('tamper', 'Lid Opened', uuidv4(), '#ff0000');
    } else {
      if (this.system.status === 'idle') {
        this.setLED(false);
        this.setLCD('System Ready', 'ESP32 Dispenser');
      }
    }
  }

  // Manual dispense trigger
  manualDispense(medicineId) {
    if (this.system.status !== 'idle') return false;
    const dose = this.schedule.find(d => d.id === medicineId);
    if (dose) {
      this.triggerDispense(dose);
      return true;
    }
    return false;
  }

  // ========== ACTUATOR HELPERS ==========
  setServo(angle) {
    this.actuators.servo.angle = angle;
    this.actuators.servo.position = angle === 0 ? 'CLOSED' : 'DISPENSING';
    this.actuators.servo.moving = true;
    setTimeout(() => { this.actuators.servo.moving = false; }, 500);
    this.emit('actuatorUpdate', { servo: this.actuators.servo });
  }

  setBuzzer(active, frequency = 1000, pattern = 'beep') {
    this.actuators.buzzer.active = active;
    this.actuators.buzzer.frequency = frequency;
    this.actuators.buzzer.pattern = active ? pattern : 'none';
    if (!active) {
      setTimeout(() => {
        this.actuators.buzzer.pattern = 'none';
      }, 100);
    }
    this.emit('actuatorUpdate', { buzzer: this.actuators.buzzer });
  }

  setLED(active, color = '#00ff88', pattern = 'solid') {
    this.actuators.led.active = active;
    this.actuators.led.color = color;
    this.actuators.led.pattern = active ? pattern : 'none';
    this.emit('actuatorUpdate', { led: this.actuators.led });
  }

  setLCD(line1, line2) {
    this.actuators.lcd.line1 = line1.substring(0, 16);
    this.actuators.lcd.line2 = line2.substring(0, 16);
    this.emit('actuatorUpdate', { lcd: this.actuators.lcd });
  }

  // ========== SYSTEM RESET ==========
  resetSystem() {
    this.system.status = 'idle';
    this.system.currentDoseId = null;
    this.system.dispensingStartTime = null;
    if (this.system.ackTimer) {
      clearTimeout(this.system.ackTimer);
      this.system.ackTimer = null;
    }
    this.setBuzzer(false);
    if (!this.sensors.reedSwitch.lidOpen) {
      this.setLED(false);
      this.setLCD('System Ready', `Pills: ${this.sensors.weight.pillCount}`);
    }
  }

  // ========== LOGGING ==========
  logEvent(status, medicine, id, color) {
    const entry = {
      id,
      status,       // dispensed / taken / missed / tamper
      medicine,
      color,
      timestamp: new Date().toISOString(),
      simTime: `${this._pad(this.simTime.getHours())}:${this._pad(this.simTime.getMinutes())}`,
      acknowledgedAt: null,
      temperature: this.sensors.dht11.temperature.toFixed(1),
      humidity: this.sensors.dht11.humidity.toFixed(1)
    };
    this.logs.unshift(entry);
    if (this.logs.length > 100) this.logs.pop();
  }

  // ========== SCHEDULE CRUD ==========
  addSchedule(medicineName, hour, minute, color) {
    const dose = {
      id: uuidv4(),
      medicineName,
      hour: parseInt(hour),
      minute: parseInt(minute),
      enabled: true,
      color: color || '#00d4ff'
    };
    this.schedule.push(dose);
    return dose;
  }

  updateSchedule(id, updates) {
    const idx = this.schedule.findIndex(s => s.id === id);
    if (idx !== -1) {
      this.schedule[idx] = { ...this.schedule[idx], ...updates };
      return this.schedule[idx];
    }
    return null;
  }

  deleteSchedule(id) {
    const idx = this.schedule.findIndex(s => s.id === id);
    if (idx !== -1) {
      this.schedule.splice(idx, 1);
      return true;
    }
    return false;
  }

  toggleFastClock(enabled) {
    this.sensors.rtc.fastClock = enabled;
    if (enabled) {
      // Reset sim time to 5 minutes before first dose
      this.simTime = new Date();
      this.simTime.setHours(7, 55, 0, 0);
    }
    return this.sensors.rtc.fastClock;
  }

  // ========== START/STOP ==========
  start() {
    this.sensorInterval = setInterval(() => this.updateSensors(), 2000);
    this.setLCD('System Ready', `Pills: ${this.sensors.weight.pillCount}`);
    console.log('[SIM] Smart Pill Dispenser Simulation Started');
    console.log(`[SIM] Sim Time: ${this.simTime.toLocaleTimeString()}`);
  }

  stop() {
    clearInterval(this.sensorInterval);
    clearInterval(this.schedulerInterval);
  }

  // ========== STATE SNAPSHOT ==========
  getState() {
    return {
      sensors: {
        weight: {
          ...this.sensors.weight,
          value: parseFloat(this.sensors.weight.value.toFixed(2))
        },
        rtc: {
          simTime: this.simTime.toISOString(),
          simTimeFormatted: `${this._pad(this.simTime.getHours())}:${this._pad(this.simTime.getMinutes())}:${this._pad(this.simTime.getSeconds())}`,
          simDate: this.simTime.toLocaleDateString('en-IN'),
          fastClock: this.sensors.rtc.fastClock
        },
        ir: this.sensors.ir,
        touch: this.sensors.touch,
        dht11: {
          temperature: parseFloat(this.sensors.dht11.temperature.toFixed(1)),
          humidity: parseFloat(this.sensors.dht11.humidity.toFixed(1))
        },
        reedSwitch: this.sensors.reedSwitch
      },
      actuators: this.actuators,
      system: {
        status: this.system.status,
        iotConnected: this.system.iotConnected,
        wifiRSSI: Math.round(this.system.wifiRSSI),
        uptime: this.system.uptime
      },
      schedule: this.schedule,
      logs: this.logs.slice(0, 20),
      history: this.sensorHistory
    };
  }

  // ========== UTILITY ==========
  _randomWalk(current, step, min, max) {
    const change = (Math.random() - 0.5) * 2 * step;
    let next = current + change;
    if (next < min) next = min + step;
    if (next > max) next = max - step;
    return next;
  }

  _pad(n) {
    return String(n).padStart(2, '0');
  }
}

module.exports = PillDispenserSimulation;

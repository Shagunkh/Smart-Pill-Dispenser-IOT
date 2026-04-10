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
        pillCount: 20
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
      ackWindowSeconds: 45,
      ackTimer: null,
      iotConnected: true,
      wifiRSSI: -67,
      uptime: 0,
      lastDispenseTime: null,
      pendingMedicines: []
    };

    // ========== INVENTORY (Compartment Slots) ==========
    this.inventory = {
      1: { name: 'Metformin 500mg', color: '#00d4ff', qty: 30 },
      2: { name: 'Lisinopril 10mg', color: '#f59e0b', qty: 30 },
      3: { name: 'Vitamin D3', color: '#7c3aed', qty: 60 },
      4: { name: 'Atorvastatin 10mg', color: '#00ffa3', qty: 30 },
      5: { name: 'Amlodipine 5mg', color: '#eab308', qty: 30 },
      6: { name: 'Empty', color: '#94a3b8', qty: 0 }
    };

    // ========== MEDICATION SCHEDULE (Dose Groups) ==========
    this.schedule = [
      {
        id: uuidv4(),
        label: 'Morning Dose',
        hour: 8,
        minute: 0,
        enabled: true,
        medicines: [
          { compartment: 1, qty: 1 },
          { compartment: 2, qty: 1 }
        ]
      },
      {
        id: uuidv4(),
        label: 'Lunch Dose',
        hour: 13,
        minute: 0,
        enabled: true,
        medicines: [
          { compartment: 3, qty: 2 }
        ]
      },
      {
        id: uuidv4(),
        label: 'Evening Dose',
        hour: 21,
        minute: 0,
        enabled: true,
        medicines: [
          { compartment: 4, qty: 1 },
          { compartment: 5, qty: 1 }
        ]
      }
    ];

    if (isP2) {
      this.schedule = [
        {
          id: uuidv4(),
          label: 'Morning Meds',
          hour: 9,
          minute: 30,
          enabled: true,
          medicines: [
            { medicineName: 'Lisinopril 10mg', compartment: 1, color: '#f43f5e', qty: 1 }
          ]
        }
      ];
      this.sensors.weight.pillCount = 15;
    }
    this._recalcWeight();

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

    // Mixed Mode logic
    this.externalSourceActive = false;
    this.lastExternalUpdate = 0;
    this.hardwareOfflineTimeout = 15000; // 15 seconds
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
    // Check for external source timeout (15 seconds)
    const nowTimestamp = Date.now();
    if (this.externalSourceActive && (nowTimestamp - this.lastExternalUpdate > this.hardwareOfflineTimeout)) {
      this.externalSourceActive = false;
      console.log(`[SIM] External ESP32 source (${this.patientId}) timed out. Resuming simulation.`);
    }

    if (!this.externalSourceActive) {
      this.sensors.dht11.temperature = this._randomWalk(this.sensors.dht11.temperature, 0.3, 20, 32);
      this.sensors.dht11.humidity = this._randomWalk(this.sensors.dht11.humidity, 0.8, 35, 78);

      this._recalcWeight();
      this.sensors.weight.value += this._randomWalk(0, 0.02, -0.1, 0.1);
      if (this.sensors.weight.value < 0) this.sensors.weight.value = 0;

      this.system.wifiRSSI = this._randomWalk(this.system.wifiRSSI, 2, -85, -45);
      this.system.uptime += 2;
    }

    if (this.sensors.rtc.fastClock) {
      this.simTime = new Date(this.simTime.getTime() + (2 * 60 * 1000));
    } else {
      this.simTime = new Date(this.simTime.getTime() + 2000);
    }

    const now = new Date();
    this.sensorHistory.temperature.push({ t: now.toISOString(), v: this.sensors.dht11.temperature });
    this.sensorHistory.humidity.push({ t: now.toISOString(), v: this.sensors.dht11.humidity });
    this.sensorHistory.weight.push({ t: now.toISOString(), v: this.sensors.weight.value });

    if (this.sensorHistory.temperature.length > 60) {
      this.sensorHistory.temperature.shift();
      this.sensorHistory.humidity.shift();
      this.sensorHistory.weight.shift();
    }

    if (this.sensors.dht11.temperature > 30) {
      this.emit('alert', { type: 'environment', severity: 'warning', message: `High temperature: ${this.sensors.dht11.temperature.toFixed(1)}°C` });
    }

    this.checkSchedule();
    this.emit('sensorUpdate', this.getState());
  }

  // ========== SCHEDULE CHECKER ==========
  checkSchedule() {
    if (this.system.status === 'dispensing' || this.system.status === 'waiting_ack') return;

    const simH = this.simTime.getHours();
    const simM = this.simTime.getMinutes();

    for (const dose of this.schedule) {
      if (!dose.enabled) continue;
      if (dose.hour === simH && dose.minute === simM) {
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
    this.system.currentDoseId = dose.id;
    this.system.status = 'dispensing';
    this.system.dispensingStartTime = Date.now();
    this.system.lastDispenseTime = new Date(this.simTime);
    this.system.currentDose = dose;

    this.system.pendingMedicines = [];
    if (!dose.medicines) {
      this.system.pendingMedicines.push({ medicineName: dose.medicineName || 'Medicine', qty: 1, color: dose.color || '#fff' });
    } else {
      dose.medicines.forEach(m => {
        const slotItem = this.inventory[m.compartment];
        const enrichedMed = {
          compartment: m.compartment,
          qty: m.qty,
          medicineName: slotItem ? slotItem.name : (m.medicineName || `Slot ${m.compartment}`),
          color: slotItem ? slotItem.color : (m.color || '#fff')
        };
        this.system.pendingMedicines.push(enrichedMed);
      });
    }

    console.log(`[SEQUENCE] Dispensing group slots sequentially for ${dose.label || 'Dose'}`);
    this.emit('dispensingStart', {
      doseId: dose.id,
      label: dose.label || 'Medication'
    });
    this._processNextDrop();
  }

  _processNextDrop() {
    if (this.system.pendingMedicines.length === 0) {
      // finished (tray remains at last slot to prevent redundant 'parking' rotation)
      this.system.status = 'waiting_ack';
      this.setLCD(`WAITING...`, `Touch to confirm`);
      this.emit('waitingAck', { doseId: this.system.currentDoseId, timeoutSeconds: this.system.ackWindowSeconds });
      this.startAckTimer(this.system.currentDose, this.system.currentDoseId);
      return;
    }

    const med = this.system.pendingMedicines.shift();

    this.setLCD(`Comp ${med.compartment || 1}`, `Drop ${med.medicineName}`);
    const targetAngle = ((med.compartment || 1) - 1) * 60;
    this.setServo(targetAngle); // precise slot angle (0 to 300)
    this.setBuzzer(true, 1000, 'alarm');
    this.setLED(true, med.color || '#ff6600', 'blink');

    this.emit('dispensing', {
      doseId: this.system.currentDoseId,
      medicine: med.medicineName,
      color: med.color,
      scheduledTime: `${this._pad(this.system.currentDose.hour)}:${this._pad(this.system.currentDose.minute)}`
    });

    setTimeout(() => {
      this.setBuzzer(false);
      this.sensors.ir.state = 'LOW';
      this.sensors.ir.triggered = true;
      this.sensors.ir.lastTriggerTime = new Date();

      for (let i = 0; i < (med.qty || 1); i++) {
        setTimeout(() => {
          this.emit('irTriggered', { time: new Date().toISOString() });
        }, i * 300);
      }

      if (this.inventory[med.compartment]) {
        this.inventory[med.compartment].qty = Math.max(0, this.inventory[med.compartment].qty - (med.qty || 1));
      }
      this._recalcWeight();

      setTimeout(() => {
        this.sensors.ir.state = 'HIGH';
        this.sensors.ir.triggered = false;
        // Note: We don't park immediately between pills, we leave it at the drop slot to look realistic
        // Then wait 1s before processing next
        setTimeout(() => {
          this._processNextDrop();
        }, 1000);
      }, 1000);
    }, 2000);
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
    const medsNames = dose.medicines ? dose.medicines.map(m => m.medicineName).join(', ') : dose.medicineName;
    console.log(`[ALERT] Missed dose: ${medsNames}`);

    this.setBuzzer(true, 500, 'alarm');
    this.setLED(true, '#ff0000', 'pulse');
    this.setLCD(`MISSED DOSE!`, dose.label || 'Meds Missed');

    this.emit('missedDose', {
      doseId,
      medicine: medsNames,
      time: new Date().toISOString(),
      notification: `📱 SMS/Push sent: "${medsNames} missed at ${this._pad(dose.hour)}:${this._pad(dose.minute)}"`
    });

    this.logEvent('missed', medsNames, doseId, '#ff0000');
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

    this.setBuzzer(true, 2000, 'success');
    this.setLED(true, '#00ff88', 'solid');
    this.setLCD(`Pill Taken!`, 'Thank you :)');

    const group = this.system.currentDose;
    const medsNames = group.medicines ? group.medicines.map(m => m.medicineName).join(', ') : group.medicineName;

    this.logEvent('taken', medsNames, this.system.currentDoseId, '#00ff88');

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

  ingestExternalData(data) {
    if (!this.externalSourceActive) {
      console.log('[SIM] Receiving live data from ESP32. Simulation paused.');
    }
    this.externalSourceActive = true;
    this.lastExternalUpdate = Date.now();

    // Update Sensors
    if (data.temperature !== undefined) this.sensors.dht11.temperature = data.temperature;
    if (data.humidity !== undefined) this.sensors.dht11.humidity = data.humidity;
    if (data.touch !== undefined) {
      const isTouched = !!data.touch;
      this.sensors.touch.state = isTouched ? 'HIGH' : 'LOW';
      if (isTouched && this.system.status === 'waiting_ack') {
        this.handleTouch();
      }
    }
    if (data.ir !== undefined) {
      this.sensors.ir.state = data.ir ? 'HIGH' : 'LOW';
      this.sensors.ir.triggered = !data.ir; // Usually IR is active low
    }
    if (data.reed !== undefined) {
      this.sensors.reedSwitch.lidOpen = !!data.reed;
      this.sensors.reedSwitch.state = data.reed ? 'OPEN' : 'CLOSED';
    }

    // Sync status if alarm is active
    if (data.alarmActive && this.system.status === 'idle') {
      // If external says alarm is on but we are idle, trigger a generic dispense
      // to keep dashboard in sync
      this.system.status = 'dispensing';
    } else if (!data.alarmActive && this.system.status === 'dispensing') {
      // If external says alarm is off but we were dispensing, move to waiting_ack
      this.system.status = 'waiting_ack';
    }

    // Update format for RTC display
    if (data.time) {
      this.sensors.rtc.simTimeFormatted = data.time;
    }

    // Broadcast immediately
    this.emit('sensorUpdate', this.getState());
  }

  handleLidToggle(open) {
    this.sensors.reedSwitch.lidOpen = open;
    this.sensors.reedSwitch.state = open ? 'OPEN' : 'CLOSED';

    if (open) {
      this.sensors.reedSwitch.lastOpenTime = new Date();
      this.setLED(true, '#ff0000', 'blink');
      this.setLCD('LID OPEN!', 'Tamper Alert');
      this.emit('alert', { type: 'tamper', severity: 'critical', message: '⚠️ Unauthorized lid access detected!' });
      this.logEvent('tamper', 'Lid Opened', uuidv4(), '#ff0000');
    } else {
      if (this.system.status === 'idle') {
        this.setLED(false);
        this.setLCD('System Ready', `Total Pills: ${this.sensors.weight.pillCount}`);
      }
    }
  }

  manualDispense(medicineId) {
    if (this.system.status !== 'idle') return false;
    const dose = this.schedule.find(d => d.id === medicineId);
    if (dose) {
      this.triggerDispense(dose);
      return true;
    }
    return false;
  }

  setServo(angle) {
    this.actuators.servo.angle = angle;
    this.actuators.servo.position = angle === -1 ? 'PARKED' : 'DISPENSING';
    this.actuators.servo.moving = true;
    setTimeout(() => { this.actuators.servo.moving = false; }, 500);
    this.emit('actuatorUpdate', { servo: this.actuators.servo });
  }

  setBuzzer(active, frequency = 1000, pattern = 'beep') {
    this.actuators.buzzer.active = active;
    this.actuators.buzzer.frequency = frequency;
    this.actuators.buzzer.pattern = active ? pattern : 'none';
    if (!active) setTimeout(() => { this.actuators.buzzer.pattern = 'none'; }, 100);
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

  resetSystem() {
    this.system.status = 'idle';
    this.system.currentDoseId = null;
    this.system.dispensingStartTime = null;
    if (this.system.ackTimer) { clearTimeout(this.system.ackTimer); this.system.ackTimer = null; }
    this.setBuzzer(false);
    // Tray remains at its last known position
    if (!this.sensors.reedSwitch.lidOpen) {
      this.setLED(false);
      this.setLCD('System Ready', `Total Pills: ${this.sensors.weight.pillCount}`);
    }
  }

  logEvent(status, medicine, doseId, color) {
    const entry = {
      id: uuidv4(),
      doseId,
      status, // taken, missed, dispensed, tamper
      medicine,
      color,
      timestamp: new Date().toISOString(),
      simTime: `${this._pad(this.simTime.getHours())}:${this._pad(this.simTime.getMinutes())}`,
      acknowledgedAt: null,
      temperature: this.sensors.dht11.temperature.toFixed(1),
      humidity: this.sensors.dht11.humidity.toFixed(1)
    };
    this.logs.unshift(entry);
    if (this.logs.length > 200) this.logs.pop();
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

  addSchedule(data) {
    // If client sends old format, we wrap it in medicines array
    const meds = data.medicines ? data.medicines : [
      { compartment: 1, qty: 1 }
    ];
    const dose = {
      id: uuidv4(),
      label: data.label || 'Dose',
      hour: parseInt(data.hour),
      minute: parseInt(data.minute),
      enabled: true,
      medicines: meds
    };
    this.schedule.push(dose);
    return dose;
  }

  toggleFastClock(enabled) {
    this.sensors.rtc.fastClock = enabled;
    if (enabled) {
      this.simTime = new Date();
      this.simTime.setHours(7, 55, 0, 0);
    }
    return this.sensors.rtc.fastClock;
  }

  _recalcWeight() {
    let totalPills = 0;
    for (const slot in this.inventory) {
      totalPills += this.inventory[slot].qty;
    }
    this.sensors.weight.pillCount = totalPills;
    this.sensors.weight.value = totalPills * this.sensors.weight.pillWeight * 1000;
  }

  getState() {
    return {
      sensors: {
        weight: { ...this.sensors.weight, value: parseFloat(this.sensors.weight.value.toFixed(2)) },
        rtc: {
          simTime: this.simTime.toISOString(),
          simTimeFormatted: `${this._pad(this.simTime.getHours())}:${this._pad(this.simTime.getMinutes())}`,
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
        currentDoseId: this.system.currentDoseId,
        iotConnected: this.system.iotConnected,
        externalActive: this.externalSourceActive, // NEW: Bridge to UI
        wifiRSSI: Math.round(this.system.wifiRSSI),
        uptime: this.system.uptime
      },
      inventory: this.inventory,
      schedule: this.schedule,
      logs: this.logs.slice(0, 20),
      history: this.sensorHistory
    };
  }

  start() {
    this.sensorInterval = setInterval(() => this.updateSensors(), 2000);
    this._recalcWeight();
    this.setLCD('System Ready', `Total Pills: ${this.sensors.weight.pillCount}`);
    console.log('[SIM] Started');
  }

  stop() { clearInterval(this.sensorInterval); }

  _randomWalk(current, step, min, max) {
    const change = (Math.random() - 0.5) * 2 * step;
    let next = current + change;
    if (next < min) next = min + step;
    if (next > max) next = max - step;
    return next;
  }

  _pad(n) { return String(n).padStart(2, '0'); }
}

module.exports = PillDispenserSimulation;

/**
 * app.js — Main Application Logic
 * Socket.IO client + UI state management + REST API calls
 */

const SERVER = 'http://localhost:3001';
let socket;
let appState = {};
let selectedColor = '#00d4ff';
let fastClockActive = false;
let currentTab = 'dashboard';

// --- Multi-Tenant Context ---
const token = localStorage.getItem('caretaker_token');
let currentPatientId = localStorage.getItem('current_patient_id') || '1';
let patients = [];
try {
  patients = JSON.parse(localStorage.getItem('caretaker_patients')) || [];
  // Migration: Ensure old 'John Doe' session data is updated to 'Mrs. Swarna'
  patients = patients.map(p => p.name === 'John Doe' ? { ...p, name: 'Mrs. Swarna' } : p);
} catch (e) { }

// Auth Guard
if (!token && window.location.pathname !== '/login.html') {
  window.location.href = '/login.html';
}

// Global functions for UI dropdown
window.switchPatient = function (id) {
  currentPatientId = id;
  localStorage.setItem('current_patient_id', id);
  window.location.reload();
};

window.logout = function () {
  localStorage.clear();
  window.location.href = '/login.html';
};

function initPatientSelector() {
  const sel = document.getElementById('patientDropdown');
  if (!sel) return;
  sel.innerHTML = patients.map(p => `<option value="${p.id}" ${p.id === currentPatientId ? 'selected' : ''}>${p.name}</option>`).join('');
  document.getElementById('patientSelector').style.display = 'flex';
}

// ═══════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  if (!token) return; // Halt init if redirecting
  initPatientSelector();
  initCharts();
  buildPinMap();
  if (typeof DispenserViz !== 'undefined') DispenserViz.init();
  connectSocket();
  updateHeaderTime();
  setInterval(updateHeaderTime, 1000);
});

// ═══════════════════════════════════════════════════════════════
let lastSpokenText = '';
let lastSpokenAt = 0;
let speakingNow = false;

function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;

  const now = Date.now();

  // Block same sentence if triggered again within 2 seconds
  if (text === lastSpokenText && (now - lastSpokenAt) < 2000) {
    return;
  }

  // Block while already starting same speech burst
  if (speakingNow) return;

  lastSpokenText = text;
  lastSpokenAt = now;
  speakingNow = true;

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1.0;
  utterance.pitch = 1.1;

  utterance.onend = () => {
    speakingNow = false;
  };

  utterance.onerror = () => {
    speakingNow = false;
  };

  window.speechSynthesis.speak(utterance);
}

// ═══════════════════════════════════════════════════════════════
// SOCKET.IO CONNECTION
// ═══════════════════════════════════════════════════════════════
function connectSocket() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }

  socket = io(SERVER, {
    transports: ['websocket', 'polling'],
    query: { patientId: currentPatientId }
  });

  socket.on('connect', () => {
    console.log('[WS] Connected to ESP32 Simulator');
    setConnectionStatus(true);
  });

  socket.on('disconnect', () => {
    console.log('[WS] Disconnected');
    setConnectionStatus(false);
    showToast('error', '📡 Connection Lost', 'Reconnecting to IoT server...', 4000);
  });

  socket.on('init', (state) => {
    appState = state;
    renderFullState(state);
    showToast('success', '🟢 System Online', 'ESP32 Simulator connected & running', 3000);
  });

  socket.on('sensorUpdate', (state) => {
    appState = state;
    renderSensors(state.sensors);
    renderSystemStatus(state.system);
    updateCharts(state.history);
    updateAnalyticsStats(state.logs);
    updateNextDose(state.schedule, state.sensors);
    updateIOStrip(state);
  });

  socket.on('actuatorUpdate', (data) => {
    if (data.servo) renderServo(data.servo);
    if (data.buzzer) renderBuzzer(data.buzzer);
    if (data.led) renderLED(data.led);
    if (data.lcd) renderLCD(data.lcd);
  });

  socket.on('dispensing', (data) => {
    renderSystemStatus({ status: 'dispensing' });
    document.getElementById('touchBtn').classList.add('waiting');
  });

  socket.on('dispensingStart', () => {
    speak("Hello Mrs. Swarna. Please take your medicine now.");
  });

  socket.on('waitingAck', (data) => {
    renderSystemStatus({ status: 'waiting_ack' });
    document.getElementById('touchBtn').classList.add('waiting');
    startAckCountdown(data.timeoutSeconds);
    speak('All pills dispensed. Please touch the sensor to confirm you have taken your dose.');
  });

  socket.on('pillTaken', () => {
    document.getElementById('touchBtn').classList.remove('waiting');
    renderSystemStatus({ status: 'idle' });
    if (appState.logs) renderLogs(appState.logs);
    speak('Dose confirmed. Thank you!');
  });

  socket.on('missedDose', (data) => {
    document.getElementById('touchBtn').classList.remove('waiting');
    renderSystemStatus({ status: 'missed' });
    if (appState.logs) renderLogs(appState.logs);
    speak('Warning. You have missed your scheduled dose. Your caregiver has been notified.');
  });

  socket.on('irTriggered', () => {
    DispenserViz.triggerPillDrop();
    flashSensorCard('sc-ir');
  });

  socket.on('scheduleUpdate', (schedule) => {
    appState.schedule = schedule;
    renderSchedule(schedule);
    updateNextDose(schedule, appState.sensors);
  });

  socket.on('inventoryUpdate', (inventory) => {
    appState.inventory = inventory;
    renderInventory(inventory);
    updateSlotDropdowns();
  });

  socket.on('fastClockChanged', ({ enabled }) => {
    fastClockActive = enabled;
    updateFastClockBtn();
  });

  socket.on('toast', (data) => {
    showToast(data.type, data.title, data.message, data.duration);
  });

  socket.on('alert', (data) => {
    if (data.type === 'tamper') {
      document.getElementById('sc-reed').classList.add('alert-active');
      setTimeout(() => document.getElementById('sc-reed').classList.remove('alert-active'), 8000);
    }
  });
}

// ═══════════════════════════════════════════════════════════════
// RENDER FULL STATE
// ═══════════════════════════════════════════════════════════════
function renderFullState(state) {
  if (state.sensors) renderSensors(state.sensors);
  if (state.system) renderSystemStatus(state.system);
  if (state.actuators) {
    renderServo(state.actuators.servo);
    renderBuzzer(state.actuators.buzzer);
    renderLED(state.actuators.led);
    renderLCD(state.actuators.lcd);
  }
  if (state.schedule) renderSchedule(state.schedule);
  if (state.inventory) renderInventory(state.inventory);
  if (state.logs) renderLogs(state.logs);
  if (state.history) updateCharts(state.history);
  updateAnalyticsStats(state.logs || []);
  updateNextDose(state.schedule, state.sensors);
  updateIOStrip(state);
}

// ═══════════════════════════════════════════════════════════════
// SENSOR RENDERING
// ═══════════════════════════════════════════════════════════════
function renderSensors(sensors) {
  if (!sensors) return;

  // HX711 Weight
  const w = sensors.weight;
  if (w) {
    animateValue('sv-weight', w.value.toFixed(2));
    set('sv-pillcount', w.pillCount);
    const pct = Math.max(0, Math.min(100, (w.pillCount / 10) * 100));
    const bar = document.getElementById('pillBarFill');
    if (bar) {
      bar.style.width = pct + '%';
      bar.classList.toggle('low', w.pillCount <= 2);
    }
    DispenserViz.setState({ pillCount: w.pillCount });
  }

  // DS3231 RTC
  const rtc = sensors.rtc;
  if (rtc) {
    set('sv-rtc', rtc.simTimeFormatted);
    set('sv-rtcdate', rtc.simDate);
    document.getElementById('headerSimTime').textContent = rtc.simTimeFormatted;
    document.getElementById('ioSimTime').textContent = rtc.simTimeFormatted?.slice(0, 5) || '--:--';
    const fb = document.getElementById('rtcFastBadge');
    if (fb) fb.style.display = rtc.fastClock ? 'inline-flex' : 'none';
  }

  // DHT11
  const dht = sensors.dht11;
  if (dht) {
    animateValue('sv-temp', dht.temperature.toFixed(1));
    set('sv-hum', dht.humidity.toFixed(0) + '%');
    const dot = document.getElementById('sd-temp');
    if (dot) {
      dot.className = 'sensor-status-dot';
      if (dht.temperature > 30) { dot.classList.add('warn'); document.getElementById('sc-temp').classList.add('alert-active'); }
      else document.getElementById('sc-temp').classList.remove('alert-active');
    }
  }

  // IR Sensor
  const ir = sensors.ir;
  if (ir) {
    set('sv-ir', ir.state);
    set('ir-status-text', ir.triggered ? '🔴 Pill detected!' : 'No pill detected');
    const d = document.getElementById('sd-ir');
    if (d) d.className = 'sensor-status-dot' + (ir.triggered ? ' alert' : ' off');
    DispenserViz.setState({ irTriggered: ir.triggered });
  }

  // Touch Sensor
  const touch = sensors.touch;
  if (touch) {
    set('sv-touch', touch.state);
    set('touch-status-text', touch.acknowledged ? '✅ Touch confirmed!' : 'Not touched');
    const d = document.getElementById('sd-touch');
    if (d) d.className = 'sensor-status-dot' + (touch.state === 'HIGH' ? '' : ' off');
  }

  // Reed Switch
  const reed = sensors.reedSwitch;
  if (reed) {
    set('sv-reed', reed.state);
    const txt = document.getElementById('reed-status-text');
    if (txt) {
      txt.textContent = reed.lidOpen ? '⚠️ Lid is OPEN!' : 'Lid secured';
      txt.style.color = reed.lidOpen ? 'var(--red)' : 'var(--green)';
    }
    const d = document.getElementById('sd-reed');
    if (d) d.className = 'sensor-status-dot' + (reed.lidOpen ? ' alert' : '');
    const toggle = document.getElementById('lidToggle');
    if (toggle && toggle.checked !== reed.lidOpen) toggle.checked = reed.lidOpen;
  }
}

// ═══════════════════════════════════════════════════════════════
// ACTUATOR RENDERING
// ═══════════════════════════════════════════════════════════════
function renderServo(servo) {
  if (!servo) return;
  const block = document.getElementById('ab-servo');
  const val = document.getElementById('ab-servo-val');
  const needle = document.getElementById('servoNeedle');

  if (block) { block.className = 'actuator-block' + (servo.angle > 0 ? ' on servo-on' : ''); }
  if (val) val.textContent = `${servo.angle}°  ${servo.position}`;
  if (needle) {
    // Map 0° → -90deg CSS, 90° → 0deg CSS
    const cssAngle = -90 + servo.angle;
    needle.style.transform = `translateX(-50%) rotate(${cssAngle}deg)`;
  }
  DispenserViz.setState({ servoAngle: servo.angle });
}

function renderBuzzer(buzzer) {
  if (!buzzer) return;
  const block = document.getElementById('ab-buzzer');
  const val = document.getElementById('ab-buzzer-val');
  const waves = [document.getElementById('bw1'), document.getElementById('bw2'), document.getElementById('bw3')];

  if (block) block.className = 'actuator-block' + (buzzer.active ? ' on buzzer-on' : '');
  if (val) val.textContent = buzzer.active ? `${buzzer.frequency} Hz · ${buzzer.pattern}` : 'Inactive';
  waves.forEach(w => { if (w) w.className = 'buzzer-wave' + (buzzer.active ? ' active' : ''); });
  DispenserViz.setState({ buzzerActive: buzzer.active });
}

function renderLED(led) {
  if (!led) return;
  const block = document.getElementById('ab-led');
  const val = document.getElementById('ab-led-val');
  const ind = document.getElementById('ledIndicator');

  if (block) block.className = 'actuator-block' + (led.active ? ' on led-on' : '');
  if (val) val.textContent = led.active ? `ON · ${led.pattern}` : 'OFF';
  if (ind) {
    ind.className = 'led-indicator';
    if (!led.active) { ind.classList.add('off'); ind.style.background = '#2a3550'; ind.style.boxShadow = 'none'; }
    else {
      ind.style.background = led.color;
      ind.style.boxShadow = `0 0 16px ${led.color}`;
      if (led.pattern === 'blink') ind.classList.add('blink');
      else if (led.pattern === 'pulse') ind.classList.add('pulse');
    }
  }
  DispenserViz.setState({ ledActive: led.active, ledColor: led.color, ledPattern: led.pattern });
}

function renderLCD(lcd) {
  if (!lcd) return;
  const l1 = document.getElementById('lcdLine1');
  const l2 = document.getElementById('lcdLine2');
  const al = document.getElementById('ab-lcd-val');
  if (l1) l1.textContent = lcd.line1;
  if (l2) l2.textContent = lcd.line2;
  if (al) { al.textContent = lcd.line1; al.className = 'actuator-block-value active'; }
}

// ═══════════════════════════════════════════════════════════════
// SYSTEM STATUS
// ═══════════════════════════════════════════════════════════════
function renderSystemStatus(system) {
  if (!system) return;
  const bar = document.getElementById('sysStatusBar');
  const icon = document.getElementById('sysStatusIcon');
  const text = document.getElementById('sysStatusText');
  const sub = document.getElementById('sysStatusSub');
  const ioStatus = document.getElementById('ioStatus');

  const statusMap = {
    idle: { icon: '🟢', text: 'System Idle', sub: 'Awaiting next scheduled dose', cls: 'idle' },
    dispensing: { icon: '⚙️', text: 'Dispensing Pill', sub: 'Servo rotating · Pill dropping', cls: 'dispensing' },
    waiting_ack: { icon: '⏰', text: 'Waiting for Acknowledgment', sub: 'Touch sensor to confirm pill taken', cls: 'waiting_ack' },
    missed: { icon: '🚨', text: 'Dose MISSED', sub: 'Caregiver notification sent!', cls: 'missed' },
    alert: { icon: '⚠️', text: 'Alert Active', sub: 'Check dispenser immediately', cls: 'alert' }
  };

  const s = statusMap[system.status] || statusMap.idle;
  if (bar) {
    bar.className = `system-status-bar ${s.cls}`;
  }
  if (icon) icon.textContent = s.icon;
  if (text) text.textContent = s.text;
  if (sub) sub.textContent = s.sub;
  if (ioStatus) ioStatus.textContent = system.status || 'idle';

  // Real Hardware Badge Toggle
  const hwBadge = document.getElementById('hardwareStatus');
  if (hwBadge) {
    hwBadge.style.display = system.externalActive ? 'flex' : 'none';
  }

  DispenserViz.setState({ systemStatus: system.status || 'idle' });
}

// ═══════════════════════════════════════════════════════════════
// SCHEDULE RENDERING
// ═══════════════════════════════════════════════════════════════
function renderSchedule(schedule) {
  const list = document.getElementById('scheduleList');
  if (!list) return;

  if (!schedule || schedule.length === 0) {
    list.innerHTML = `<div class="empty-state"><div class="empty-state-icon">📋</div><div class="empty-state-text">No medicines scheduled yet. Add one using the form →</div></div>`;
    return;
  }

  const sorted = [...schedule].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));

  list.innerHTML = sorted.map(dose => {
    const h = String(dose.hour).padStart(2, '0');
    const m = String(dose.minute).padStart(2, '0');
    const period = dose.hour < 12 ? 'AM' : 'PM';
    const h12 = dose.hour % 12 || 12;
    const color = dose.color || 'var(--cyan)';
    return `
    <div class="dose-card" id="dose-${dose.id}">
      <div style="position:absolute;left:0;top:0;bottom:0;width:3px;background:${color};border-radius:3px 0 0 3px;"></div>
      <div class="dose-time-badge">
        <div class="dose-time-text" style="color:${color}">${h12}:${m}</div>
        <div class="dose-period">${period}</div>
      </div>
      <div class="dose-info">
        <div class="dose-name">${dose.label || dose.medicineName || 'Dose Group'}</div>
        <div class="dose-meta">
          <i class="fa-solid fa-clock" style="margin-right:4px;color:var(--text-muted)"></i>
          ${h}:${m} daily
          ${dose.enabled
            ? '<span style="margin-left:8px;color:var(--green);font-size:0.72rem;font-weight:700;">● ACTIVE</span>'
            : '<span style="margin-left:8px;color:var(--text-muted);font-size:0.72rem;">○ DISABLED</span>'}
        </div>
        <div style="margin-top:10px; display:flex; flex-wrap:wrap; gap:6px;">
          ${(dose.medicines || [{ medicineName: dose.medicineName, qty: 1, compartment: 1 }]).map(med => `
            <span style="font-size:0.73rem; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.08); padding:3px 10px; border-radius:50px; display:inline-flex; align-items:center; gap:5px;">
              <span style="width:7px;height:7px;border-radius:50%;background:${color};flex-shrink:0;"></span>
              <span style="color:var(--text-primary);font-weight:600;">${med.qty}×</span>
              <span style="color:var(--text-secondary);">${med.medicineName || 'Medicine'}</span>
              <span style="color:var(--text-muted)">· S${med.compartment || 1}</span>
            </span>
          `).join('')}
        </div>
      </div>
      <div class="dose-actions">
        <label class="toggle-switch" title="Enable/Disable">
          <input type="checkbox" ${dose.enabled ? 'checked' : ''} onchange="toggleDose('${dose.id}', this.checked)" />
          <div class="toggle-track"></div>
          <div class="toggle-thumb"></div>
        </label>
        <button class="icon-btn play" title="Manual Dispense" onclick="manualDispense('${dose.id}')"><i class="fa-solid fa-play"></i></button>
        <button class="icon-btn edit" title="Edit" onclick="openEditModal('${dose.id}')"><i class="fa-solid fa-pen"></i></button>
        <button class="icon-btn delete" title="Delete" onclick="deleteSchedule('${dose.id}')"><i class="fa-solid fa-trash"></i></button>
      </div>
    </div>`;
  }).join('');
}

// ═══════════════════════════════════════════════════════════════
// DOSE LOGS RENDERING
// ═══════════════════════════════════════════════════════════════
function renderLogs(logs) {
  const tbody = document.getElementById('logTableBody');
  if (!tbody) return;

  if (!logs || logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><div class="empty-state-icon">📋</div><div class="empty-state-text">No dose events yet.</div></div></td></tr>`;
    return;
  }

  tbody.innerHTML = logs.map(log => {
    const ts = new Date(log.timestamp).toLocaleTimeString('en-IN');
    const ack = log.acknowledgedAt ? new Date(log.acknowledgedAt).toLocaleTimeString('en-IN') : '—';
    const statusEmoji = { taken: '✅', missed: '❌', dispensed: '💊', tamper: '⚠️' };

    return `
    <tr>
      <td>
        <span class="log-status-badge ${log.status}">
          <span class="log-dot" style="background:${log.color}"></span>
          ${statusEmoji[log.status] || ''} ${log.status}
        </span>
      </td>
      <td style="font-weight:600;color:${log.color}">${log.medicine}</td>
      <td><span style="font-family:'JetBrains Mono',monospace;color:var(--cyan)">${log.simTime}</span></td>
      <td style="color:var(--text-secondary);font-size:0.8rem">${ts}</td>
      <td style="color:var(--text-muted);font-size:0.8rem">${log.temperature}°C / ${log.humidity}%</td>
      <td style="color:var(--text-secondary);font-size:0.8rem">${ack}</td>
    </tr>`;
  }).join('');
}

// ═══════════════════════════════════════════════════════════════
// ANALYTICS STATS
// ═══════════════════════════════════════════════════════════════
function updateAnalyticsStats(logs) {
  if (!logs) return;
  const taken = logs.filter(l => l.status === 'taken').length;
  const missed = logs.filter(l => l.status === 'missed').length;
  const total = taken + missed;
  const rate = total > 0 ? Math.round((taken / total) * 100) : 0;

  set('statTotal', appState.schedule ? appState.schedule.length : 0);
  set('statTaken', taken);
  set('statMissed', missed);
  set('statAdherence', total > 0 ? rate + '%' : '--%');
}

// ═══════════════════════════════════════════════════════════════
// IO STRIP UPDATE
// ═══════════════════════════════════════════════════════════════
function updateIOStrip(state) {
  if (!state) return;
  const uptime = state.system?.uptime || 0;
  const mins = Math.floor(uptime / 60), secs = uptime % 60;
  set('ioUptime', mins > 0 ? `${mins}m ${secs}s` : `${secs}s`);
  set('ioRSSI', (state.system?.wifiRSSI || '--') + ' dBm');
  set('ioPills', state.sensors?.weight?.pillCount ?? '--');

  // WiFi bars
  const rssi = state.system?.wifiRSSI || -100;
  const bars = rssi > -55 ? 4 : rssi > -65 ? 3 : rssi > -75 ? 2 : 1;
  for (let i = 1; i <= 4; i++) {
    const bar = document.getElementById('wb' + i);
    if (bar) bar.classList.toggle('active', i <= bars);
  }
}

// ═══════════════════════════════════════════════════════════════
// NEXT DOSE DISPLAY
// ═══════════════════════════════════════════════════════════════
function updateNextDose(schedule, sensors) {
  const el = document.getElementById('nextDoseInfo');
  if (!el || !schedule || !sensors) return;

  const simTime = sensors?.rtc?.simTime ? new Date(sensors.rtc.simTime) : new Date();
  const simMins = simTime.getHours() * 60 + simTime.getMinutes();

  const enabled = schedule.filter(d => d.enabled);
  if (!enabled.length) { el.innerHTML = '<span style="color:var(--text-muted)">No active schedule</span>'; return; }

  const sorted = [...enabled].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
  const next = sorted.find(d => d.hour * 60 + d.minute > simMins) || sorted[0];

  const timeStr = `${String(next.hour).padStart(2, '0')}:${String(next.minute).padStart(2, '0')}`;
  const diffMins = (next.hour * 60 + next.minute - simMins + 1440) % 1440;
  const hrs = Math.floor(diffMins / 60), mins = diffMins % 60;
  const inText = hrs > 0 ? `in ${hrs}h ${mins}m` : `in ${mins} min`;

  el.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;">
      <div style="width:10px;height:10px;border-radius:50%;background:${next.color};box-shadow:0 0 8px ${next.color};flex-shrink:0;"></div>
      <div>
        <div style="font-weight:700;color:var(--text-primary);margin-bottom:2px;">${next.label || next.medicineName || 'Dose Group'}</div>
        <div style="font-size:0.78rem;color:var(--text-secondary);">
          <span style="font-family:'JetBrains Mono',monospace;color:${next.color}">${timeStr}</span>
          · ${inText}
        </div>
      </div>
    </div>`;
}

// ═══════════════════════════════════════════════════════════════
// ACK COUNTDOWN
// ═══════════════════════════════════════════════════════════════
let ackInterval;
function startAckCountdown(seconds) {
  clearInterval(ackInterval);
  let remaining = seconds;
  const sub = document.getElementById('sysStatusSub');
  ackInterval = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(ackInterval);
    } else {
      if (sub) sub.textContent = `Touch sensor to confirm · ${remaining}s remaining`;
    }
  }, 1000);
}

// ═══════════════════════════════════════════════════════════════
// USER ACTIONS
// ═══════════════════════════════════════════════════════════════
function sendTouch() {
  if (socket) socket.emit('touchSensor');
  // Visual feedback
  const btn = document.getElementById('touchBtn');
  if (btn) {
    btn.style.transform = 'scale(0.96)';
    setTimeout(() => btn.style.transform = '', 200);
  }
}

function toggleLid(open) {
  if (socket) socket.emit('lidToggle', { open });
}

function manualDispense(medicineId) {
  if (socket) socket.emit('manualDispense', { medicineId });
}

function toggleFastClock() {
  fastClockActive = !fastClockActive;
  if (socket) socket.emit('toggleFastClock', { enabled: fastClockActive });
  updateFastClockBtn();
}

function updateFastClockBtn() {
  const btn = document.getElementById('fastClockBtn');
  if (!btn) return;
  btn.classList.toggle('active', fastClockActive);
  btn.innerHTML = `<i class="fa-solid fa-${fastClockActive ? 'pause' : 'rocket'}"></i><span>${fastClockActive ? 'Demo ON' : 'Demo Mode'}</span>`;
}

// ── Schedule Actions ─────────────────────────────────────────
function getSlotOptionsHTML() {
  if (!appState || !appState.inventory) return '<option value="1">Slot 1</option>';
  let html = '';
  for (let i = 1; i <= 6; i++) {
    const inv = appState.inventory[i];
    html += `<option value="${i}">Slot ${i} - ${inv.name} (${inv.qty} left)</option>`;
  }
  return html;
}

function updateSlotDropdowns() {
  document.querySelectorAll('.opt-slot').forEach(select => {
    const val = select.value;
    select.innerHTML = getSlotOptionsHTML();
    select.value = val;
  });
}

// ── Inventory Logic ──────────────────────────────────────────

function renderInventory(inventory) {
  const grid = document.getElementById('inventoryGrid');
  if (!grid) return;
  grid.innerHTML = '';
  for (let i = 1; i <= 6; i++) {
    const inv = inventory[i];
    const isEmpty = !inv || inv.qty === 0 || inv.name === 'Empty';
    const qty = inv ? inv.qty : 0;
    const maxQty = 60;
    const pct = Math.min(100, (qty / maxQty) * 100);
    const color = inv ? inv.color : '#94a3b8';
    const isLow = qty > 0 && qty <= 5;

    grid.innerHTML += `
      <div class="inventory-slot-card" onclick="openEditSlotModal(${i})" title="Click to edit Slot ${i}">
        <div style="position:absolute;top:0;left:0;right:0;height:3px;border-radius:${16}px ${16}px 0 0;background:${isEmpty ? 'rgba(255,255,255,0.06)' : color};"></div>
        <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:14px;">
          <div class="slot-badge" style="background:${isEmpty ? 'rgba(255,255,255,0.06)' : color + '22'};color:${isEmpty ? 'var(--text-muted)' : color};border:1px solid ${color}44;">${i}</div>
          <button class="icon-btn edit" style="width:30px;height:30px;font-size:0.75rem;" onclick="event.stopPropagation();openEditSlotModal(${i})" title="Edit">
            <i class="fa-solid fa-pen"></i>
          </button>
        </div>
        <div class="slot-name" style="color:${isEmpty ? 'var(--text-muted)' : 'var(--text-primary)'}">
          ${isEmpty && (!inv || inv.name === 'Empty') ? '<i class="fa-solid fa-ban" style="margin-right:6px;opacity:0.4"></i>Empty Slot' : (inv ? inv.name : 'Unknown')}
        </div>
        <div class="slot-qty" style="color:${isLow ? 'var(--red)' : isEmpty ? 'var(--text-muted)' : 'var(--text-secondary)'}">
          ${isEmpty ? 'No pills loaded' : `${qty} pills remaining${isLow ? ' · <strong style="color:var(--red)">Low!</strong>' : ''}`}
        </div>
        <div class="slot-pill-bar">
          <div class="slot-pill-fill" style="width:${pct}%;background:${isLow ? 'linear-gradient(90deg,var(--red),var(--amber))' : 'linear-gradient(90deg,' + color + ',var(--cyan))'}"></div>
        </div>
      </div>
    `;
  }
}

function openEditSlotModal(slotNumber) {
  document.getElementById('eSlotNum').innerText = slotNumber;
  document.getElementById('eSlotId').value = slotNumber;
  if (appState && appState.inventory && appState.inventory[slotNumber]) {
    const inv = appState.inventory[slotNumber];
    document.getElementById('eSlotName').value = inv.name;
    document.getElementById('eSlotQty').value = inv.qty;
    document.getElementById('eSlotColor').value = inv.color;
  }
  document.getElementById('editSlotModal').classList.add('open');
}

function closeEditSlotModal() {
  document.getElementById('editSlotModal').classList.remove('open');
}

function submitEditSlotForm(e) {
  e.preventDefault();
  const slot = parseInt(document.getElementById('eSlotId').value);
  const data = {
    name: document.getElementById('eSlotName').value.trim(),
    qty: parseInt(document.getElementById('eSlotQty').value),
    color: document.getElementById('eSlotColor').value
  };

  fetch(`${SERVER}/api/inventory/${slot}?patientId=${currentPatientId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })
    .then(res => {
      if (res.ok) {
        closeEditSlotModal();
      } else {
        alert('Failed to update slot');
      }
    })
    .catch(err => console.error(err));
}

function addMedicineField() {
  const container = document.getElementById('medicineListContainer');
  const div = document.createElement('div');
  div.className = 'medicine-entry';
  div.style = 'display:flex; gap:8px; margin-bottom:8px;';
  div.innerHTML = `
     <select class="form-input med-slot opt-slot" style="flex:3;" required>
       ${getSlotOptionsHTML()}
     </select>
     <input class="form-input med-qty" type="number" min="1" max="5" value="1" title="Quantity" style="flex:1;" />
     <button type="button" class="btn btn-ghost" style="padding:0 12px; color:var(--red);" onclick="this.parentElement.remove()">
       <i class="fa-solid fa-xmark"></i>
     </button>
  `;
  container.appendChild(div);
}

function submitScheduleForm(e) {
  e.preventDefault();
  const meds = Array.from(document.querySelectorAll('.medicine-entry')).map(el => ({
    qty: parseInt(el.querySelector('.med-qty').value),
    compartment: parseInt(el.querySelector('.med-slot').value)
  }));

  const body = {
    label: document.getElementById('fDoseName').value.trim(),
    hour: parseInt(document.getElementById('fHour').value),
    minute: parseInt(document.getElementById('fMinute').value),
    color: selectedColor,
    medicines: meds
  };
  fetch(`${SERVER}/api/schedule?patientId=${currentPatientId}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(r => r.json()).then(() => {
    document.getElementById('scheduleForm').reset();
    document.getElementById('medicineListContainer').innerHTML = `
        <label class="form-label">Select Medications for this Dose</label>
        <div class="medicine-entry" style="display:flex; gap:8px; margin-bottom:8px;">
           <select class="form-input med-slot opt-slot" style="flex:3;" required>
             ${getSlotOptionsHTML()}
           </select>
           <input class="form-input med-qty" type="number" min="1" max="5" value="1" title="Quantity" style="flex:1;" />
        </div>`;
    showToast('success', '✅ Dose Group Added', `${body.label} scheduled at ${String(body.hour).padStart(2, '0')}:${String(body.minute).padStart(2, '0')}`, 3000);
  }).catch(() => showToast('error', '❌ Error', 'Failed to add dose group', 3000));
}

function deleteSchedule(id) {
  fetch(`${SERVER}/api/schedule/${id}?patientId=${currentPatientId}`, { method: 'DELETE' })
    .then(() => showToast('info', '🗑️ Removed', 'Medicine removed from schedule', 2500))
    .catch(() => showToast('error', '❌ Error', 'Failed to delete', 3000));
}

function toggleDose(id, enabled) {
  fetch(`${SERVER}/api/schedule/${id}?patientId=${currentPatientId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled })
  }).catch(() => { });
}

function openEditModal(id) {
  const dose = appState.schedule?.find(d => d.id === id);
  if (!dose) return;
  document.getElementById('editId').value = id;
  document.getElementById('editMedName').value = dose.medicineName;
  document.getElementById('editHour').value = dose.hour;
  document.getElementById('editMinute').value = dose.minute;
  document.getElementById('editModal').classList.add('open');
}

function closeEditModal() { document.getElementById('editModal').classList.remove('open'); }

function submitEditForm(e) {
  e.preventDefault();
  const id = document.getElementById('editId').value;
  fetch(`${SERVER}/api/schedule/${id}?patientId=${currentPatientId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      medicineName: document.getElementById('editMedName').value,
      hour: parseInt(document.getElementById('editHour').value),
      minute: parseInt(document.getElementById('editMinute').value)
    })
  }).then(() => {
    closeEditModal();
    showToast('success', '✅ Updated', 'Medicine schedule updated', 2500);
  });
}

function selectColor(color, el) {
  selectedColor = color;
  document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('selected'));
  el.classList.add('selected');
}

// Refill Modal
function openRefillModal() { document.getElementById('refillModal').classList.add('open'); }
function closeRefillModal() { document.getElementById('refillModal').classList.remove('open'); }
function submitRefill() {
  const count = parseInt(document.getElementById('refillCount').value) || 10;
  fetch(`${SERVER}/api/sim/refill?patientId=${currentPatientId}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ count })
  }).then(() => closeRefillModal());
}

function clearLogs() {
  if (appState.logs) appState.logs = [];
  renderLogs([]);
  showToast('info', '🗑️ Logs Cleared', 'Dose history cleared', 2000);
}

// ═══════════════════════════════════════════════════════════════
// TAB NAVIGATION
// ═══════════════════════════════════════════════════════════════
function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(t => t.classList.remove('active'));
  const page = document.getElementById(`page-${tab}`);
  const navTab = document.getElementById(`tab-${tab}`);
  if (page) page.classList.add('active');
  if (navTab) navTab.classList.add('active');

  // Update charts when switching to analytics
  if (tab === 'analytics' && appState.history) {
    updateCharts(appState.history);
    updateAnalyticsStats(appState.logs || []);
  }
  if (tab === 'logs' && appState.logs) {
    renderLogs(appState.logs);
  }
}

// ═══════════════════════════════════════════════════════════════
// TOAST NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════
function showToast(type, title, message, duration = 4000) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const icons = { info: 'ℹ️', success: '✅', warning: '⚠️', error: '❌' };
  const id = 'toast-' + Date.now();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.id = id;
  el.innerHTML = `
    <div class="toast-icon">${icons[type] || 'ℹ️'}</div>
    <div style="flex:1;min-width:0;">
      <div class="toast-title">${title}</div>
      <div class="toast-msg">${message}</div>
    </div>
    <button class="toast-close" onclick="removeToast('${id}')">✕</button>
  `;
  container.appendChild(el);
  setTimeout(() => removeToast(id), duration);
}

function removeToast(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('removing');
  setTimeout(() => el.remove(), 300);
}

// ═══════════════════════════════════════════════════════════════
// UTILITY
// ═══════════════════════════════════════════════════════════════
function set(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function animateValue(id, newVal) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.textContent !== String(newVal)) {
    el.textContent = newVal;
    el.classList.add('update-flash');
    setTimeout(() => el.classList.remove('update-flash'), 400);
  }
}

function flashSensorCard(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.boxShadow = '0 0 24px rgba(245,158,11,0.5)';
  setTimeout(() => el.style.boxShadow = '', 1000);
}

function setConnectionStatus(connected) {
  const el = document.getElementById('connectionStatus');
  if (!el) return;
  if (connected) {
    el.style.background = 'rgba(0,255,163,0.08)';
    el.style.borderColor = 'rgba(0,255,163,0.22)';
    el.style.color = 'var(--green)';
    el.innerHTML = '<span class="status-dot"></span><span>IoT Server</span>';
  } else {
    el.style.background = 'rgba(255,61,90,0.08)';
    el.style.borderColor = 'rgba(255,61,90,0.22)';
    el.style.color = 'var(--red)';
    el.innerHTML = '<span class="status-dot" style="background:var(--red);box-shadow:0 0 6px var(--red)"></span><span>Offline</span>';
  }
}

function updateHeaderTime() {
  const el = document.getElementById('headerSimTime');
  if (el && !appState.sensors?.rtc) {
    const n = new Date();
    el.textContent = n.toLocaleTimeString('en-IN', { hour12: false });
  }
}

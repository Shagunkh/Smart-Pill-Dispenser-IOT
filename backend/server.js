const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const PillDispenserSimulation = require('./simulation');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'] }
});

app.use(cors());
app.use(express.json());
app.use(express.static('../frontend'));

// ─── Multi-Tenant Data Store ───────────────────────────────────────────────────

// Mock Database for Auth
const CARETAKER_DB = {
  username: 'admin',
  password: '123'
};

// Map to hold simulation logic engines per patient
const patientSimulations = {};

function getSim(patientId) {
  if (!patientSimulations[patientId]) {
    // If somehow missing in memory, boot it back up
    bootPatientSimulation(patientId);
  }
  return patientSimulations[patientId];
}

function bootPatientSimulation(patientId) {
  const sim = new PillDispenserSimulation(patientId);
  patientSimulations[patientId] = sim;
  
  // Wire up socket emitting specifically bridging to the patient's room
  sim.on('sensorUpdate', (state) => io.to(patientId).emit('sensorUpdate', state));
  sim.on('actuatorUpdate', (data) => io.to(patientId).emit('actuatorUpdate', data));
  sim.on('dispensing', (data) => {
    io.to(patientId).emit('dispensing', data);
    io.to(patientId).emit('toast', { type: 'info', title: '💊 Dispensing', message: `${data.medicine}`, duration: 4000 });
  });
  sim.on('waitingAck', (data) => {
    io.to(patientId).emit('waitingAck', data);
    io.to(patientId).emit('toast', { type: 'warning', title: '⏰ Touch to Confirm', message: `Patient needs to take pill.`, duration: data.timeoutSeconds * 1000 });
  });
  sim.on('pillTaken', (data) => {
    io.to(patientId).emit('pillTaken', data);
    io.to(patientId).emit('toast', { type: 'success', title: '✅ Pill Confirmed', message: 'Dose recorded.', duration: 3000 });
  });
  sim.on('missedDose', (data) => {
    io.to(patientId).emit('missedDose', data);
    io.to(patientId).emit('toast', { type: 'error', title: '🚨 Missed Dose', message: `Caregiver notified!`, duration: 6000 });
  });
  sim.on('irTriggered', (data) => io.to(patientId).emit('irTriggered', data));
  sim.on('alert', (data) => {
    io.to(patientId).emit('alert', data);
    io.to(patientId).emit('toast', { type: 'error', title: '⚠️ Alert', message: data.message, duration: 5000 });
  });

  sim.start();
  return sim;
}

// Pre-boot default demo patients
bootPatientSimulation('1'); // John Doe
bootPatientSimulation('2'); // Mary Smith


// ─── Socket.IO Real-Time Events ──────────────────────────────────────────────
io.on('connection', (socket) => {
  const patientId = socket.handshake.query.patientId || '1';
  socket.join(patientId);
  console.log(`[WS] Client joined patient room: ${patientId} (Socket: ${socket.id})`);

  const sim = getSim(patientId);
  socket.emit('init', sim.getState());

  socket.on('touchSensor', () => {
    if (!getSim(patientId).handleTouch()) {
      socket.emit('error', { message: 'No active dose waiting' });
    }
  });
  socket.on('lidToggle', ({ open }) => getSim(patientId).handleLidToggle(open));
  socket.on('manualDispense', ({ medicineId }) => {
    if (!getSim(patientId).manualDispense(medicineId)) {
      socket.emit('error', { message: 'System busy or medicine not found' });
    }
  });
  socket.on('toggleFastClock', ({ enabled }) => {
    const state = getSim(patientId).toggleFastClock(enabled);
    io.to(patientId).emit('fastClockChanged', { enabled: state });
  });
});

// ─── REST Auth API ────────────────────────────────────────────────────────────

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  if (username === CARETAKER_DB.username && password === CARETAKER_DB.password) {
    res.json({
      success: true,
      token: 'mock-jwt-token-12345',
      patients: [
        { id: '1', name: 'John Doe', location: 'Room 201' },
        { id: '2', name: 'Mary Smith', location: 'Room 305' }
      ]
    });
  } else {
    res.status(401).json({ success: false, error: 'Invalid credentials' });
  }
});

// ─── REST Standard API (Multi-Tenant) ─────────────────────────────────────────

// Helper middleware to grab the target simulation object
function getPatientContext(req, res, next) {
  const patientId = req.query.patientId || '1';
  req.sim = getSim(patientId);
  req.patientId = patientId;
  next();
}

app.use('/api', getPatientContext);

app.get('/api/state', (req, res) => res.json(req.sim.getState()));
app.get('/api/schedule', (req, res) => res.json(req.sim.schedule));
app.post('/api/schedule', (req, res) => {
  const { medicineName, hour, minute, color } = req.body;
  const dose = req.sim.addSchedule(medicineName, hour, minute, color);
  io.to(req.patientId).emit('scheduleUpdate', req.sim.schedule);
  res.status(201).json(dose);
});
app.put('/api/schedule/:id', (req, res) => {
  const updated = req.sim.updateSchedule(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Schedule not found' });
  io.to(req.patientId).emit('scheduleUpdate', req.sim.schedule);
  res.json(updated);
});
app.delete('/api/schedule/:id', (req, res) => {
  if (!req.sim.deleteSchedule(req.params.id)) return res.status(404).json({ error: 'Schedule not found' });
  io.to(req.patientId).emit('scheduleUpdate', req.sim.schedule);
  res.json({ success: true });
});
app.get('/api/logs', (req, res) => res.json(req.sim.logs));
app.get('/api/sensors', (req, res) => res.json(req.sim.getState().sensors));

app.post('/api/sim/touch', (req, res) => res.json({ success: req.sim.handleTouch() }));
app.post('/api/sim/lid', (req, res) => {
  req.sim.handleLidToggle(req.body.open);
  res.json({ state: req.sim.sensors.reedSwitch.state });
});
app.post('/api/sim/dispense', (req, res) => res.json({ success: req.sim.manualDispense(req.body.medicineId) }));
app.post('/api/sim/fastclock', (req, res) => {
  const state = req.sim.toggleFastClock(req.body.enabled);
  io.to(req.patientId).emit('fastClockChanged', { enabled: state });
  res.json({ fastClock: state });
});
app.post('/api/sim/refill', (req, res) => {
  req.sim.sensors.weight.pillCount = parseInt(req.body.count) || 10;
  req.sim.sensors.weight.value = req.sim.sensors.weight.pillCount * req.sim.sensors.weight.pillWeight * 1000;
  io.to(req.patientId).emit('toast', { type: 'success', title: '💊 Refilled', message: 'Loaded pills', duration: 3000 });
  res.json({ pillCount: req.sim.sensors.weight.pillCount });
});

// ─── Start Server ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`\n╔══════════════════════════════════════════════╗`);
  console.log(`║   Smart Pill Dispenser - Multi-Tenant Mode   ║`);
  console.log(`║   Server running on http://localhost:${PORT}      ║`);
  console.log(`╚══════════════════════════════════════════════╝\n`);
});

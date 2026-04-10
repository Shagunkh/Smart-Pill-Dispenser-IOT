# 💊 Smart Pill Dispenser — IoT Dashboard

<div align="center">

![Smart Pill Dispenser](https://img.shields.io/badge/IoT-Smart%20Pill%20Dispenser-00d4ff?style=for-the-badge&logo=arduino&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4.6-010101?style=for-the-badge&logo=socket.io&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.18-000000?style=for-the-badge&logo=express&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)

**A real-time, multi-patient IoT pill dispenser simulation system with a futuristic web dashboard.**  
Simulates an ESP32-based smart dispenser complete with sensors, actuators, scheduling, and caregiver monitoring.

</div>

---

## 📋 Table of Contents

- [Overview](#-overview)
- [Features](#-features)
- [System Architecture](#-system-architecture)
- [Tech Stack](#-tech-stack)
- [Hardware Simulation](#-hardware-simulation)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [API Reference](#-api-reference)
- [WebSocket Events](#-websocket-events)
- [Dashboard Walkthrough](#-dashboard-walkthrough)
- [Multi-Patient Mode](#-multi-patient-mode)
- [Demo Mode](#-demo-mode)
- [Screenshots](#-screenshots)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🔭 Overview

The **Smart Pill Dispenser** is an IoT-based medication management system targeting elderly patients and caregivers. The system simulates a physical ESP32 microcontroller-based dispenser with:

- **Automated pill dispensing** on a configurable daily schedule
- **Real-time sensor telemetry** (weight, temperature, humidity, IR, touch, reed switch)
- **Caregiver notification** on missed doses
- **Multi-patient support** — a single caregiver can monitor multiple patients simultaneously
- **Live WebSocket dashboard** — see all sensor values update in real-time

> This project is a full-stack simulation — the backend faithfully emulates what an ESP32 would do in the real world, making it a perfect prototype or academic demonstration system.

---

## ✨ Features

### 🩺 Patient Management
- **Multi-tenant architecture** — independent simulation engine per patient
- **Login-protected caregiver dashboard** with patient switcher
- Pre-configured demo patients: *Mrs. Swarna (Room 201)* and *Mary Smith (Room 305)*

### 📅 Medication Scheduling
- Add, edit, and delete medicines with custom dose times and color tags
- Enable/disable individual doses without deleting them
- **Manual dispense** override for any scheduled medicine
- Visual "Next Dose" countdown display

### 🔬 Real-Time Sensor Monitoring
| Sensor | IC / Component | What It Tracks |
|---|---|---|
| **Weight** | HX711 Load Cell | Pill count & total pill weight |
| **Temperature & Humidity** | DHT11 | Ambient conditions around dispenser |
| **IR Sensor** | GP2Y0A | Detects pill falling into tray |
| **Touch Sensor** | TTP223 | Patient acknowledgment of dose |
| **Reed Switch** | Magnetic | Lid open/tamper detection |
| **RTC** | DS3231 | Simulated real-time clock |

### ⚙️ Actuator Control
- **Servo Motor** — rotates to dispense pill (0° → 90° sweep)
- **Buzzer** — audible alert on dispensing / missed dose (configurable frequency & pattern)
- **LED** — visual status indicator (solid/blink/pulse with color)
- **LCD Display** — 2-line display showing status messages

### 📊 Analytics & Logs
- **Dose history table** — timestamps, medicine, simulated time, temperature/humidity at time of dose, acknowledgment time
- **Adherence rate** — taken vs. missed stats with percentage
- **Interactive charts** (Chart.js) — temperature history, humidity trends, weight/pill count over time

### 🔔 Toast Notification System
- Real-time in-app notifications for dispensing, pill confirmed, missed dose, tamper alerts
- Color-coded by severity (info / success / warning / error)

### ⚡ Fast Clock / Demo Mode
- Speed up simulated time to trigger scheduled doses quickly for presentations and demos
- Toggle on/off from the dashboard header

---

## 🏗 System Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      Browser Client                      │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌────────┐  │
│  │  app.js  │  │charts.js │  │  sim.js  │  │login.js│  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └───┬────┘  │
│       └─────────────┴──────────────┴─────────────┘       │
│                     Socket.IO Client                      │
└───────────────────────┬─────────────────────────────────┘
                        │ WebSocket + REST
┌───────────────────────▼─────────────────────────────────┐
│                   Node.js Backend (server.js)            │
│                                                          │
│  ┌─────────────┐   ┌───────────────────────────────┐    │
│  │  Express.js  │   │      Socket.IO Server          │    │
│  │  REST API    │   │  Rooms: patientId-based        │    │
│  └──────┬───────┘   └───────────────────────────────┘    │
│         │                                                  │
│  ┌──────▼──────────────────────────────────────────────┐  │
│  │              PillDispenserSimulation (per patient)   │  │
│  │   • Sensor simulation (DHT11, HX711, IR, RTC...)    │  │
│  │   • Dose scheduler (time-based triggers)             │  │
│  │   • Actuator state machine (servo, buzzer, LED, LCD) │  │
│  │   • Event emitter → Socket.IO rooms                  │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Vanilla HTML5, CSS3, JavaScript (ES6+) |
| **3D Visualization** | Three.js (WebGL dispenser model) |
| **Charts** | Chart.js |
| **Real-Time Communication** | Socket.IO 4.x |
| **Backend Runtime** | Node.js 18+ |
| **HTTP Server** | Express.js 4 |
| **Dev Server** | Nodemon |
| **ID Generation** | UUID v9 |
| **Fonts** | JetBrains Mono, Inter (Google Fonts) |
| **Icons** | Font Awesome 6 |

---

## 🔌 Hardware Simulation

The backend `simulation.js` emulates the following ESP32 circuit:

```
ESP32
 ├── GPIO 4  → DHT11 (Temperature & Humidity)
 ├── GPIO 34 → HX711 DATA  (Load Cell Weight)
 ├── GPIO 35 → HX711 CLK
 ├── GPIO 5  → IR Sensor (GP2Y0A)
 ├── GPIO 2  → TTP223 Touch Sensor
 ├── GPIO 15 → Reed Switch (Lid Tamper)
 ├── GPIO 18 → Servo Motor (SG90)
 ├── GPIO 19 → Buzzer (Active)
 ├── GPIO 21 → LED Indicator
 ├── I2C     → DS3231 RTC  (SDA: GPIO 21, SCL: GPIO 22)
 └── I2C     → LCD 16x2    (Address: 0x27)
```

**Simulation behaviors:**
- Sensor values fluctuate with realistic noise (±0.5°C temp, ±2% humidity)
- WiFi RSSI simulated between -45 and -80 dBm
- Weight decreases by pill weight (3.2g) on each dispense
- Low pill count alert fires when ≤ 2 pills remain

---

## 📂 Project Structure

```
smart-pill-dispenser/
│
├── backend/
│   ├── server.js          # Express + Socket.IO server, REST API, multi-tenant boot
│   ├── simulation.js      # Core ESP32 simulation engine (EventEmitter-based)
│   ├── package.json       # Node.js dependencies
│   └── node_modules/
│
└── frontend/
    ├── index.html         # Main dashboard (protected, requires login)
    ├── login.html         # Caregiver login page
    │
    ├── css/
    │   ├── style.css      # Full dark-theme design system + component styles
    │   └── login.css      # Login page styles
    │
    └── js/
        ├── app.js         # Main application logic, Socket.IO client, UI rendering
        ├── simulation.js  # 3D WebGL dispenser visualization (Three.js)
        ├── charts.js      # Chart.js analytics graphs
        └── login.js       # Authentication flow
```

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) v18 or higher
- npm (comes with Node.js)
- A modern browser (Chrome / Edge / Firefox)

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/Shagunkh/Smart-Pill-Dispenser-IOT.git
cd Smart-Pill-Dispenser-IOT

# 2. Install backend dependencies
cd backend
npm install
```

### Running the Application

```bash
# Start the backend server (from the /backend directory)
npm start
# OR with auto-reload during development:
npm run dev
```

The server will start on **http://localhost:3001**

Open your browser and navigate to:
```
http://localhost:3001/login.html
```

### Default Login Credentials

| Field | Value |
|---|---|
| **Username** | `admin` |
| **Password** | `123` |

> ⚠️ These are demo credentials for simulation purposes only.

---

## 📡 API Reference

All REST endpoints support a `?patientId=<id>` query parameter for multi-tenant routing.

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/login` | Caregiver login. Body: `{ username, password }` |

### State & Sensors

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/state` | Full simulation state snapshot |
| `GET` | `/api/sensors` | Current sensor readings only |
| `GET` | `/api/logs` | Dose history log array |

### Schedule Management

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/schedule` | Get all scheduled doses |
| `POST` | `/api/schedule` | Add a new dose. Body: `{ medicineName, hour, minute, color }` |
| `PUT` | `/api/schedule/:id` | Edit a dose (name, time, enabled state) |
| `DELETE` | `/api/schedule/:id` | Remove a dose |

### Simulation Controls

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/sim/touch` | Simulate patient touch (pill acknowledgment) |
| `POST` | `/api/sim/lid` | Toggle lid. Body: `{ open: true/false }` |
| `POST` | `/api/sim/dispense` | Manual dispense. Body: `{ medicineId }` |
| `POST` | `/api/sim/fastclock` | Toggle demo speed. Body: `{ enabled: true/false }` |
| `POST` | `/api/sim/refill` | Refill pills. Body: `{ count: 10 }` |

---

## 🔄 WebSocket Events

Connect to the server with Socket.IO and pass `patientId` as a query param:

```js
const socket = io('http://localhost:3001', {
  query: { patientId: '1' }
});
```

### Events Received from Server

| Event | Payload | Description |
|---|---|---|
| `init` | Full state object | Sent on first connection |
| `sensorUpdate` | State object | Periodic sensor tick (~1s) |
| `actuatorUpdate` | `{ servo, buzzer, led, lcd }` | Actuator state change |
| `dispensingStart` | `{ doseId, label }` | Dose group dispensing sequence initialized |
| `dispensing` | `{ medicine, ... }` | Pill dispensing started |
| `waitingAck` | `{ timeoutSeconds }` | Waiting for patient touch |
| `pillTaken` | `{ ... }` | Touch confirmed, dose recorded |
| `missedDose` | `{ ... }` | Timeout expired, dose missed |
| `irTriggered` | `{ ... }` | IR sensor detected pill drop |
| `scheduleUpdate` | Schedule array | Schedule was modified |
| `fastClockChanged` | `{ enabled }` | Demo clock toggled |
| `toast` | `{ type, title, message, duration }` | Notification for UI |
| `alert` | `{ type, message }` | System alert (e.g., tamper) |

### Events Sent to Server

| Event | Payload | Description |
|---|---|---|
| `touchSensor` | — | Patient presses touch sensor |
| `lidToggle` | `{ open }` | Lid open/close simulation |
| `manualDispense` | `{ medicineId }` | Force-dispense a dose |
| `toggleFastClock` | `{ enabled }` | Toggle demo speed mode |

---

## 🖥 Dashboard Walkthrough

### 1. Login Page
Secure login for caregivers. On successful login, patient list is returned and stored in `localStorage`.

### 2. Dashboard Tab
- **System Status Bar** — real-time status (Idle / Dispensing / Waiting Ack / Missed / Alert)
- **Sensor Cards** — live readings for all 6 sensors with status indicators
- **Actuator Panel** — servo angle gauge, buzzer waves, LED indicator, LCD display
- **Next Dose Info** — which medicine is due next and in how long
- **IO Status Strip** — uptime, WiFi signal strength, pill count, simulated time

### 3. Schedule Tab
- Add new medicines with name, hour, minute, and color
- Toggle doses on/off, manually trigger dispense, edit or delete
- Sorted chronologically

### 4. Analytics Tab
- **Charts**: Temperature over time, humidity history, pill count & weight over time
- **Stats**: Total medicines, doses taken, doses missed, adherence rate %

### 5. Logs Tab
- Full dose event history table
- Columns: Status, Medicine, Sim Time, Real Time, Env (Temp/Humidity), Acknowledged At

### 6. Simulation Tab
- Interactive **3D WebGL model** of the dispenser (Three.js)
- Servo rotates, pills visually drop on dispense, LED color changes live

---

## 👥 Multi-Patient Mode

The system supports multiple concurrent patient simulations:

```
Caregiver logs in → receives patient list → selects patient
                                                    ↓
                              Socket connects to room: patientId
                              All events are isolated per patient
```

- Patient `1` — Mrs. Swarna, Room 201
- Patient `2` — Mary Smith, Room 305

Switch patients using the dropdown in the dashboard header. Each patient has a completely independent simulation engine, schedule, and dose history.

---

## ⚡ Demo Mode

**Fast Clock** accelerates simulated time so you can see dispensing cycles without waiting real hours:

1. Click the **🚀 Demo Mode** button in the header
2. Simulated time fast-forwards, triggering scheduled doses
3. Watch the full cycle: Dispensing → Wait for Touch → Pill Taken / Missed
4. Click **⏸ Demo ON** to stop

---

## 🤝 Contributing

Contributions are welcome! Please follow these steps:

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'Add my feature'`
4. Push to the branch: `git push origin feature/my-feature`
5. Open a Pull Request

---

## 📜 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

<div align="center">

Made with ❤️ for IoT & Healthcare Innovation  
**Smart Pill Dispenser** — Keeping patients on track, one pill at a time 💊

</div>

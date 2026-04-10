/**
 * simulation.js — Canvas-based ESP32 Dispenser Visualizer
 * Ultra-Realistic CAD Schematic & Logic Diagram (Top + Cross-Section)
 */

const DispenserViz = (() => {
  let canvas, ctx;
  let state = {
    servoAngle: 0,
    ledActive: false,
    ledColor: '#00ff88',
    ledPattern: 'none',
    buzzerActive: false,
    systemStatus: 'idle',
    pillCount: 20,
    irTriggered: false,
    pillDropping: false,
    pillDropY: 0,
    lidOpen: false
  };

  let ledBlinkState = true;
  let animFrame;
  let pillDropAnim = null;
  let targetRotation = 0;
  let currentRotation = 0;
  let tick = 0;
  
  let compartmentPills = [];
  const TOTAL_COMPARTMENTS = 6;

  function init() {
    canvas = document.getElementById('dispenser-canvas');
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const baseW = 600;
    const baseH = 380;

    canvas.width = (rect.width || baseW) * dpr;
    canvas.height = (rect.height || baseH) * dpr;
    ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    canvas.style.maxWidth = '600px';

    generatePills();
    startAnimation();
  }

  function generatePills() {
    compartmentPills = [];
    let unassignedPills = state.pillCount;
    for (let c = 0; c < TOTAL_COMPARTMENTS; c++) {
      let slotPills = [];
      if (c !== 0 && unassignedPills > 0) {
        let pCount = Math.min(5, unassignedPills);
        unassignedPills -= pCount;
        for (let i = 0; i < pCount; i++) {
          slotPills.push({
            r: 30 + Math.random() * 20,
            theta: (Math.random() - 0.5) * (Math.PI / TOTAL_COMPARTMENTS * 0.7),
            color: pCount === 1 ? '#ff4757' : (Math.random() > 0.5 ? '#00d4ff' : '#ffffff'),
            rot: Math.random() * Math.PI,
            cx: (Math.random() - 0.5) * 20,
            cy: 5 + Math.random() * 12
          });
        }
      }
      compartmentPills.push(slotPills);
    }
  }

  function setState(newState) {
    const oldPillCount = state.pillCount;
    const oldServoAngle = state.servoAngle;
    Object.assign(state, newState);
    
    if (newState.servoAngle !== undefined && oldServoAngle !== newState.servoAngle) {
       if (newState.servoAngle >= 0) {
         // The dispensing hole is at 90 degrees (6 o'clock bottom).
         // The center of Slot c (where servoAngle = c*60) inherently rests at (c*60 - 60) degrees.
         // Therefore, to rotate Slot c to 90 degrees: targetRot = 90 - (servoAngle - 60) = 150 - servoAngle.
         targetRotation = (150 - newState.servoAngle) * Math.PI / 180;
       } else {
         // If servoAngle is -1 (parked), align a divider exactly over the bottom hole
         // Dividers rest at (c*60 - 90). For c=0, divider is at -90. To move to 90, rotate by 180.
         targetRotation = Math.PI;
       }
    }

    if (newState.pillCount !== undefined && newState.pillCount !== oldPillCount) {
      if (newState.pillCount > oldPillCount) generatePills();
    }
  }

  function triggerPillDrop() {
    state.pillDropping = true;
    state.pillDropY = 0;
    pillDropAnim = { y: -0.2, vy: 0.02, rot: Math.random(), opacity: 1 };
  }

  function updateStateLoops() {
    tick++;
    if (state.ledPattern === 'blink' && tick % 15 === 0) {
      ledBlinkState = !ledBlinkState;
    } else if (state.ledPattern === 'pulse') {
      ledBlinkState = (Math.sin(tick * 0.1) + 1) / 2 > 0.5;
    } else if (state.ledPattern === 'solid') {
      ledBlinkState = true;
    } else if (state.ledPattern === 'none') {
      ledBlinkState = false;
    }
    currentRotation += (targetRotation - currentRotation) * 0.1;
    
    if (pillDropAnim) {
      pillDropAnim.vy += 0.008; // gravity
      pillDropAnim.y += pillDropAnim.vy;
      pillDropAnim.rot += 0.1;
      if (pillDropAnim.y > 1.8) {
        pillDropAnim = null;
        state.pillDropping = false;
      }
    }
  }

  function draw() {
    const W = parseFloat(canvas.clientWidth || 600);
    const H = parseFloat(canvas.clientHeight || 380);
    
    ctx.save();
    const scaleFactor = W / 600; 
    ctx.scale(scaleFactor, scaleFactor);
    const wLogic = 600;
    const hLogic = H / scaleFactor;

    // Rich CAD Blueprint Background
    ctx.clearRect(0, 0, wLogic, hLogic);
    ctx.fillStyle = '#060b13';
    ctx.fillRect(0, 0, wLogic, hLogic);

    // Draw Blueprint Grid
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for(let x = 0; x < wLogic; x += 20) { ctx.moveTo(x, 0); ctx.lineTo(x, hLogic); }
    for(let y = 0; y < hLogic; y += 20) { ctx.moveTo(0, y); ctx.lineTo(wLogic, y); }
    ctx.stroke();

    updateStateLoops();

    // Split planes
    drawTopView(150, hLogic / 2 - 10);
    
    // Tech Divider
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(300, 30); ctx.lineTo(300, hLogic - 30); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(0, 212, 255, 0.5)';
    ctx.font = '6px JetBrains Mono';
    ctx.fillText('AXIAL CUT', 300, 25);

    drawFrontView(450, hLogic / 2 - 10);

    ctx.restore();
  }

  // ══════════════════════════════════════════════════════════════
  //                     TOP VIEW (PLAN)
  // ══════════════════════════════════════════════════════════════
  function drawTopView(cx, cy) {
    // Label
    ctx.fillStyle = '#00d4ff';
    ctx.font = 'bold 11px JetBrains Mono';
    ctx.textAlign = 'center';
    ctx.fillText('TOP SCHEMATIC', cx, 20);

    // Dispenser Base Housing
    drawHousingTop(cx, cy);

    // Dispensing Hole (6 o'clock)
    const holeY = cy + 65;
    ctx.beginPath(); ctx.arc(cx, holeY, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#020408'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#1e293b'; ctx.stroke();

    // Rotary Disk
    drawDiskTop(cx, cy);

    // Lid & Magnet
    drawLidTop(cx, cy);

    // Data Connections / Logic Lines
    drawTopLogicLines(cx, cy, holeY);
  }

  function drawHousingTop(cx, cy) {
    const W = 220, H = 270;
    roundRect(ctx, cx - W/2, cy - 130, W, H, 15, 
      'rgba(11, 18, 30, 0.85)', 'rgba(0, 212, 255, 0.2)', 1.5);
    // Inner bevel
    roundRect(ctx, cx - W/2 + 5, cy - 125, W - 10, H - 10, 10, 
      null, 'rgba(0, 212, 255, 0.08)', 1);

    // Output panel at bottom
    roundRect(ctx, cx - 60, cy + 105, 120, 25, 4, '#000000', '#1e293b', 1);
  }

  function drawDiskTop(cx, cy) {
    const radius = 90;
    ctx.save(); ctx.translate(cx, cy);
    
    // Rotational Track Glow
    ctx.beginPath(); ctx.arc(0, 0, radius + 8, 0, Math.PI*2);
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.05)';
    ctx.lineWidth = 16; ctx.stroke();
    
    // Disk Base
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a'; ctx.fill();
    ctx.strokeStyle = '#00d4ff'; ctx.lineWidth = 1.5; ctx.stroke();

    ctx.rotate(currentRotation);

    // Dividers
    const slotHalfWidth = Math.PI / TOTAL_COMPARTMENTS;
    for (let c = 0; c < TOTAL_COMPARTMENTS; c++) {
      const angle = (c * (Math.PI * 2)) / TOTAL_COMPARTMENTS;
      
      // Draw Divider Line
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle - Math.PI/2)*radius, Math.sin(angle - Math.PI/2)*radius);
      ctx.stroke();

      // Draw Center-aligned content (Labels & Pills)
      ctx.save();
      ctx.rotate(angle + slotHalfWidth); // Move to middle of the slot
      
      // Slot Label
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = 'bold 9px JetBrains Mono'; ctx.textAlign = 'center';
      ctx.fillText(`SLOT ${c+1}`, 0, -radius + 18);

      // Pills in this slot
      const pills = compartmentPills[c] || [];
      pills.forEach(p => {
        ctx.save();
        // The p.theta is relative to the slot center now for easier management
        // but we'll stick to their individual coordinate logic
        const px = Math.cos(p.theta - Math.PI/2) * p.r;
        const py = Math.sin(p.theta - Math.PI/2) * p.r;
        ctx.translate(px, py); ctx.rotate(p.rot);
        drawRealisticPill(ctx, 0, 0, 14, 6, p.color);
        ctx.restore();
      });
      ctx.restore();
    }
    ctx.restore();
    
    // Servo Hub (SG90 realistic top)
    ctx.save(); ctx.translate(cx, cy);
    // Gear teeth
    ctx.fillStyle = '#fff';
    for(let i=0; i<12; i++){
       ctx.rotate(Math.PI/6);
       ctx.fillRect(-1.5, -12, 3, 4);
    }
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI*2); ctx.fillStyle = '#1e40af'; ctx.fill(); // servo blue
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI*2); ctx.fillStyle = '#cbd5e1'; ctx.fill(); // white hub
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0,0, 2, 0, Math.PI*2); ctx.fill(); // screw
    ctx.restore();
  }

  function drawLidTop(cx, cy) {
    const radius = 95;
    ctx.save(); ctx.translate(cx, cy);
    
    if (state.lidOpen) {
      ctx.translate(15, -20);
      ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(255, 71, 87, 0.1)'; ctx.strokeStyle = 'rgba(255, 71, 87, 0.8)';
    } else {
      ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)'; ctx.strokeStyle = 'rgba(0, 212, 255, 0.4)';
    }
    ctx.fill(); ctx.lineWidth = 2; ctx.stroke();

    // Magnet (Left Edge)
    ctx.fillStyle = '#e2e8f0';
    ctx.shadowColor = '#000'; ctx.shadowBlur = 5;
    roundRect(ctx, -radius-2, -5, 6, 10, 1, '#e2e8f0', '#64748b', 1);
    ctx.shadowBlur = 0;
    ctx.restore();

    // Reed Switch Sensor (Base Edge Left)
    const rx = cx - radius;
    const ry = cy;
    roundRect(ctx, rx - 10, ry - 6, 10, 12, 2, '#0f172a', '#334155', 1);
    ctx.fillStyle = state.lidOpen ? '#ff4757' : '#00ff88';
    ctx.beginPath(); ctx.arc(rx - 5, ry, 2, 0, Math.PI*2); ctx.fill();
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0;
  }

  function drawTopLogicLines(cx, cy, holeY) {
    const textCol = '#8b5cf6';
    const lineCol = 'rgba(139, 92, 246, 0.6)';

    // IR Sensor at Hole
    roundRect(ctx, cx + 22, holeY - 10, 22, 20, 2, '#000', '#334155', 1.5);
    ctx.beginPath(); ctx.arc(cx + 28, holeY, 3, 0, Math.PI*2); ctx.fillStyle = '#3b82f6'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 38, holeY, 3, 0, Math.PI*2); ctx.fillStyle = '#0f172a'; ctx.fill();
    
    if (state.irTriggered) {
      ctx.beginPath(); ctx.moveTo(cx + 22, holeY); ctx.lineTo(cx, holeY);
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ef4444'; ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(cx + 38, holeY, 4, 0, Math.PI*2); ctx.fill(); ctx.shadowBlur = 0;
    }

    // Logic Annotations
    drawAnnotation(cx - 95, cy, cx - 115, cy, "REED_SW\n(GPIO 19)");
    drawAnnotation(cx + 28, holeY + 10, cx + 50, holeY + 25, "IR SENSOR\n(GPIO 18)");
    
    // Front Panel Elements
    const by = cy + 117;
    // LCD
    roundRect(ctx, cx - 35, by - 8, 70, 16, 2, '#0f172a', '#1e293b', 1.5);
    ctx.fillStyle = '#00ff88'; ctx.font = 'bold 8px JetBrains Mono'; ctx.textAlign = 'center';
    ctx.fillText(state.systemStatus === 'idle' ? 'READY' : state.systemStatus.toUpperCase(), cx, by + 3);
    
    // Touch
    ctx.beginPath(); ctx.arc(cx + 70, by, 10, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(124, 58, 237, 0.2)'; ctx.fill(); ctx.strokeStyle = '#7c3aed'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + 70, by, 4, 0, Math.PI*2); ctx.fillStyle = state.systemStatus === 'waiting_ack' ? '#7c3aed' : '#334155'; ctx.fill();
    drawAnnotation(cx + 70, by - 10, cx + 90, by - 25, "TTP223 TOUCH\n(GPIO 13)");

    const lx = cx - 75;
    drawLEDComponent(lx + 20, by, ledBlinkState && state.ledActive, state.ledColor);
    drawBuzzerComponent(lx, by, state.buzzerActive);
  }

  // ══════════════════════════════════════════════════════════════
  //                     FRONT VIEW (CROSS SEQ)
  // ══════════════════════════════════════════════════════════════
  function drawFrontView(cx, cy) {
    ctx.fillStyle = '#00d4ff';
    ctx.font = 'bold 11px JetBrains Mono';
    ctx.textAlign = 'center';
    ctx.fillText('CROSS-SECTION & LOGIC FLOW', cx, 20);

    const W = 220;
    const diskR = 90;
    const baseY = cy + 10; 
    const groundY = baseY + 120;
    const diskY = baseY - 25;

    // Load Cell Strain Gauge Beam (HX711) - Base under the pill container
    ctx.fillStyle = '#64748b'; // Aluminum block
    roundRect(ctx, cx - 65, baseY - 12, 130, 12, 2, '#64748b', '#334155', 1);
    ctx.fillStyle = '#0f172a'; // Holes in the strain gauge
    ctx.beginPath(); ctx.arc(cx - 45, baseY - 6, 3, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 45, baseY - 6, 3, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 7px Inter'; ctx.fillText('HX711 LOAD CELL', cx - 85, baseY - 4);

    // Electronics Base Shell
    const gradBase = ctx.createLinearGradient(0, baseY, 0, groundY);
    gradBase.addColorStop(0, '#111827'); gradBase.addColorStop(1, '#020617');
    roundRect(ctx, cx - W/2, baseY, W, groundY - baseY, 6, gradBase, '#00d4ff', 1.5);

    // ESP32 Rendering inside
    const espX = cx - 75;
    const espY = baseY + 45;
    roundRect(ctx, espX, espY, 40, 50, 4, '#1e293b', '#64748b', 1);
    // Silver RF shield
    roundRect(ctx, espX + 4, espY + 4, 32, 28, 2, '#cbd5e1', '#94a3b8', 1);
    // Antenna trace
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(espX+10, espY+8); ctx.lineTo(espX+15, espY+8); ctx.lineTo(espX+15, espY+12); ctx.lineTo(espX+30, espY+12); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 6px Inter'; ctx.fillText('ESP32 WROOM', espX + 20, espY + 40);

    // DHT11 - Sidewall mount under pill tray
    const dhtX = cx + 65;
    const dhtY = baseY + 5;
    roundRect(ctx, dhtX, dhtY, 20, 25, 2, '#0ea5e9', '#0284c7', 1);
    ctx.fillStyle = '#000';
    ctx.fillRect(dhtX + 4, dhtY + 4, 12, 1.5);
    ctx.fillRect(dhtX + 4, dhtY + 8, 12, 1.5);
    ctx.fillRect(dhtX + 4, dhtY + 12, 12, 1.5);
    ctx.fillStyle = '#fff'; ctx.font = '5px Inter'; ctx.fillText('DHT11', dhtX + 10, dhtY + 20);

    // Gravity Drop Chute
    const holeW = 40;
    // Chute Background
    ctx.fillStyle = '#000';
    ctx.fillRect(cx - holeW/2, baseY - 12, holeW, groundY - baseY + 12);
    // Chute walls
    ctx.strokeStyle = '#00d4ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - holeW/2, baseY - 12); ctx.lineTo(cx - holeW/2, groundY);
    ctx.moveTo(cx + holeW/2, baseY - 12); ctx.lineTo(cx + holeW/2, groundY); ctx.stroke();
    
    // Fall Trajectory Annotations
    ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255, 71, 87, 0.8)';
    ctx.beginPath(); ctx.moveTo(cx, baseY + 10); ctx.lineTo(cx, groundY - 10); ctx.stroke();
    ctx.setLineDash([]);
    // Arrowhead
    ctx.beginPath(); ctx.moveTo(cx - 4, groundY - 15); ctx.lineTo(cx, groundY - 5); ctx.lineTo(cx + 4, groundY - 15); ctx.fillStyle = '#ff4757'; ctx.fill();

    // IR Beam across chute
    ctx.fillStyle = '#222'; ctx.fillRect(cx - holeW/2 - 6, groundY - 30, 6, 12);
    ctx.fillStyle = '#222'; ctx.fillRect(cx + holeW/2, groundY - 30, 6, 12);
    ctx.fillStyle = '#3b82f6'; ctx.beginPath(); ctx.arc(cx - holeW/2 - 3, groundY - 24, 2, 0, Math.PI*2); ctx.fill();
    
    if(state.irTriggered) {
      ctx.beginPath(); ctx.moveTo(cx - holeW/2, groundY - 24); ctx.lineTo(cx + holeW/2, groundY - 24);
      ctx.strokeStyle = '#ff4757'; ctx.lineWidth = 2; ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(cx - holeW/2, groundY - 24); ctx.lineTo(cx + holeW/2, groundY - 24);
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.3)'; ctx.lineWidth = 1; ctx.stroke();
    }

    // SG90 Servo Motor
    const servoY = baseY - 8;
    roundRect(ctx, cx - 14, servoY, 28, 40, 2, '#1e40af', '#1e3a8a', 1); // Blue body
    roundRect(ctx, cx - 18, servoY + 10, 36, 6, 1, '#1e40af', '#1e3a8a', 1); // Flanges
    ctx.fillStyle = '#fff'; ctx.fillRect(cx - 3, diskY, 6, servoY - diskY); // Shaft

    // Rotary Disk Cross-Section
    const dGrad = ctx.createLinearGradient(0, diskY-25, 0, diskY+5);
    dGrad.addColorStop(0, 'rgba(15, 23, 42, 0.95)');
    dGrad.addColorStop(1, 'rgba(2, 6, 23, 0.98)');
    // Slanted edges to look like a thick platter
    ctx.beginPath();
    ctx.moveTo(cx - diskR, diskY-25);
    ctx.lineTo(cx + diskR, diskY-25);
    ctx.lineTo(cx + diskR - 5, diskY+5);
    ctx.lineTo(cx - diskR + 5, diskY+5);
    ctx.closePath();
    ctx.fillStyle = dGrad; ctx.fill();
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.stroke();

    // Side Dividers
    ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - 45, diskY-25); ctx.lineTo(cx - 40, diskY+5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 45, diskY-25); ctx.lineTo(cx + 40, diskY+5); ctx.stroke();

    // Resting Pills
    drawRealisticPill(ctx, cx - 65, diskY-4, 14, 6, '#00d4ff');
    drawRealisticPill(ctx, cx - 55, diskY-12, 14, 6, '#ffffff');
    drawRealisticPill(ctx, cx + 60, diskY-8, 14, 6, '#ff4757');

    // Pill Dispense Animation
    if (pillDropAnim) {
      const fallY = baseY + (pillDropAnim.y * 100); 
      if (fallY < groundY + 10) {
        ctx.save();
        ctx.translate(cx, fallY); ctx.rotate(pillDropAnim.rot);
        drawRealisticPill(ctx, 0, 0, 16, 8, '#00d4ff');
        ctx.restore();
      }
    }

    // Domed Lid
    const lidY = diskY - 15;
    ctx.save();
    if (state.lidOpen) {
       ctx.translate(20, -35); ctx.rotate(0.15);
    }
    // Thick glass refraction effect
    ctx.beginPath();
    ctx.moveTo(cx - diskR - 5, diskY - 25);
    ctx.quadraticCurveTo(cx, lidY - 20, cx + diskR + 5, diskY - 25);
    ctx.lineTo(cx + diskR + 5, diskY - 20);
    ctx.quadraticCurveTo(cx, lidY - 15, cx - diskR - 5, diskY - 20);
    ctx.closePath();
    ctx.fillStyle = state.lidOpen ? 'rgba(255, 71, 87, 0.25)' : 'rgba(0, 212, 255, 0.2)';
    ctx.fill();
    ctx.strokeStyle = state.lidOpen ? '#ff4757' : '#e0f2fe';
    ctx.lineWidth = 2; ctx.stroke();

    // Magnet and Reed Switch side profile
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(cx - diskR - 8, diskY - 23, 6, 10);
    drawAnnotation(cx - diskR - 8, diskY - 20, cx - diskR - 30, diskY - 40, "MAGNET");
    
    ctx.fillStyle = state.lidOpen ? '#ff4757' : '#00ff88';
    ctx.fillRect(cx - diskR - 10, diskY - 5, 8, 5);
    drawAnnotation(cx - diskR - 10, diskY - 2, cx - diskR - 50, baseY + 10, "REED SENSOR");
    ctx.restore();

    // Data Flow Arrows
    drawLogicArrow(cx - 50, baseY, espX + 20, baseY + 60, "Weight Data", '#10b981'); // Load cell to esp
    drawLogicArrow(cx + 63, baseY + 17, espX + 40, baseY + 60, "1-Wire", '#0ea5e9'); // DHT to esp
    drawLogicArrow(espX + 10, baseY + 45, cx - 14, servoY + 20, "PWM Signal", '#f59e0b'); // ESP to Servo
  }

  // ── Advanced Drawings ───────────────────────────────────────────

  function drawReasoningNode(cx, cy, label) {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    roundRect(ctx, cx-25, cy-8, 50, 16, 2, '#0f172a', '#38bdf8', 1);
    ctx.fillStyle = '#fff';
    ctx.font = '6px Inter';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy+2);
  }

  function drawLogicArrow(x1, y1, x2, y2, label, col) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    // Arrowhead logic simplified
    ctx.fillStyle = col;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.translate(x2, y2); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-6, 3); ctx.lineTo(-6, -3); ctx.fill();
    ctx.rotate(-angle); ctx.translate(-x2, -y2);

    ctx.fillStyle = col;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    ctx.font = 'italic 7px window.fontFamily || Inter';
    ctx.textAlign = 'center';
    ctx.fillText(label, mx, my - 4);
  }

  function drawRealisticPill(ctx, x, y, w, h, color) {
    const r = h / 2;
    ctx.save(); ctx.translate(x, y);
    
    // Deeper Drop Shadow
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 3;
    
    // Main Pill Body
    ctx.beginPath();
    ctx.arc(-w/2 + r, 0, r, Math.PI/2, -Math.PI/2, true);
    ctx.arc( w/2 - r, 0, r, -Math.PI/2, Math.PI/2, true);
    ctx.closePath();
    
    // Complex Gradient for 3D look
    const grad = ctx.createLinearGradient(0, -r, 0, r);
    grad.addColorStop(0, '#ffffff'); // Top rim highlight
    grad.addColorStop(0.2, color);  // Main color
    grad.addColorStop(0.7, color);  // Base color
    grad.addColorStop(1, '#000000'); // Bottom occlusion shadow

    ctx.fillStyle = grad; ctx.fill();
    
    // Clear the shadow for highlights
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

    // Specular Highlight (Shiny top spot)
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.ellipse(-w/6, -r/2.5, w/4, r/3, 0, 0, Math.PI*2);
    ctx.fill();

    // Center dividing indent (Subtler)
    ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -r + 1); ctx.lineTo(0, r - 1); ctx.stroke();
    
    // Thin outer rim for definition
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    
    ctx.restore();
  }

  function drawAnnotation(sx, sy, ex, ey, text) {
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey);
    ctx.lineTo(ex + (ex > sx ? 15 : -15), ey); ctx.stroke();
    
    ctx.fillStyle = '#fff';
    ctx.font = '7px JetBrains Mono';
    ctx.textAlign = ex > sx ? 'left' : 'right';
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      ctx.fillText(line, ex + (ex > sx ? 18 : -18), ey - 5 + (i * 9));
    });
  }

  function drawLEDComponent(x, y, on, color) {
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI*2);
    ctx.fillStyle = on ? color : 'rgba(255,255,255,0.1)'; ctx.fill();
    if (on) { ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fill(); }
    ctx.strokeStyle = on ? '#fff' : '#64748b'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 7px Inter'; ctx.textAlign = 'center'; ctx.fillText('LED', x, y + 12);
    ctx.restore();
  }

  function drawBuzzerComponent(x, y, active) {
    ctx.save();
    roundRect(ctx, x - 8, y - 6, 16, 12, 4, '#1e293b', '#64748b', 1.5);
    ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI*2); ctx.fillStyle = '#000'; ctx.fill();
    if (active) {
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, 7, -Math.PI/4, Math.PI/4); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 11, -Math.PI/4, Math.PI/4); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 7, Math.PI - Math.PI/4, Math.PI + Math.PI/4); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 11, Math.PI - Math.PI/4, Math.PI + Math.PI/4); ctx.stroke();
    }
    ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 7px Inter'; ctx.textAlign = 'center'; ctx.fillText('BUZZER', x, y + 14);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke, sw) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = sw || 1; ctx.stroke(); }
  }

  function startAnimation() {
    function loop() {
      draw();
      animFrame = requestAnimationFrame(loop);
    }
    loop();
  }

  return { init, setState, triggerPillDrop };
})();

/**
 * charts.js — Chart.js sensor charts for the Analytics page
 */

let tempChart, humChart, weightChart;

const chartDefaults = {
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 400, easing: 'easeInOutQuart' },
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: 'rgba(10,16,32,0.95)',
      titleColor: '#7b93b5',
      bodyColor: '#e8f0fe',
      borderColor: 'rgba(0,229,255,0.2)',
      borderWidth: 1,
      padding: 12,
      cornerRadius: 10,
      backdropFilter: 'blur(12px)'
    }
  },
  scales: {
    x: {
      grid:  { color: 'rgba(255,255,255,0.03)', drawBorder: false },
      ticks: { color: '#3d5272', font: { size: 10, family: "'JetBrains Mono'" }, maxTicksLimit: 8 }
    },
    y: {
      grid:  { color: 'rgba(255,255,255,0.05)', drawBorder: false },
      ticks: { color: '#7b93b5', font: { size: 10, family: "'JetBrains Mono'" } }
    }
  }
};

function makeGradient(ctx, colorTop, colorBot) {
  const grad = ctx.createLinearGradient(0, 0, 0, 220);
  grad.addColorStop(0, colorTop);
  grad.addColorStop(1, colorBot);
  return grad;
}

function initCharts() {
  // Temperature Chart
  const tCtx = document.getElementById('tempChart').getContext('2d');
  tempChart = new Chart(tCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: '°C',
        data: [],
        borderColor: '#00ffa3',
        backgroundColor: makeGradient(tCtx, 'rgba(0,255,163,0.25)', 'rgba(0,255,163,0.01)'),
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: '#00ffa3',
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 2
      }]
    },
    options: {
      ...chartDefaults,
      scales: {
        ...chartDefaults.scales,
        y: {
          ...chartDefaults.scales.y,
          min: 15,
          max: 40,
          ticks: { ...chartDefaults.scales.y.ticks, callback: v => v + '°C' }
        }
      }
    }
  });

  // Humidity Chart
  const hCtx = document.getElementById('humChart').getContext('2d');
  humChart = new Chart(hCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: '%',
        data: [],
        borderColor: '#00e5ff',
        backgroundColor: makeGradient(hCtx, 'rgba(0,229,255,0.25)', 'rgba(0,229,255,0.01)'),
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: '#00e5ff',
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 2
      }]
    },
    options: {
      ...chartDefaults,
      scales: {
        ...chartDefaults.scales,
        y: {
          ...chartDefaults.scales.y,
          min: 25,
          max: 90,
          ticks: { ...chartDefaults.scales.y.ticks, callback: v => v + '%' }
        }
      }
    }
  });

  // Weight Chart
  const wCtx = document.getElementById('weightChart').getContext('2d');
  weightChart = new Chart(wCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'g',
        data: [],
        borderColor: '#fbbf24',
        backgroundColor: makeGradient(wCtx, 'rgba(251,191,36,0.25)', 'rgba(251,191,36,0.01)'),
        borderWidth: 2,
        fill: true,
        tension: 0.3,
        pointRadius: 2,
        pointBackgroundColor: '#fbbf24',
        pointHoverRadius: 5,
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 2
      }]
    },
    options: {
      ...chartDefaults,
      scales: {
        ...chartDefaults.scales,
        y: {
          ...chartDefaults.scales.y,
          min: 0,
          ticks: { ...chartDefaults.scales.y.ticks, callback: v => v + 'g' }
        }
      }
    }
  });
}

function updateCharts(history) {
  if (!history) return;

  const fmt = iso => {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}`;
  };

  if (history.temperature && history.temperature.length) {
    tempChart.data.labels   = history.temperature.map(p => fmt(p.t));
    tempChart.data.datasets[0].data = history.temperature.map(p => p.v);
    tempChart.update('none');
  }
  if (history.humidity && history.humidity.length) {
    humChart.data.labels   = history.humidity.map(p => fmt(p.t));
    humChart.data.datasets[0].data = history.humidity.map(p => p.v);
    humChart.update('none');
  }
  if (history.weight && history.weight.length) {
    weightChart.data.labels   = history.weight.map(p => fmt(p.t));
    weightChart.data.datasets[0].data = history.weight.map(p => p.v);
    weightChart.update('none');
  }
}

// Build GPIO Pin Map table
function buildPinMap() {
  const pins = [
    { gpio: 'GPIO 4/5',  component: 'HX711 Load Cell',      role: 'DT / SCK',    color: '#00e5ff' },
    { gpio: 'GPIO 21/22',component: 'DS3231 RTC + LCD',      role: 'SDA / SCL',   color: '#a855f7' },
    { gpio: 'GPIO 18',   component: 'IR Obstacle Sensor',   role: 'OUT',          color: '#fbbf24' },
    { gpio: 'GPIO 13',   component: 'TTP223 Touch',          role: 'SIG',          color: '#f472b6' },
    { gpio: 'GPIO 15',   component: 'DHT11 Temp/Humidity',  role: 'DATA',         color: '#00ffa3' },
    { gpio: 'GPIO 19',   component: 'Reed Switch (Lid)',     role: 'IN',           color: '#ff3d5a' },
    { gpio: 'GPIO 23',   component: 'SG90 Servo',           role: 'PWM',          color: '#00e5ff' },
    { gpio: 'GPIO 25',   component: 'Piezo Buzzer',          role: 'PWM/Digital',  color: '#fbbf24' },
    { gpio: 'GPIO 26',   component: 'LED Indicator',         role: 'Digital OUT',  color: '#00ffa3' },
  ];

  const el = document.getElementById('pinMapTable');
  if (!el) return;

  el.innerHTML = pins.map(p => `
    <div style="display:flex;align-items:center;gap:12px;padding:7px 10px;border-radius:8px;background:rgba(255,255,255,0.03);margin-bottom:4px;">
      <div style="font-family:'JetBrains Mono',monospace;font-size:0.75rem;font-weight:700;color:${p.color};min-width:80px;">${p.gpio}</div>
      <div style="flex:1;font-size:0.8rem;color:var(--text-primary);">${p.component}</div>
      <div style="font-size:0.72rem;color:var(--text-muted);background:rgba(255,255,255,0.05);padding:2px 8px;border-radius:4px;">${p.role}</div>
    </div>
  `).join('');
}

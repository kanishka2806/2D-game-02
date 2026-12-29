(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // Offscreen lighting canvas for atmospheric darkness + flashlight cutout
  const lightCanvas = document.createElement('canvas');
  const lctx = lightCanvas.getContext('2d');

  // UI elements
  const hud = document.getElementById('hud');
  const titleScreen = document.getElementById('title-screen');
  const gameoverScreen = document.getElementById('gameover-screen');
  const victoryScreen = document.getElementById('victory-screen');
  const startBtn = document.getElementById('start-btn');
  const retryBtn = document.getElementById('retry-btn');
  const playAgainBtn = document.getElementById('play-again-btn');
  const muteBtn = document.getElementById('mute-btn');
  const cellsDisplay = document.getElementById('cells-display');
  const batteryBar = document.getElementById('battery-bar');
  const staminaBar = document.getElementById('stamina-bar');
  const objectiveText = document.getElementById('objective-text');
  const interactionPrompt = document.getElementById('interaction-prompt');
  const toastMessage = document.getElementById('toast-message');
  const damageFlash = document.getElementById('damage-flash');
  const victoryStats = document.getElementById('victory-stats');
  const gameoverReason = document.getElementById('gameover-reason');

  // World dimensions
  const WORLD_W = 1920;
  const WORLD_H = 1280;
  const TILE = 64;

  // Game state
  let mode = 'title'; // 'title' | 'playing' | 'gameover' | 'victory'
  let currentLevel = 1; // 1 = Solar Lab 09 (Tutorial), 2 = Abandoned Factory
  let lastTime = 0;
  let elapsedTime = 0;
  let runTime = 0;
  let screenShake = 0;
  let toastTimer = 0;
  let sparkTimer = 0;
  let heartbeatTimer = 0;

  // Input
  const keys = new Set();
  const mouse = { x: 0, y: 0, worldX: 0, worldY: 0 };

  // Audio (Web Audio API procedural soundscape)
  const audio = {
    ctx: null,
    muted: false,
    master: null,
    droneStarted: false,
    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);
      this.startAmbientDrone();
    },
    setMuted(m) {
      this.muted = m;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.05);
      }
      muteBtn.textContent = m ? 'SFX: OFF' : 'SFX: ON';
    },
    startAmbientDrone() {
      if (this.droneStarted || !this.ctx) return;
      this.droneStarted = true;

      // Low abandoned lab hum
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc1.type = 'sawtooth';
      osc1.frequency.value = 46;
      osc2.type = 'triangle';
      osc2.frequency.value = 69.5;

      filter.type = 'lowpass';
      filter.frequency.value = 110;
      gain.gain.value = 0.08;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);

      osc1.start();
      osc2.start();
    },
    playClick() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.04);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.05);
    },
    playStep(isSprint) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.06);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = isSprint ? 520 : 280;

      const gain = this.ctx.createGain();
      gain.gain.value = isSprint ? 0.14 : 0.06;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      noise.start(now);
    },
    playGlassCrunch() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.14);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.exp(-i / (bufferSize * 0.3));
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 3400;
      filter.Q.value = 1.6;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.2;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      noise.start(now);
    },
    playSpark() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.09);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.11);
    },
    playPickup(isCell) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const notes = isCell ? [440, 554, 659, 880] : [520, 740];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.07);
        gain.gain.setValueAtTime(0.001, now + idx * 0.07);
        gain.gain.linearRampToValueAtTime(0.11, now + idx * 0.07 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.24);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now + idx * 0.07);
        osc.stop(now + idx * 0.07 + 0.26);
      });
    },
    playHeartbeat(intensity) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      [0, 0.18].forEach((offset, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(i === 0 ? 58 : 48, now + offset);
        osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.12);
        gain.gain.setValueAtTime(0.16 * intensity, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now + offset);
        osc.stop(now + offset + 0.16);
      });
    },
    playScare() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      [110, 155, 233, 622].forEach((f) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.linearRampToValueAtTime(f * 0.45, now + 0.9);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now);
        osc.stop(now + 1.0);
      });
    },
    playAirlock() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(90, now);
      osc.frequency.linearRampToValueAtTime(160, now + 0.6);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.72);
    },
    playShadowWarning() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      [62, 66, 186].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = i === 2 ? 'sine' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 1.1);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(i === 2 ? 0.06 : 0.04, now + 0.25);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now);
        osc.stop(now + 1.25);
      });
    },
    playSwitchClank() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      // Heavy mechanical lever thud
      const thud = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(165, now);
      thud.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      thudGain.gain.setValueAtTime(0.28, now);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      thud.connect(thudGain);
      thudGain.connect(this.master);
      thud.start(now);
      thud.stop(now + 0.17);

      // Metallic ratchet gear clicks as panels snap +45 deg
      [0.08, 0.16, 0.24].forEach((offset, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(420 + i * 95, now + offset);
        osc.frequency.exponentialRampToValueAtTime(140, now + offset + 0.05);
        gain.gain.setValueAtTime(0.09, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.06);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now + offset);
        osc.stop(now + offset + 0.07);
      });
    }
  };

  // Camera
  const camera = { x: WORLD_W / 2, y: WORLD_H - 220 };

  // Level geometry: Dark concrete walls of the abandoned solar laboratory
  const walls = [
    // Outer perimeter walls
    { x: 0, y: 0, w: WORLD_W, h: 40 },
    { x: 0, y: WORLD_H - 40, w: WORLD_W, h: 40 },
    { x: 0, y: 0, w: 40, h: WORLD_H },
    { x: WORLD_W - 40, y: 0, w: 40, h: WORLD_H },

    // North Observation Wing divider (with wide center & side doors)
    { x: 40, y: 360, w: 360, h: 36 },
    { x: 540, y: 360, w: 320, h: 36 },
    { x: 1060, y: 360, w: 320, h: 36 },
    { x: 1520, y: 360, w: 360, h: 36 },

    // West Photovoltaic Bay wall (with top & bottom openings)
    { x: 560, y: 396, w: 36, h: 200 },
    { x: 560, y: 740, w: 36, h: 210 },

    // East Battery Vault wall (with top & bottom openings)
    { x: 1324, y: 396, w: 36, h: 200 },
    { x: 1324, y: 740, w: 36, h: 210 },

    // South Control Atrium divider
    { x: 40, y: 920, w: 300, h: 36 },
    { x: 480, y: 920, w: 330, h: 36 },
    { x: 1110, y: 920, w: 330, h: 36 },
    { x: 1580, y: 920, w: 300, h: 36 }
  ];

  // Broken windows along exterior walls (casting cold moonlight & glass shards)
  const brokenWindows = [
    { x: 200, y: 40, dir: 'south', w: 140 },
    { x: 900, y: 40, dir: 'south', w: 160 },
    { x: 1560, y: 40, dir: 'south', w: 140 },
    { x: 40, y: 520, dir: 'east', w: 140 },
    { x: 40, y: 1030, dir: 'east', w: 120 },
    { x: 1880, y: 500, dir: 'west', w: 150 },
    { x: 1880, y: 1010, dir: 'west', w: 120 }
  ];

  // Shattered glass hazards near broken windows
  const glassPatches = [
    { x: 265, y: 125, r: 54 },
    { x: 980, y: 135, r: 62 },
    { x: 1630, y: 125, r: 52 },
    { x: 130, y: 590, r: 58 },
    { x: 1790, y: 575, r: 56 },
    { x: 760, y: 720, r: 44 },
    { x: 1190, y: 580, r: 42 }
  ];

  // Rusty solar machinery & solid props
  const machinery = [
    // West Photovoltaic Bay: cracked solar racks
    { x: 180, y: 480, w: 170, h: 52, type: 'solar', label: 'PV-01' },
    { x: 180, y: 610, w: 170, h: 52, type: 'solar', label: 'PV-02' },
    { x: 180, y: 740, w: 170, h: 52, type: 'solar', label: 'PV-03' },
    { x: 420, y: 510, w: 68, h: 120, type: 'transformer' },

    // Central Turbine Hall: giant rusty generators & consoles
    { x: 850, y: 560, w: 220, h: 120, type: 'turbine', label: 'SOLAR CORE' },
    { x: 690, y: 480, w: 96, h: 54, type: 'console' },
    { x: 1134, y: 480, w: 96, h: 54, type: 'console' },
    { x: 700, y: 790, w: 110, h: 52, type: 'pipes' },
    { x: 1110, y: 790, w: 110, h: 52, type: 'pipes' },

    // East Battery Vault: corroded capacitor banks
    { x: 1470, y: 460, w: 64, h: 150, type: 'batteryBank' },
    { x: 1620, y: 460, w: 64, h: 150, type: 'batteryBank' },
    { x: 1470, y: 690, w: 64, h: 150, type: 'batteryBank' },
    { x: 1620, y: 690, w: 64, h: 150, type: 'batteryBank' },

    // North Observation Wing: desks & fallen racks
    { x: 240, y: 210, w: 130, h: 54, type: 'console' },
    { x: 720, y: 190, w: 150, h: 58, type: 'solar', label: 'ARRAY-N' },
    { x: 1090, y: 190, w: 150, h: 58, type: 'solar', label: 'ARRAY-N2' },
    { x: 1500, y: 210, w: 130, h: 54, type: 'console' },

    // South Control Atrium: side consoles
    { x: 640, y: 1040, w: 120, h: 48, type: 'console' },
    { x: 1160, y: 1040, w: 120, h: 48, type: 'console' }
  ];

  // Sparking electrical fuse boxes (ambient blue-white sparks + eerie light)
  const sparkSources = [
    { x: 560, y: 575 },
    { x: 1360, y: 760 },
    { x: 860, y: 560 },
    { x: 1500, y: 460 }
  ];

  // Emergency flickering red beacons
  const beacons = [
    { x: 960, y: 1185, color: 'rgba(220, 60, 50, 0.35)', r: 150 },
    { x: 960, y: 620, color: 'rgba(215, 90, 40, 0.22)', r: 180 },
    { x: 260, y: 680, color: 'rgba(180, 70, 40, 0.18)', r: 150 },
    { x: 1650, y: 650, color: 'rgba(180, 70, 40, 0.18)', r: 150 }
  ];

  // Exit Airlock
  const exitDoor = { x: 890, y: 1210, w: 140, h: 32 };

  // Three interactive parabolic mirrors (momentum-based mechanical crank)
  const parabolicMirrors = [
    { id: 'M1', x: 420, y: 690, r: 28, rotation: 35, tilt: 18, rotVel: 0, tiltVel: 0, crankAngle: 0 },
    { id: 'M2', x: 960, y: 760, r: 28, rotation: 140, tilt: 32, rotVel: 0, tiltVel: 0, crankAngle: 0 },
    { id: 'M3', x: 1500, y: 650, r: 28, rotation: 255, tilt: 24, rotVel: 0, tiltVel: 0, crankAngle: 0 }
  ];
  let activeMirrorIndex = -1;

  // Interactive mechanical switch: rotates all mirror panels exactly +45 degrees
  const mirrorSwitch = { x: 805, y: 650, flipped: false, leverPos: -1 };

  // Three sequential electrical switches (must be activated in order: 1 -> 2 -> 3)
  const seqSwitches = [
    { id: 'S1', order: 1, x: 360, y: 540, active: false },
    { id: 'S2', order: 2, x: 1090, y: 640, active: false },
    { id: 'S3', order: 3, x: 1580, y: 560, active: false }
  ];
  let nextSwitchOrder = 1;
  let machineryRestored = false;

  function drawSeqSwitches() {
    for (const sw of seqSwitches) {
      const dist = player ? Math.hypot(player.x - sw.x, player.y - sw.y) : 999;
      const isNear = dist < 58;
      ctx.save();
      ctx.translate(sw.x, sw.y);

      // Glow when active
      if (sw.active) {
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 30);
        g.addColorStop(0, 'rgba(126, 242, 166, 0.7)');
        g.addColorStop(1, 'rgba(126, 242, 166, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = sw.active ? '#1d3a2c' : '#26201c';
      ctx.strokeStyle = sw.active ? '#7ef2a6' : (isNear ? '#f5b041' : '#7a5233');
      ctx.lineWidth = isNear || sw.active ? 2.5 : 2;
      ctx.fillRect(-14, -18, 28, 36);
      ctx.strokeRect(-14, -18, 28, 36);

      ctx.fillStyle = sw.active ? '#7ef2a6' : '#c95b3c';
      ctx.beginPath();
      ctx.arc(0, sw.active ? -7 : 7, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = sw.active ? '#9cf7bf' : '#e0c07a';
      ctx.font = '700 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${sw.id} [${sw.order}]`, 0, -24);
      ctx.restore();
    }
  }

  function drawMirrorSwitch() {
    const s = mirrorSwitch;
    const distToPlayer = player ? Math.hypot(player.x - s.x, player.y - s.y) : 999;
    const isNear = distToPlayer < 62;
    const angToSwitch = player ? Math.atan2(s.y - player.y, s.x - player.x) : 0;
    let angDiff = player ? Math.abs(angToSwitch - player.angle) : Math.PI;
    if (angDiff > Math.PI) angDiff = Math.PI * 2 - angDiff;
    const litByFlashlight = player && player.flashlightOn && player.battery > 0 && distToPlayer < 420 && angDiff < 0.45;
    const revealAlpha = (isNear || litByFlashlight) ? 1 : 0.22;

    ctx.save();
    ctx.globalAlpha = revealAlpha;
    ctx.translate(s.x, s.y);

    // Base plate
    ctx.fillStyle = '#26201c';
    ctx.strokeStyle = isNear ? '#f5b041' : '#7a5233';
    ctx.lineWidth = isNear ? 2.5 : 2;
    ctx.fillRect(-16, -20, 32, 40);
    ctx.strokeRect(-16, -20, 32, 40);

    // Slot track
    ctx.fillStyle = '#0c0f12';
    ctx.fillRect(-4, -13, 8, 26);

    // Animated lever handle
    const handleY = s.flipped ? 9 : -9;
    ctx.strokeStyle = '#c49664';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, handleY);
    ctx.stroke();
    ctx.fillStyle = isNear ? '#ffe08a' : '#d96b38';
    ctx.beginPath();
    ctx.arc(0, handleY, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Label
    ctx.fillStyle = isNear ? '#ffe08a' : 'rgba(200, 215, 225, 0.75)';
    ctx.font = '700 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('45° SWITCH', 0, -26);
    ctx.restore();
  }

  // Sunlight source (west broken skylight) & 3 Solar Receiver targets
  const sunSource = { x: 40, y: 690, dx: 1, dy: 0 };
  const solarReceivers = [
    { id: 'R1', x: 960, y: 425, r: 26, charge: 0, powered: false, hit: false },
    { id: 'R2', x: 1710, y: 650, r: 26, charge: 0, powered: false, hit: false },
    { id: 'R3', x: 140, y: 820, r: 26, charge: 0, powered: false, hit: false }
  ];
  let beamSegments = [];

  function rayRectIntersect(ox, oy, dx, dy, rx, ry, rw, rh) {
    const invX = dx !== 0 ? 1 / dx : Infinity;
    const invY = dy !== 0 ? 1 / dy : Infinity;
    let t1 = (rx - ox) * invX;
    let t2 = (rx + rw - ox) * invX;
    let t3 = (ry - oy) * invY;
    let t4 = (ry + rh - oy) * invY;
    const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
    const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
    if (tmax < 0 || tmin > tmax) return null;
    return tmin > 0.5 ? tmin : (tmax > 0.5 ? tmax : null);
  }

  function rayCircleIntersect(ox, oy, dx, dy, cx, cy, cr) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - cr * cr;
    let disc = b * b - 4 * c;
    if (disc < 0) return null;
    disc = Math.sqrt(disc);
    const t1 = (-b - disc) * 0.5;
    if (t1 > 2) return t1;
    return null;
  }

  function traceSunlightBeam() {
    beamSegments = [];
    for (const r of solarReceivers) r.hit = false;

    let ox = sunSource.x;
    let oy = sunSource.y;
    let dx = sunSource.dx;
    let dy = sunSource.dy;
    const maxBounces = 6;
    const maxDist = 2400;
    const colliders = getColliders();

    for (let bounce = 0; bounce < maxBounces; bounce++) {
      let bestT = maxDist;
      let hitType = 'none';
      let hitObj = null;

      // Walls & machinery
      for (const w of colliders) {
        const t = rayRectIntersect(ox, oy, dx, dy, w.x, w.y, w.w, w.h);
        if (t !== null && t < bestT) {
          bestT = t;
          hitType = 'wall';
          hitObj = w;
        }
      }

      // Parabolic mirrors
      for (const m of parabolicMirrors) {
        const t = rayCircleIntersect(ox, oy, dx, dy, m.x, m.y, m.r);
        if (t !== null && t < bestT) {
          bestT = t;
          hitType = 'mirror';
          hitObj = m;
        }
      }

      // Solar receivers (R1, R2, R3)
      for (const rec of solarReceivers) {
        const rt = rayCircleIntersect(ox, oy, dx, dy, rec.x, rec.y, rec.r);
        if (rt !== null && rt < bestT) {
          bestT = rt;
          hitType = 'receiver';
          hitObj = rec;
        }
      }

      const ex = ox + dx * bestT;
      const ey = oy + dy * bestT;
      beamSegments.push({ x1: ox, y1: oy, x2: ex, y2: ey, hitType });

      if (hitType === 'receiver') {
        hitObj.hit = true;
        break;
      } else if (hitType === 'mirror') {
        // Reflect ray using mirror's normal from its rotation angle
        const rad = (hitObj.rotation * Math.PI) / 180;
        let nx = Math.cos(rad);
        let ny = Math.sin(rad);
        const dot = dx * nx + dy * ny;
        // Reflect off whichever face the beam hits
        if (dot > 0) {
          nx = -nx;
          ny = -ny;
        }
        const dDotN = dx * nx + dy * ny;
        dx = dx - 2 * dDotN * nx;
        dy = dy - 2 * dDotN * ny;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;
        ox = hitObj.x + dx * (hitObj.r + 2);
        oy = hitObj.y + dy * (hitObj.r + 2);
      } else {
        break;
      }
    }
  }

  function updateSunlightAndReceiver(dt) {
    traceSunlightBeam();
    let poweredCount = 0;

    solarReceivers.forEach((rec, i) => {
      if (rec.hit) {
        rec.charge = Math.min(100, rec.charge + 38 * dt);
        if (rec.charge >= 100 && !rec.powered) {
          rec.powered = true;
          if (i === 0) tutorialProgress.poweredReceiver = true;
          audio.playPickup(true);
          emitSparks(rec.x, rec.y, 22);
          showToast(`RECEIVER ${rec.id} ACTIVATED! (${solarReceivers.filter(r => r.powered).length}/3)`, 3.2);
        }
      } else if (!rec.powered) {
        rec.charge = Math.max(0, rec.charge - 8 * dt);
      }

      if (rec.powered) poweredCount++;

      const rBar = document.getElementById(`receiver-bar-${i}`);
      const rPct = document.getElementById(`receiver-pct-${i}`);
      if (rBar && rPct) {
        const pct = Math.round(rec.charge);
        rBar.style.width = `${pct}%`;
        rBar.classList.toggle('powered', rec.powered);
        rPct.textContent = rec.powered ? 'ACTIVE' : `${pct}%`;
      }
    });

    if (poweredCount === solarReceivers.length && mode === 'playing') {
      audio.playAirlock();
      mode = 'victory';
      hud.classList.add('hidden');
      victoryScreen.classList.remove('hidden');
      const mins = Math.floor(runTime / 60);
      const secs = Math.floor(runTime % 60).toString().padStart(2, '0');
      victoryStats.textContent = `Level ${currentLevel} Complete! All 3 Solar Receivers (R1, R2, R3) activated in ${mins}:${secs}.`;
    }
  }

  function drawSunlightAndReceiver() {
    const pulse = 0.8 + 0.2 * Math.sin(elapsedTime * 6);

    for (const rec of solarReceivers) {
      const rx = rec.x;
      const ry = rec.y;
      const chargeRatio = rec.charge / 100;

      ctx.save();
      if (chargeRatio > 0 || rec.hit) {
        const glowRadius = (44 + chargeRatio * 48) * pulse;
        const glow = ctx.createRadialGradient(rx, ry, 6, rx, ry, glowRadius);
        if (rec.powered) {
          glow.addColorStop(0, 'rgba(156, 247, 191, 0.85)');
          glow.addColorStop(0.45, 'rgba(72, 199, 116, 0.32)');
          glow.addColorStop(1, 'rgba(72, 199, 116, 0)');
        } else {
          glow.addColorStop(0, `rgba(255, 224, 130, ${0.35 + chargeRatio * 0.5})`);
          glow.addColorStop(0.5, `rgba(245, 160, 45, ${0.15 + chargeRatio * 0.25})`);
          glow.addColorStop(1, 'rgba(245, 160, 45, 0)');
        }
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(rx, ry, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#1e242a';
      ctx.beginPath();
      ctx.arc(rx, ry, rec.r + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rec.powered ? '#7ef2a6' : (rec.hit ? '#ffe08a' : '#7a5233');
      ctx.lineWidth = 3;
      ctx.stroke();

      if (chargeRatio > 0) {
        ctx.strokeStyle = rec.powered ? '#7ef2a6' : '#f5b041';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(rx, ry, rec.r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chargeRatio);
        ctx.stroke();
      }

      ctx.fillStyle = rec.powered ? '#9cf7bf' : (rec.hit ? '#ffd873' : '#2d3a45');
      ctx.beginPath();
      ctx.arc(rx, ry, 11, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = rec.powered ? '#9cf7bf' : '#e0c07a';
      ctx.font = '700 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        rec.powered ? `${rec.id} ACTIVE` : `${rec.id} ${Math.round(rec.charge)}%`,
        rx,
        ry - rec.r - 14
      );
      ctx.restore();
    }

    // Realistic multi-layer sunlight beam
    if (beamSegments.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (const seg of beamSegments) {
      // Wide warm amber bloom
      ctx.strokeStyle = 'rgba(255, 190, 70, 0.22)';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();

      // Golden shaft
      ctx.strokeStyle = 'rgba(255, 224, 130, 0.65)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();

      // Bright white-gold core
      ctx.strokeStyle = 'rgba(255, 252, 230, 0.92)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();

      // Bounce flare
      const flare = ctx.createRadialGradient(seg.x2, seg.y2, 2, seg.x2, seg.y2, 24);
      flare.addColorStop(0, 'rgba(255, 245, 200, 0.95)');
      flare.addColorStop(1, 'rgba(255, 190, 70, 0)');
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(seg.x2, seg.y2, 24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Dynamic wind system (unpredictable gusts reducing crank momentum + pre-gust warnings)
  const wind = {
    angle: 0,           // radians
    targetAngle: 0,
    speed: 12,          // km/h
    targetSpeed: 14,
    timer: 5.5,
    warning: false,
    warningTimer: 0,
    gustActive: false,
    gustTimer: 0,
    nextAngle: 0,
    nextSpeed: 32
  };

  function getCardinalDir(rad) {
    const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
    const deg = ((rad * 180) / Math.PI + 360) % 360;
    return dirs[Math.round(deg / 45) % 8];
  }

  function updateWind(dt) {
    if (wind.warning) {
      wind.warningTimer -= dt;
      if (wind.warningTimer <= 0) {
        wind.warning = false;
        wind.gustActive = true;
        wind.gustTimer = 2.8 + Math.random() * 2.4;
        wind.targetAngle = wind.nextAngle;
        wind.targetSpeed = wind.nextSpeed;
        showToast(`GUST HIT: ${Math.round(wind.nextSpeed)} km/h from ${getCardinalDir(wind.nextAngle)}! Crank slowed.`, 2.4);
      }
    } else if (wind.gustActive) {
      wind.gustTimer -= dt;
      if (wind.gustTimer <= 0) {
        wind.gustActive = false;
        wind.targetSpeed = 8 + Math.random() * 10;
        wind.timer = 4.5 + Math.random() * 5.5;
      }
    } else {
      wind.timer -= dt;
      // Gentle tutorial-level wind bursts (easy to recover from)
      if (wind.timer <= 0) {
        // Queue an unpredictable gust with a 2.2s visual warning before it begins
        wind.warning = true;
        wind.warningTimer = 2.2;
        wind.nextAngle = Math.random() * Math.PI * 2;
        wind.nextSpeed = 18 + Math.random() * 14;
      }
    }

    // Smoothly interpolate wind angle & speed
    let diff = wind.targetAngle - wind.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    wind.angle += diff * Math.min(1, dt * (wind.gustActive ? 1.6 : 0.45));
    wind.speed += (wind.targetSpeed - wind.speed) * Math.min(1, dt * (wind.gustActive ? 1.8 : 0.6));

    // Update HUD indicator
    const windHud = document.getElementById('wind-hud');
    const windArrow = document.getElementById('wind-arrow');
    const windDir = document.getElementById('wind-dir');
    const windStrength = document.getElementById('wind-strength');
    if (windHud && windArrow && windDir && windStrength) {
      const deg = (wind.angle * 180) / Math.PI;
      windArrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      windDir.textContent = getCardinalDir(wind.warning ? wind.nextAngle : wind.angle);
      const kmh = Math.round(wind.speed);
      const label = wind.warning ? 'INCOMING!' : (kmh >= 36 ? 'STORM' : (kmh >= 20 ? 'GUSTY' : 'CALM'));
      windStrength.textContent = wind.warning
        ? `${Math.round(wind.nextSpeed)} km/h · ${label}`
        : `${kmh} km/h · ${label}`;
      windHud.classList.toggle('gust', wind.warning || (kmh >= 20 && kmh < 36));
      windHud.classList.toggle('storm', !wind.warning && kmh >= 36);
    }
  }

  function drawWindWarningOverlay() {
    if (!wind.warning && !wind.gustActive) return;

    ctx.save();
    // Subtle moving wind streaks across the screen during warning/gust
    const activeAngle = wind.warning ? wind.nextAngle : wind.angle;
    const streakCount = wind.gustActive ? 22 : 10;
    const speedMult = wind.gustActive ? 520 : 210;
    ctx.strokeStyle = wind.warning
      ? `rgba(245, 190, 80, ${0.14 + 0.12 * Math.sin(elapsedTime * 14)})`
      : 'rgba(180, 225, 245, 0.22)';
    ctx.lineWidth = wind.gustActive ? 2 : 1.5;

    for (let i = 0; i < streakCount; i++) {
      const seed = (i * 197.3) % 1000;
      const sx = ((seed + elapsedTime * speedMult * Math.cos(activeAngle)) % canvas.width + canvas.width) % canvas.width;
      const sy = ((i * 73.1 + elapsedTime * speedMult * Math.sin(activeAngle)) % canvas.height + canvas.height) % canvas.height;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(activeAngle) * 44, sy + Math.sin(activeAngle) * 44);
      ctx.stroke();
    }

    // Visual warning banner before the unpredictable wind burst begins
    if (wind.warning) {
      const blink = 0.65 + 0.35 * Math.sin(elapsedTime * 16);
      ctx.globalAlpha = blink;
      ctx.fillStyle = 'rgba(20, 12, 8, 0.88)';
      ctx.fillRect(canvas.width / 2 - 175, 62, 350, 34);
      ctx.strokeStyle = '#f5b041';
      ctx.lineWidth = 2;
      ctx.strokeRect(canvas.width / 2 - 175, 62, 350, 34);
      ctx.fillStyle = '#ffe08a';
      ctx.font = '700 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `⚠ WIND GUST INCOMING (${getCardinalDir(wind.nextAngle)} · ${Math.round(wind.nextSpeed)} km/h) — ${wind.warningTimer.toFixed(1)}s`,
        canvas.width / 2,
        83
      );
    }
    ctx.restore();
  }

  // Interactive tutorial progress tracking
  const tutorialProgress = {
    moved: false,
    nearMirror: false,
    rotated: false,
    tilted: false,
    usedSwitch: false,
    poweredReceiver: false
  };

  function updateTutorialHud() {
    const map = [
      ['tut-move', tutorialProgress.moved],
      ['tut-mirror', tutorialProgress.nearMirror],
      ['tut-rotate', tutorialProgress.rotated],
      ['tut-tilt', tutorialProgress.tilted],
      ['tut-switch', tutorialProgress.usedSwitch],
      ['tut-receiver', tutorialProgress.poweredReceiver]
    ];
    for (const [id, done] of map) {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('done', done);
    }
  }

  function updateMirrorHud() {
    let maxMomentum = 0;
    parabolicMirrors.forEach((m, i) => {
      const el = document.getElementById(`mirror-readout-${i}`);
      if (!el) return;
      const rot = Math.round(((m.rotation % 360) + 360) % 360);
      const tilt = Math.round(m.tilt);
      el.innerHTML = `${m.id} <span>ROT ${rot}°</span> <span>TILT ${tilt}°</span>`;
      el.classList.toggle('active', i === activeMirrorIndex);
      const mom = Math.min(100, (Math.abs(m.rotVel) / 105) * 100);
      if (mom > maxMomentum) maxMomentum = mom;
    });

    const mBar = document.getElementById('momentum-bar');
    const mPct = document.getElementById('momentum-pct');
    if (mBar && mPct) {
      const pct = Math.round(maxMomentum);
      mBar.style.width = `${pct}%`;
      mPct.textContent = `${pct}%`;
    }
  }

  function updateMirrors(dt) {
    activeMirrorIndex = -1;
    if (!player || mode !== 'playing') return;

    let closestDist = 86;
    for (let i = 0; i < parabolicMirrors.length; i++) {
      const m = parabolicMirrors[i];
      const d = Math.hypot(player.x - m.x, player.y - m.y);
      if (d < closestDist) {
        closestDist = d;
        activeMirrorIndex = i;
      }
    }

    const gustPenalty = wind.gustActive ? 0.52 : 1.0;
    const crankAccel = 190 * gustPenalty;
    const crankMaxVel = 105 * (wind.gustActive ? 0.65 : 1.0);
    const crankDamping = wind.gustActive ? 5.2 : 2.6;
    const tiltAccel = 120 * gustPenalty;
    const tiltMaxVel = 62 * (wind.gustActive ? 0.65 : 1.0);
    const tiltDamping = wind.gustActive ? 5.6 : 3.1;

    for (let i = 0; i < parabolicMirrors.length; i++) {
      const m = parabolicMirrors[i];
      let rotInput = 0;
      let tiltInput = 0;

      if (i === activeMirrorIndex) {
        tutorialProgress.nearMirror = true;
        if (keys.has('KeyQ') || keys.has('BracketLeft')) { rotInput -= 1; tutorialProgress.rotated = true; }
        if (keys.has('KeyR') || keys.has('BracketRight')) { rotInput += 1; tutorialProgress.rotated = true; }
        if (keys.has('KeyZ')) { tiltInput -= 1; tutorialProgress.tilted = true; }
        if (keys.has('KeyX')) { tiltInput += 1; tutorialProgress.tilted = true; }
      }

      // Accelerate when cranking, decelerate smoothly with momentum/friction
      if (rotInput !== 0) {
        m.rotVel = Math.max(-crankMaxVel, Math.min(crankMaxVel, m.rotVel + rotInput * crankAccel * dt));
      } else {
        m.rotVel *= Math.exp(-crankDamping * dt);
        if (Math.abs(m.rotVel) < 0.35) m.rotVel = 0;
      }

      if (tiltInput !== 0) {
        m.tiltVel = Math.max(-tiltMaxVel, Math.min(tiltMaxVel, m.tiltVel + tiltInput * tiltAccel * dt));
      } else {
        m.tiltVel *= Math.exp(-tiltDamping * dt);
        if (Math.abs(m.tiltVel) < 0.25) m.tiltVel = 0;
      }

      // Wind destabilization: stronger gusts push/wobble unlocked mirrors
      const windForce = Math.max(0, (wind.speed - 8) / 50);
      if (windForce > 0) {
        const gustWave = Math.sin(elapsedTime * (2.5 + windForce * 4) + i * 2.1);
        const dirFactor = Math.sin(wind.angle - (m.rotation * Math.PI) / 180);
        m.rotVel += (dirFactor * windForce * 16 + gustWave * windForce * 10) * dt;
        m.tiltVel += (Math.cos(elapsedTime * 3.1 + i) * windForce * 6) * dt;
      }

      m.rotation = (m.rotation + m.rotVel * dt + 360) % 360;
      m.tilt = Math.max(0, Math.min(85, m.tilt + m.tiltVel * dt));
      if (m.tilt === 0 || m.tilt === 85) m.tiltVel = 0;

      // Spin mechanical crank wheel in proportion to angular momentum
      m.crankAngle += (m.rotVel * 0.085 + m.tiltVel * 0.05) * dt;
    }

    updateMirrorHud();
  }

  function drawMirrors() {
    for (let i = 0; i < parabolicMirrors.length; i++) {
      const m = parabolicMirrors[i];
      const rad = (m.rotation * Math.PI) / 180;
      const isNear = i === activeMirrorIndex;

      // Subtle reflected solar/moonlight beam based on rotation & tilt
      const beamLen = 140 + (85 - m.tilt) * 2.2;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(rad);
      const beamGrad = ctx.createLinearGradient(0, 0, beamLen, 0);
      beamGrad.addColorStop(0, isNear ? 'rgba(245, 196, 86, 0.34)' : 'rgba(130, 195, 225, 0.2)');
      beamGrad.addColorStop(1, 'rgba(130, 195, 225, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(beamLen, -34);
      ctx.lineTo(beamLen, 34);
      ctx.lineTo(0, 10);
      ctx.closePath();
      ctx.fill();

      // Rusty pedestal base
      ctx.fillStyle = '#2d231d';
      ctx.beginPath();
      ctx.arc(0, 0, m.r - 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isNear ? '#f5b041' : '#7a5233';
      ctx.lineWidth = isNear ? 3 : 2;
      ctx.stroke();

      // Parabolic curved dish (scales slightly with tilt for 3D feel)
      const tiltScale = Math.max(0.45, Math.cos((m.tilt * Math.PI) / 180));
      ctx.strokeStyle = isNear ? '#ffe08a' : '#8fd3e8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(-8, 0, 22 * tiltScale, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      // Dish focal arm
      ctx.strokeStyle = '#9aa8b2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(18 * tiltScale, 0);
      ctx.stroke();
      ctx.restore();

      // Floating angle label above the mirror
      const rotText = Math.round(((m.rotation % 360) + 360) % 360);
      const tiltText = Math.round(m.tilt);
      ctx.fillStyle = isNear ? '#ffe08a' : 'rgba(195, 225, 240, 0.78)';
      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${m.id}  ${rotText}° / T:${tiltText}°`, m.x, m.y - m.r - 8);

      // Animated momentum-based mechanical crank beside the mirror
      const cx = m.x + m.r + 14;
      const cy = m.y + 8;
      const spinning = Math.abs(m.rotVel) > 1 || Math.abs(m.tiltVel) > 1;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(m.crankAngle);
      // Crank gear housing
      ctx.fillStyle = '#251e1a';
      ctx.strokeStyle = isNear || spinning ? '#f5b041' : '#6f4c30';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Rotating spokes
      ctx.strokeStyle = '#9e724a';
      ctx.lineWidth = 1.5;
      for (let s = 0; s < 3; s++) {
        const sa = (s * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(sa) * 10, Math.sin(sa) * 10);
        ctx.stroke();
      }
      // Crank handle arm & knob
      ctx.strokeStyle = '#c49664';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(13, 0);
      ctx.stroke();
      ctx.fillStyle = isNear || spinning ? '#ffe08a' : '#b5652c';
      ctx.beginPath();
      ctx.arc(13, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Dynamic entities & pickups (reset per run)
  let player = null;
  let entity = null;
  let cells = [];
  let batteries = [];
  let particles = [];
  let dustMotes = [];
  let decals = [];

  function initDustAndDecals() {
    dustMotes = [];
    for (let i = 0; i < 65; i++) {
      dustMotes.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * WORLD_H,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 10,
        size: 1 + Math.random() * 2,
        alpha: 0.18 + Math.random() * 0.35
      });
    }

    decals = [];
    for (let i = 0; i < 38; i++) {
      decals.push({
        x: 70 + Math.random() * (WORLD_W - 140),
        y: 70 + Math.random() * (WORLD_H - 140),
        r: 18 + Math.random() * 42,
        type: Math.random() < 0.55 ? 'oil' : 'rust'
      });
    }
  }

  function resetGame() {
    runTime = 0;
    screenShake = 0;
    particles = [];
    toastTimer = 0;

    player = {
      x: 960,
      y: 1120,
      vx: 0,
      vy: 0,
      r: 16,
      angle: -Math.PI / 2,
      speed: 185,
      sprintSpeed: 295,
      accel: 12,
      friction: 10,
      stamina: 100,
      battery: 100,
      flashlightOn: true,
      cellsCollected: 0,
      stepTimer: 0,
      glassCooldown: 0
    };

    entity = {
      x: 960,
      y: 260,
      r: 22,
      angle: Math.PI / 2,
      state: 'patrol', // 'patrol' | 'investigate' | 'chase'
      targetX: 960,
      targetY: 520,
      speedPatrol: 98,
      speedChase: 178,
      investigateTimer: 0,
      waypointIndex: 0,
      pulse: 0,
      manifested: true,
      appearTimer: 12,
      alpha: 1,
      warned: false
    };

    entity.waypoints = [
      { x: 960, y: 260 },
      { x: 460, y: 240 },
      { x: 440, y: 690 },
      { x: 960, y: 840 },
      { x: 1420, y: 680 },
      { x: 1420, y: 240 },
      { x: 960, y: 470 }
    ];

    cells = [
      { x: 120, y: 515, collected: false, label: 'West PV Bay' },
      { x: 1765, y: 785, collected: false, label: 'East Battery Vault' },
      { x: 960, y: 120, collected: false, label: 'North Observation' }
    ];

    batteries = [
      { x: 740, y: 1090, collected: false },
      { x: 490, y: 830, collected: false },
      { x: 1260, y: 510, collected: false },
      { x: 1680, y: 240, collected: false },
      { x: 250, y: 290, collected: false }
    ];

    camera.x = player.x;
    camera.y = player.y;

    updateHud();
    showToast('Recover 3 Solar Fusion Cells. Avoid broken glass.');
  }

  function showToast(msg, duration = 3.2) {
    toastMessage.textContent = msg;
    toastMessage.classList.remove('hidden');
    toastTimer = duration;
  }

  function updateHud() {
    const slots = cellsDisplay.querySelectorAll('.cell-slot');
    slots.forEach((slot, i) => {
      slot.classList.toggle('collected', i < player.cellsCollected);
    });

    batteryBar.style.width = `${Math.max(0, player.battery)}%`;
    batteryBar.classList.toggle('low', player.battery < 28);
    staminaBar.style.width = `${Math.max(0, player.stamina)}%`;

    const timerEl = document.getElementById('timer-display');
    if (timerEl) {
      const mins = Math.floor(runTime / 60).toString().padStart(2, '0');
      const secs = Math.floor(runTime % 60).toString().padStart(2, '0');
      timerEl.textContent = `TIME ${mins}:${secs}`;
    }

    if (player.cellsCollected >= 3) {
      objectiveText.textContent = 'ESCAPE: SOUTH AIRLOCK';
      objectiveText.classList.add('ready');
    } else {
      objectiveText.textContent = `FIND ${3 - player.cellsCollected} SOLAR CELL${3 - player.cellsCollected === 1 ? '' : 'S'}`;
      objectiveText.classList.remove('ready');
    }
  }

  // Moving mechanical obstacles (sliding shutters that block sunlight beam & require timing)
  const movingObstacles = [
    { x: 640, y: 580, w: 26, h: 120, baseY: 580, range: 110, speed: 1.05, phase: 0 },
    { x: 1210, y: 520, w: 26, h: 130, baseY: 520, range: 125, speed: 0.85, phase: 2.1 }
  ];

  // Rotating mirror platform speeds (slow motorized turntables in Level 2)
  function updateMechanicalObstaclesAndPlatforms(dt) {
    for (const o of movingObstacles) {
      o.y = o.baseY + Math.sin(elapsedTime * o.speed + o.phase) * o.range;
    }

    if (currentLevel === 2) {
      // Gently rotate mirror platforms in the abandoned factory for timing puzzles
      parabolicMirrors[1].rotation = (parabolicMirrors[1].rotation + 8.5 * dt) % 360;
      parabolicMirrors[2].rotation = (parabolicMirrors[2].rotation - 6.5 * dt + 360) % 360;
    }
  }

  function drawMovingObstacles() {
    for (const o of movingObstacles) {
      ctx.save();
      // Rail track
      ctx.strokeStyle = 'rgba(130, 95, 65, 0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(o.x + o.w / 2, o.baseY - o.range);
      ctx.lineTo(o.x + o.w / 2, o.baseY + o.range + o.h);
      ctx.stroke();

      // Heavy iron shutter
      ctx.fillStyle = '#33251f';
      ctx.strokeStyle = '#9c5c32';
      ctx.lineWidth = 2;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeRect(o.x, o.y, o.w, o.h);

      // Hazard stripes
      ctx.fillStyle = 'rgba(245, 176, 65, 0.45)';
      for (let sy = o.y + 8; sy < o.y + o.h - 10; sy += 22) {
        ctx.fillRect(o.x + 4, sy, o.w - 8, 8);
      }
      ctx.restore();
    }
  }

  // Collision helpers
  function getColliders() {
    return walls.concat(machinery).concat(movingObstacles);
  }

  function circleIntersectsRect(cx, cy, cr, rx, ry, rw, rh) {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  }

  function moveWithCollisions(actor, dx, dy) {
    const colliders = getColliders();

    actor.x += dx;
    for (const c of colliders) {
      if (circleIntersectsRect(actor.x, actor.y, actor.r, c.x, c.y, c.w, c.h)) {
        if (dx > 0) actor.x = c.x - actor.r;
        else if (dx < 0) actor.x = c.x + c.w + actor.r;
      }
    }

    actor.y += dy;
    for (const c of colliders) {
      if (circleIntersectsRect(actor.x, actor.y, actor.r, c.x, c.y, c.w, c.h)) {
        if (dy > 0) actor.y = c.y - actor.r;
        else if (dy < 0) actor.y = c.y + c.h + actor.r;
      }
    }

    // Clamp to playable world/screen boundaries
    actor.x = Math.max(actor.r, Math.min(WORLD_W - actor.r, actor.x));
    actor.y = Math.max(actor.r, Math.min(WORLD_H - actor.r, actor.y));
  }

  // Line-of-sight check (simple stepped ray)
  function hasLineOfSight(x1, y1, x2, y2) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.ceil(dist / 26);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      for (const w of walls) {
        if (px >= w.x && px <= w.x + w.w && py >= w.y && py <= w.y + w.h) {
          return false;
        }
      }
    }
    return true;
  }

  function emitSparks(x, y, count = 7) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 140;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.22 + Math.random() * 0.28,
        maxLife: 0.5,
        color: Math.random() < 0.5 ? '#9be8ff' : '#ffd27d'
      });
    }
  }

  function alertEntity(x, y, duration = 4.5) {
    if (entity.state !== 'chase') {
      entity.state = 'investigate';
    }
    entity.targetX = x;
    entity.targetY = y;
    entity.investigateTimer = duration;
  }

  function triggerInteract() {
    if (mode !== 'playing') return;

    // Interactive +45° mechanical mirror switch
    if (Math.hypot(player.x - mirrorSwitch.x, player.y - mirrorSwitch.y) < 62) {
      mirrorSwitch.flipped = !mirrorSwitch.flipped;
      tutorialProgress.usedSwitch = true;
      audio.playSwitchClank();
      emitSparks(mirrorSwitch.x, mirrorSwitch.y, 10);
      for (const m of parabolicMirrors) {
        m.rotation = (m.rotation + 45) % 360;
        m.crankAngle += Math.PI * 0.6;
        m.rotVel = 0;
      }
      updateMirrorHud();
      showToast('SWITCH ACTIVATED: Mirror panels rotated +45°.', 2.4);
      return;
    }

    // Sequential electrical switches (1 -> 2 -> 3) to restore factory solar machinery
    for (const sw of seqSwitches) {
      if (!sw.active && Math.hypot(player.x - sw.x, player.y - sw.y) < 58) {
        if (sw.order === nextSwitchOrder) {
          sw.active = true;
          nextSwitchOrder++;
          audio.playSwitchClank();
          emitSparks(sw.x, sw.y, 12);
          if (nextSwitchOrder > seqSwitches.length) {
            machineryRestored = true;
            audio.playAirlock();
            showToast('SOLAR MACHINERY RESTORED! Sequence 1→2→3 complete.', 4.2);
          } else {
            showToast(`SWITCH ${sw.id} ON (${sw.order}/3). Next: S${nextSwitchOrder}.`, 2.4);
          }
        } else {
          // Wrong sequence — reset switches with sparks
          audio.playSpark();
          screenShake = Math.max(screenShake, 5);
          emitSparks(sw.x, sw.y, 14);
          for (const resetSw of seqSwitches) resetSw.active = false;
          nextSwitchOrder = 1;
          showToast('WRONG SEQUENCE! Breakers tripped — reset to S1.', 2.8);
        }
        return;
      }
    }

    // Pick up solar cells
    for (const c of cells) {
      if (!c.collected && Math.hypot(player.x - c.x, player.y - c.y) < 56) {
        c.collected = true;
        player.cellsCollected++;
        audio.playPickup(true);
        emitSparks(c.x, c.y, 12);
        if (player.cellsCollected >= 3) {
          audio.playAirlock();
          showToast('ALL CELLS RECOVERED! Reach the South Airlock.', 4.5);
          alertEntity(player.x, player.y, 6);
        } else {
          showToast(`Solar Cell recovered (${player.cellsCollected}/3). It heard that...`, 3.2);
          alertEntity(c.x, c.y, 4.0);
        }
        updateHud();
        return;
      }
    }

    // Pick up batteries
    for (const b of batteries) {
      if (!b.collected && Math.hypot(player.x - b.x, player.y - b.y) < 48) {
        b.collected = true;
        player.battery = Math.min(100, player.battery + 45);
        audio.playPickup(false);
        showToast('Flashlight battery recharged (+45%).', 2.2);
        updateHud();
        return;
      }
    }

    // Exit airlock
    const doorCx = exitDoor.x + exitDoor.w / 2;
    const doorCy = exitDoor.y;
    if (Math.hypot(player.x - doorCx, player.y - doorCy) < 78) {
      if (player.cellsCollected >= 3) {
        audio.playAirlock();
        mode = 'victory';
        hud.classList.add('hidden');
        victoryScreen.classList.remove('hidden');
        const mins = Math.floor(runTime / 60);
        const secs = Math.floor(runTime % 60).toString().padStart(2, '0');
        victoryStats.textContent = `Emergency power restored in ${mins}:${secs}. You escaped Solar Lab 09 alive.`;
      } else {
        showToast(`Airlock locked. ${3 - player.cellsCollected} Solar Cell(s) remaining.`, 2.4);
      }
    }
  }

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    lightCanvas.width = canvas.width;
    lightCanvas.height = canvas.height;
  }

  function update(dt) {
    elapsedTime += dt;

    // Update ambient dust motes even on title screen
    for (const m of dustMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < 40) m.x = WORLD_W - 40;
      if (m.x > WORLD_W - 40) m.x = 40;
      if (m.y < 40) m.y = WORLD_H - 40;
      if (m.y > WORLD_H - 40) m.y = 40;
    }

    // Periodic electrical sparks
    sparkTimer -= dt;
    if (sparkTimer <= 0) {
      sparkTimer = 0.7 + Math.random() * 1.9;
      const src = sparkSources[Math.floor(Math.random() * sparkSources.length)];
      emitSparks(src.x, src.y, 6);
      if (mode === 'playing' && Math.hypot(player.x - src.x, player.y - src.y) < 420) {
        audio.playSpark();
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (mode !== 'playing') {
      // Gentle atmospheric drift camera on title screen
      camera.x = WORLD_W / 2 + Math.sin(elapsedTime * 0.16) * 260;
      camera.y = WORLD_H / 2 + Math.cos(elapsedTime * 0.12) * 140;
      return;
    }

    runTime += dt;
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) toastMessage.classList.add('hidden');
    }

    // Screen shake decay
    screenShake = Math.max(0, screenShake - dt * 24);

    // Smooth velocity-based player movement (WASD + Arrow keys)
    let ix = 0;
    let iy = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;

    const moving = ix !== 0 || iy !== 0;
    const sprinting = moving && (keys.has('ShiftLeft') || keys.has('ShiftRight')) && player.stamina > 2;

    if (moving) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
    }

    const targetSpeed = sprinting ? player.sprintSpeed : player.speed;
    const targetVx = ix * targetSpeed;
    const targetVy = iy * targetSpeed;
    const rate = moving ? player.accel : player.friction;
    const blend = Math.min(1, rate * dt);

    player.vx += (targetVx - player.vx) * blend;
    player.vy += (targetVy - player.vy) * blend;

    if (Math.hypot(player.vx, player.vy) < 1 && !moving) {
      player.vx = 0;
      player.vy = 0;
    }

    moveWithCollisions(player, player.vx * dt, player.vy * dt);

    if (moving) {
      tutorialProgress.moved = true;
      player.stepTimer -= dt;
      if (player.stepTimer <= 0) {
        audio.playStep(sprinting);
        player.stepTimer = sprinting ? 0.25 : 0.42;
      }

      if (sprinting) {
        player.stamina = Math.max(0, player.stamina - 28 * dt);
        // Sprinting makes noise that draws the entity if moderately close
        if (Math.hypot(entity.x - player.x, entity.y - player.y) < 480) {
          alertEntity(player.x, player.y, 3.0);
        }
      }
    }

    if (!sprinting) {
      player.stamina = Math.min(100, player.stamina + 18 * dt);
    }

    // Shattered glass check
    if (player.glassCooldown > 0) player.glassCooldown -= dt;
    if (moving && player.glassCooldown <= 0) {
      for (const g of glassPatches) {
        if (Math.hypot(player.x - g.x, player.y - g.y) < g.r) {
          audio.playGlassCrunch();
          player.glassCooldown = 0.85;
          screenShake = Math.max(screenShake, 3);
          alertEntity(player.x, player.y, 5.0);
          showToast('CRUNCH! Broken glass echoed through the lab.', 1.8);
          break;
        }
      }
    }

    // Aim flashlight toward cursor
    mouse.worldX = camera.x - canvas.width / 2 + mouse.x;
    mouse.worldY = camera.y - canvas.height / 2 + mouse.y;
    player.angle = Math.atan2(mouse.worldY - player.y, mouse.worldX - player.x);

    // Flashlight battery drain
    if (player.flashlightOn) {
      player.battery = Math.max(0, player.battery - 1.65 * dt);
      if (player.battery <= 0) {
        player.flashlightOn = false;
        audio.playClick();
        showToast('Flashlight battery depleted! Find a spare battery.', 2.8);
      }
    }

    // Smooth camera follow
    camera.x += (player.x - camera.x) * Math.min(1, dt * 7);
    camera.y += (player.y - camera.y) * Math.min(1, dt * 7);
    const halfW = canvas.width / 2;
    const halfH = canvas.height / 2;
    camera.x = Math.max(halfW - 60, Math.min(WORLD_W - halfW + 60, camera.x));
    camera.y = Math.max(halfH - 60, Math.min(WORLD_H - halfH + 60, camera.y));

    // Mysterious shadow creature occasional appearance & stalking cycle
    entity.appearTimer -= dt;
    if (entity.appearTimer <= 0) {
      entity.manifested = !entity.manifested;
      if (entity.manifested) {
        entity.appearTimer = 10 + Math.random() * 6;
        const spawnAng = Math.random() * Math.PI * 2;
        entity.x = Math.max(80, Math.min(WORLD_W - 80, player.x + Math.cos(spawnAng) * 340));
        entity.y = Math.max(80, Math.min(WORLD_H - 80, player.y + Math.sin(spawnAng) * 340));
        entity.warned = false;
        audio.playShadowWarning();
        showToast('SOMETHING IS WATCHING YOU...', 2.2);
      } else {
        entity.appearTimer = 6 + Math.random() * 5;
      }
    }
    entity.alpha += ((entity.manifested ? 1 : 0.14) - entity.alpha) * Math.min(1, dt * 2.5);

    // Update Entity AI
    entity.pulse += dt * 4;
    const distToPlayer = Math.hypot(player.x - entity.x, player.y - entity.y);
    if (entity.manifested && !entity.warned && distToPlayer < 290) {
      entity.warned = true;
      audio.playShadowWarning();
    }
    const canSee = distToPlayer < (player.flashlightOn ? 390 : 210) &&
      hasLineOfSight(entity.x, entity.y, player.x, player.y);

    if (canSee) {
      entity.state = 'chase';
      entity.targetX = player.x;
      entity.targetY = player.y;
      entity.investigateTimer = 3.2;
    } else if (entity.state === 'chase') {
      entity.investigateTimer -= dt;
      if (entity.investigateTimer <= 0) {
        entity.state = 'patrol';
      }
    } else if (entity.state === 'investigate') {
      entity.investigateTimer -= dt;
      if (entity.investigateTimer <= 0 || Math.hypot(entity.targetX - entity.x, entity.targetY - entity.y) < 30) {
        entity.state = 'patrol';
      }
    }

    if (entity.state === 'patrol') {
      const wp = entity.waypoints[entity.waypointIndex];
      entity.targetX = wp.x;
      entity.targetY = wp.y;
      if (Math.hypot(wp.x - entity.x, wp.y - entity.y) < 36) {
        entity.waypointIndex = (entity.waypointIndex + 1) % entity.waypoints.length;
      }
    }

    const edx = entity.targetX - entity.x;
    const edy = entity.targetY - entity.y;
    const edist = Math.hypot(edx, edy);
    if (edist > 4) {
      const espd = entity.state === 'chase' ? entity.speedChase : (entity.state === 'investigate' ? 132 : entity.speedPatrol);
      moveWithCollisions(entity, (edx / edist) * espd * dt, (edy / edist) * espd * dt);
      entity.angle = Math.atan2(edy, edx);
    }

    // Heartbeat & danger vignette when entity is nearby
    if (distToPlayer < 420) {
      const intensity = 1 - distToPlayer / 420;
      damageFlash.style.opacity = (intensity * 0.45 * (0.65 + 0.35 * Math.sin(elapsedTime * 8))).toFixed(2);
      heartbeatTimer -= dt;
      if (heartbeatTimer <= 0) {
        audio.playHeartbeat(intensity);
        heartbeatTimer = Math.max(0.38, 1.15 - intensity * 0.72);
      }
    } else {
      damageFlash.style.opacity = '0';
    }

    // Capture check
    if (distToPlayer < player.r + entity.r - 4) {
      audio.playScare();
      screenShake = 18;
      mode = 'gameover';
      hud.classList.add('hidden');
      damageFlash.style.opacity = '0.75';
      gameoverReason.textContent = player.cellsCollected === 0
        ? 'It lunged from the shadows before you recovered a single Solar Cell.'
        : `You recovered ${player.cellsCollected}/3 Solar Cells before the entity caught you.`;
      gameoverScreen.classList.remove('hidden');
    }

    updateWind(dt);
    updateMechanicalObstaclesAndPlatforms(dt);
    updateEnvHazards(dt);
    updateMirrors(dt);
    updateSunlightAndReceiver(dt);
    updateTutorialHud();

    // Interaction prompt check
    let promptText = '';
    for (const sw of seqSwitches) {
      if (!sw.active && Math.hypot(player.x - sw.x, player.y - sw.y) < 58) {
        promptText = `[E] FLIP ${sw.id} (SEQUENCE ${sw.order}/3)`;
        break;
      }
    }
    if (!promptText && Math.hypot(player.x - mirrorSwitch.x, player.y - mirrorSwitch.y) < 62) {
      promptText = '[E] PULL SWITCH (ROTATE MIRRORS +45°)';
    } else if (activeMirrorIndex !== -1) {
      const m = parabolicMirrors[activeMirrorIndex];
      promptText = `${m.id} — [Q/R] ROTATE · [Z/X] TILT`;
    }
    if (!promptText) {
      for (const c of cells) {
      if (!c.collected && Math.hypot(player.x - c.x, player.y - c.y) < 56) {
        promptText = '[E] RECOVER SOLAR CELL';
        break;
      }
    }
    if (!promptText) {
      for (const b of batteries) {
        if (!b.collected && Math.hypot(player.x - b.x, player.y - b.y) < 48) {
          promptText = '[E] PICK UP BATTERY';
          break;
        }
      }
    }
    if (!promptText) {
      const doorCx = exitDoor.x + exitDoor.w / 2;
      if (Math.hypot(player.x - doorCx, player.y - exitDoor.y) < 78) {
        promptText = player.cellsCollected >= 3 ? '[E] ESCAPE THROUGH AIRLOCK' : `AIRLOCK LOCKED (${player.cellsCollected}/3 CELLS)`;
      }
    }

    if (promptText) {
      interactionPrompt.textContent = promptText;
      interactionPrompt.classList.remove('hidden');
    } else {
      interactionPrompt.classList.add('hidden');
    }

    updateHud();
  }

  // Rendering helpers
  function drawFloor() {
    ctx.fillStyle = '#15191d';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle concrete laboratory tiles
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= WORLD_W; x += TILE) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_H);
      ctx.stroke();
    }
    for (let y = 0; y <= WORLD_H; y += TILE) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
      ctx.stroke();
    }

    // Room floor markings
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.font = '700 18px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WEST PHOTOVOLTAIC BAY', 300, 445);
    ctx.fillText('CENTRAL TURBINE HALL', 960, 445);
    ctx.fillText('EAST BATTERY VAULT', 1620, 445);
    ctx.fillText('NORTH OBSERVATION WING', 960, 100);
    ctx.fillText('SOUTH AIRLOCK ATRIUM', 960, 995);

    // Oil & rust floor stains
    for (const d of decals) {
      const grad = ctx.createRadialGradient(d.x, d.y, 4, d.x, d.y, d.r);
      if (d.type === 'oil') {
        grad.addColorStop(0, 'rgba(6, 8, 10, 0.6)');
        grad.addColorStop(1, 'rgba(6, 8, 10, 0)');
      } else {
        grad.addColorStop(0, 'rgba(110, 56, 26, 0.25)');
        grad.addColorStop(1, 'rgba(110, 56, 26, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBrokenWindowsAndGlass() {
    // Moonlight shafts pouring through broken windows
    for (const win of brokenWindows) {
      ctx.save();
      let grad;
      if (win.dir === 'south') {
        grad = ctx.createLinearGradient(win.x + win.w / 2, win.y, win.x + win.w / 2, win.y + 240);
        grad.addColorStop(0, 'rgba(130, 175, 220, 0.22)');
        grad.addColorStop(1, 'rgba(130, 175, 220, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(win.x, win.y);
        ctx.lineTo(win.x + win.w, win.y);
        ctx.lineTo(win.x + win.w + 48, win.y + 240);
        ctx.lineTo(win.x - 48, win.y + 240);
        ctx.closePath();
        ctx.fill();

        // Broken glass frame on wall
        ctx.fillStyle = '#0c1622';
        ctx.fillRect(win.x, win.y - 34, win.w, 34);
        ctx.strokeStyle = '#6b8fa8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(win.x, win.y - 16);
        ctx.lineTo(win.x + 28, win.y - 4);
        ctx.lineTo(win.x + 42, win.y - 26);
        ctx.moveTo(win.x + win.w, win.y - 12);
        ctx.lineTo(win.x + win.w - 34, win.y - 2);
        ctx.stroke();
      } else if (win.dir === 'east') {
        grad = ctx.createLinearGradient(win.x, win.y + win.w / 2, win.x + 230, win.y + win.w / 2);
        grad.addColorStop(0, 'rgba(130, 175, 220, 0.2)');
        grad.addColorStop(1, 'rgba(130, 175, 220, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(win.x, win.y);
        ctx.lineTo(win.x + 230, win.y - 36);
        ctx.lineTo(win.x + 230, win.y + win.w + 36);
        ctx.lineTo(win.x, win.y + win.w);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#0c1622';
        ctx.fillRect(win.x - 34, win.y, 34, win.w);
      } else {
        grad = ctx.createLinearGradient(win.x, win.y + win.w / 2, win.x - 230, win.y + win.w / 2);
        grad.addColorStop(0, 'rgba(130, 175, 220, 0.2)');
        grad.addColorStop(1, 'rgba(130, 175, 220, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(win.x, win.y);
        ctx.lineTo(win.x - 230, win.y - 36);
        ctx.lineTo(win.x - 230, win.y + win.w + 36);
        ctx.lineTo(win.x, win.y + win.w);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#0c1622';
        ctx.fillRect(win.x, win.y, 34, win.w);
      }
      ctx.restore();
    }

    // Shattered glass shards on the floor
    for (const g of glassPatches) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.strokeStyle = 'rgba(175, 220, 245, 0.45)';
      ctx.fillStyle = 'rgba(165, 215, 240, 0.22)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + (g.x % 3);
        const r = g.r * (0.28 + ((i * 37) % 10) / 15);
        const sx = Math.cos(a) * r;
        const sy = Math.sin(a) * r;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 8, sy - 4);
        ctx.lineTo(sx + 3, sy + 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawWalls() {
    for (const w of walls) {
      // Dark concrete drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.fillRect(w.x + 6, w.y + 6, w.w, w.h);

      // Base dark wall
      ctx.fillStyle = '#1b1f24';
      ctx.fillRect(w.x, w.y, w.w, w.h);

      // Top weathered bevel & rust trim
      ctx.strokeStyle = '#333a42';
      ctx.lineWidth = 2;
      ctx.strokeRect(w.x + 1, w.y + 1, w.w - 2, w.h - 2);
      ctx.fillStyle = 'rgba(140, 74, 34, 0.2)';
      ctx.fillRect(w.x + 2, w.y + 2, w.w - 4, 6);
    }
  }

  function drawMachinery() {
    for (const m of machinery) {
      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(m.x + 6, m.y + 8, m.w, m.h);

      if (m.type === 'solar') {
        // Rusty tilted photovoltaic panel rack
        ctx.fillStyle = '#3c2b22';
        ctx.fillRect(m.x, m.y, m.w, m.h);
        ctx.fillStyle = '#162534';
        ctx.fillRect(m.x + 6, m.y + 6, m.w - 12, m.h - 12);
        // Grid lines
        ctx.strokeStyle = 'rgba(110, 165, 205, 0.28)';
        ctx.lineWidth = 1;
        for (let gx = m.x + 24; gx < m.x + m.w - 8; gx += 24) {
          ctx.beginPath();
          ctx.moveTo(gx, m.y + 6);
          ctx.lineTo(gx, m.y + m.h - 6);
          ctx.stroke();
        }
        // Cracks
        ctx.strokeStyle = 'rgba(200, 225, 240, 0.35)';
        ctx.beginPath();
        ctx.moveTo(m.x + 28, m.y + 8);
        ctx.lineTo(m.x + 56, m.y + 28);
        ctx.lineTo(m.x + 42, m.y + 44);
        ctx.stroke();
      } else if (m.type === 'turbine') {
        // Massive corroded solar core generator
        ctx.fillStyle = '#3f271a';
        ctx.fillRect(m.x, m.y, m.w, m.h);
        ctx.strokeStyle = '#754629';
        ctx.lineWidth = 3;
        ctx.strokeRect(m.x + 2, m.y + 2, m.w - 4, m.h - 4);
        // Core ring
        const cx = m.x + m.w / 2;
        const cy = m.y + m.h / 2;
        ctx.fillStyle = '#181c20';
        ctx.beginPath();
        ctx.arc(cx, cy, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(245, 176, 65, 0.45)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, 26, elapsedTime * 0.4, elapsedTime * 0.4 + Math.PI * 1.4);
        ctx.stroke();
      } else if (m.type === 'batteryBank' || m.type === 'transformer') {
        ctx.fillStyle = '#39281f';
        ctx.fillRect(m.x, m.y, m.w, m.h);
        ctx.strokeStyle = '#6e452b';
        ctx.lineWidth = 2;
        ctx.strokeRect(m.x + 2, m.y + 2, m.w - 4, m.h - 4);
        ctx.fillStyle = '#24292e';
        for (let py = m.y + 14; py < m.y + m.h - 14; py += 24) {
          ctx.fillRect(m.x + 8, py, m.w - 16, 12);
        }
      } else if (m.type === 'pipes') {
        ctx.fillStyle = '#4f311e';
        ctx.fillRect(m.x, m.y + 8, m.w, m.h - 16);
        ctx.fillStyle = '#2e241f';
        ctx.fillRect(m.x + 12, m.y, 14, m.h);
        ctx.fillRect(m.x + m.w - 26, m.y, 14, m.h);
      } else {
        // Rusty control console
        ctx.fillStyle = '#2a2f34';
        ctx.fillRect(m.x, m.y, m.w, m.h);
        ctx.strokeStyle = '#5c412c';
        ctx.lineWidth = 2;
        ctx.strokeRect(m.x + 1, m.y + 1, m.w - 2, m.h - 2);
        ctx.fillStyle = Math.sin(elapsedTime * 5 + m.x) > 0.2 ? '#4d9b6f' : '#263b30';
        ctx.fillRect(m.x + 12, m.y + 12, 10, 6);
        ctx.fillStyle = '#b54534';
        ctx.fillRect(m.x + 28, m.y + 12, 10, 6);
      }
    }
  }

  function drawExitDoor() {
    const powered = player && player.cellsCollected >= 3;
    ctx.fillStyle = powered ? '#1e4a32' : '#3a1d1d';
    ctx.fillRect(exitDoor.x, exitDoor.y, exitDoor.w, exitDoor.h);
    ctx.strokeStyle = powered ? '#7ef2a6' : '#c44b4b';
    ctx.lineWidth = 3;
    ctx.strokeRect(exitDoor.x, exitDoor.y, exitDoor.w, exitDoor.h);

    ctx.fillStyle = powered ? '#98f7ba' : '#e07b7b';
    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(powered ? 'AIRLOCK UNLOCKED' : 'AIRLOCK LOCKED', exitDoor.x + exitDoor.w / 2, exitDoor.y + 20);
  }

  function drawPickups() {
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5);

    // Solar Fusion Cells
    for (const c of cells) {
      if (c.collected) continue;
      const glow = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, 34 + pulse * 10);
      glow.addColorStop(0, 'rgba(255, 210, 95, 0.75)');
      glow.addColorStop(1, 'rgba(255, 160, 40, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f5b041';
      ctx.strokeStyle = '#fff3c4';
      ctx.lineWidth = 2;
      ctx.fillRect(c.x - 10, c.y - 14, 20, 28);
      ctx.strokeRect(c.x - 10, c.y - 14, 20, 28);
      ctx.fillStyle = '#fff6d6';
      ctx.fillRect(c.x - 6, c.y - 6, 12, 12);
    }

    // Spare Batteries
    for (const b of batteries) {
      if (b.collected) continue;
      ctx.fillStyle = 'rgba(103, 216, 239, 0.35)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 18 + pulse * 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#2d4e5a';
      ctx.strokeStyle = '#67d8ef';
      ctx.lineWidth = 1.5;
      ctx.fillRect(b.x - 7, b.y - 10, 14, 20);
      ctx.strokeRect(b.x - 7, b.y - 10, 14, 20);
      ctx.fillStyle = '#67d8ef';
      ctx.fillRect(b.x - 4, b.y - 13, 8, 3);
    }
  }

  function drawEntity() {
    ctx.save();
    ctx.translate(entity.x, entity.y);

    // Shadowy aura
    const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, 46 + Math.sin(entity.pulse) * 6);
    aura.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
    aura.addColorStop(0.55, 'rgba(15, 5, 8, 0.65)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(entity.angle);
    // Elongated dark silhouette
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing eyes
    ctx.fillStyle = entity.state === 'chase' ? '#ff3b30' : '#f29f67';
    ctx.beginPath();
    ctx.arc(10, -5, 2.8, 0, Math.PI * 2);
    ctx.arc(10, 5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);

    // Shoulders
    ctx.fillStyle = '#2c3d47';
    ctx.strokeStyle = '#698391';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Helmet / head
    ctx.fillStyle = '#d1a858';
    ctx.beginPath();
    ctx.arc(2, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();

    // Flashlight
    ctx.fillStyle = '#1b1e22';
    ctx.fillRect(10, 6, 12, 5);
    if (player.flashlightOn) {
      ctx.fillStyle = '#fff5cc';
      ctx.fillRect(21, 6.5, 3, 4);
    }

    ctx.restore();
  }

  function drawParticlesAndDust() {
    for (const m of dustMotes) {
      ctx.fillStyle = `rgba(200, 215, 225, ${m.alpha})`;
      ctx.fillRect(m.x, m.y, m.size, m.size);
    }

    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  // Level 2: Abandoned Factory rusty gears & drifting fog
  const factoryGears = [
    { x: 640, y: 630, r: 46, teeth: 10, speed: 0.22 },
    { x: 1250, y: 670, r: 54, teeth: 12, speed: -0.18 },
    { x: 960, y: 990, r: 38, teeth: 8, speed: 0.3 },
    { x: 320, y: 840, r: 42, teeth: 9, speed: -0.12 },
    { x: 1620, y: 520, r: 48, teeth: 11, speed: 0.14 }
  ];

  const fogClouds = Array.from({ length: 14 }, (_, i) => ({
    x: (i * 193) % WORLD_W,
    y: (i * 137) % WORLD_H,
    r: 190 + (i % 4) * 65,
    speed: 14 + (i % 3) * 8,
    alpha: 0.08 + (i % 3) * 0.03
  }));

  // Environmental animations: swinging chains & unexpectedly moving mechanical arms
  const swingingChains = [
    { x: 520, y: 460, len: 92, phase: 0.2 },
    { x: 1090, y: 440, len: 108, phase: 1.8 },
    { x: 1410, y: 510, len: 86, phase: 3.1 },
    { x: 760, y: 880, len: 96, phase: 4.5 }
  ];

  const mechanicalArms = [
    { x: 740, y: 615, len: 82, angle: 0, targetAngle: 0, timer: 2.2 },
    { x: 1180, y: 660, len: 86, angle: Math.PI, targetAngle: Math.PI, timer: 3.1 }
  ];

  function updateEnvHazards(dt) {
    for (const arm of mechanicalArms) {
      arm.timer -= dt;
      if (arm.timer <= 0) {
        arm.timer = 1.4 + Math.random() * 2.6;
        arm.targetAngle = Math.random() * Math.PI * 2;
      }
      let diff = arm.targetAngle - arm.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      arm.angle += diff * Math.min(1, dt * 4.5);

      // Collision detection against the player for the moving mechanical arm tip
      if (player && mode === 'playing') {
        const tipX = arm.x + Math.cos(arm.angle) * arm.len;
        const tipY = arm.y + Math.sin(arm.angle) * arm.len;
        const dist = Math.hypot(player.x - tipX, player.y - tipY);
        if (dist < player.r + 14) {
          const pushAng = Math.atan2(player.y - tipY, player.x - tipX);
          player.vx += Math.cos(pushAng) * 260;
          player.vy += Math.sin(pushAng) * 260;
          screenShake = Math.max(screenShake, 7);
          emitSparks(tipX, tipY, 8);
          audio.playSpark();
        }
      }
    }
  }

  function drawEnvHazards() {
    // Swinging overhead chains (sway stronger during wind gusts)
    const windBoost = wind.gustActive ? 0.24 : 0.08;
    for (const ch of swingingChains) {
      const sway = Math.sin(elapsedTime * (wind.gustActive ? 3.2 : 1.5) + ch.phase) * windBoost;
      const ex = ch.x + Math.sin(sway) * ch.len;
      const ey = ch.y + Math.cos(sway) * ch.len;
      ctx.save();
      ctx.strokeStyle = 'rgba(110, 92, 78, 0.72)';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(ch.x, ch.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#4a3528';
      ctx.beginPath();
      ctx.arc(ex, ey, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Articulated rusty mechanical arms with collision claw tips
    for (const arm of mechanicalArms) {
      const tipX = arm.x + Math.cos(arm.angle) * arm.len;
      const tipY = arm.y + Math.sin(arm.angle) * arm.len;
      ctx.save();
      // Base mount
      ctx.fillStyle = '#2d231d';
      ctx.strokeStyle = '#8c5630';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(arm.x, arm.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hydraulic arm strut
      ctx.strokeStyle = '#6e4930';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(arm.x, arm.y);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Hazard claw tip
      ctx.fillStyle = '#d96b38';
      ctx.beginPath();
      ctx.arc(tipX, tipY, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffe08a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFactoryDetails() {
    // Rotating & jammed rusty gears embedded in the floor (faster when machinery is restored)
    for (const g of factoryGears) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(elapsedTime * g.speed * (machineryRestored ? 3.2 : 1));
      ctx.fillStyle = '#332219';
      ctx.strokeStyle = '#6e4529';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, g.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      for (let t = 0; t < g.teeth; t++) {
        const a = (t / g.teeth) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = '#4a2f1f';
        ctx.fillRect(g.r - 4, -6, 12, 12);
        ctx.restore();
      }

      ctx.fillStyle = '#14171a';
      ctx.beginPath();
      ctx.arc(0, 0, g.r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawAtmosphericFog(offsetX, offsetY) {
    if (currentLevel !== 2) return;
    ctx.save();
    for (const f of fogClouds) {
      const fx = ((f.x + elapsedTime * f.speed) % (WORLD_W + 300)) - 150 + offsetX;
      const fy = f.y + offsetY;
      const grad = ctx.createRadialGradient(fx, fy, 15, fx, fy, f.r);
      grad.addColorStop(0, `rgba(115, 130, 145, ${f.alpha})`);
      grad.addColorStop(1, 'rgba(20, 26, 32, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawLighting(offsetX, offsetY) {
    lctx.globalCompositeOperation = 'source-over';
    lctx.fillStyle = currentLevel === 2 ? 'rgba(3, 5, 8, 0.96)' : 'rgba(4, 6, 9, 0.92)';
    lctx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);

    lctx.globalCompositeOperation = 'destination-out';

    // Cut out moonlight near broken windows
    for (const win of brokenWindows) {
      const wx = win.x + (win.dir === 'south' ? win.w / 2 : 0) + offsetX;
      const wy = win.y + (win.dir === 'south' ? 95 : win.w / 2) + offsetY;
      const g = lctx.createRadialGradient(wx, wy, 15, wx, wy, 200);
      g.addColorStop(0, 'rgba(0,0,0,0.72)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(wx, wy, 200, 0, Math.PI * 2);
      lctx.fill();
    }

    // Cut out emergency beacons
    const flicker = 0.85 + 0.15 * Math.sin(elapsedTime * 7);
    for (const b of beacons) {
      const bx = b.x + offsetX;
      const by = b.y + offsetY;
      const g = lctx.createRadialGradient(bx, by, 10, bx, by, b.r * flicker);
      g.addColorStop(0, 'rgba(0,0,0,0.65)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(bx, by, b.r, 0, Math.PI * 2);
      lctx.fill();
    }

    // Cut out glow around uncollected solar cells
    if (player) {
      for (const c of cells) {
        if (c.collected) continue;
        const cx = c.x + offsetX;
        const cy = c.y + offsetY;
        const g = lctx.createRadialGradient(cx, cy, 4, cx, cy, 110);
        g.addColorStop(0, 'rgba(0,0,0,0.8)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(cx, cy, 110, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    // Cut out soft glow around the 3 parabolic mirrors
    for (const m of parabolicMirrors) {
      const mx = m.x + offsetX;
      const my = m.y + offsetY;
      const g = lctx.createRadialGradient(mx, my, 8, mx, my, 125);
      g.addColorStop(0, 'rgba(0,0,0,0.72)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(mx, my, 125, 0, Math.PI * 2);
      lctx.fill();
    }

    // Cut out light along the live sunlight beam
    lctx.lineCap = 'round';
    lctx.strokeStyle = 'rgba(0,0,0,0.68)';
    lctx.lineWidth = 56;
    for (const seg of beamSegments) {
      lctx.beginPath();
      lctx.moveTo(seg.x1 + offsetX, seg.y1 + offsetY);
      lctx.lineTo(seg.x2 + offsetX, seg.y2 + offsetY);
      lctx.stroke();
    }

    // Player ambient visibility & flashlight cone
    if (player && mode === 'playing') {
      const px = player.x + offsetX;
      const py = player.y + offsetY;

      const selfGlow = lctx.createRadialGradient(px, py, 10, px, py, 110);
      selfGlow.addColorStop(0, 'rgba(0,0,0,0.88)');
      selfGlow.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = selfGlow;
      lctx.beginPath();
      lctx.arc(px, py, 110, 0, Math.PI * 2);
      lctx.fill();

      if (player.flashlightOn && player.battery > 0) {
        // Subtle horror micro-flicker (more intense when battery is low)
        const eerieBlink = Math.sin(elapsedTime * 19) > 0.965 ? 0.48 : 1;
        const lowFlicker = player.battery < 25 && Math.sin(elapsedTime * 34) > 0.42 ? 0.32 : 1;
        const coneLen = 430 * lowFlicker * eerieBlink;
        const spread = 0.42;
        const grad = lctx.createRadialGradient(px, py, 12, px, py, coneLen);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.7, 'rgba(0,0,0,0.85)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = grad;
        lctx.beginPath();
        lctx.moveTo(px, py);
        lctx.arc(px, py, coneLen, player.angle - spread, player.angle + spread);
        lctx.closePath();
        lctx.fill();
      }
    }

    // Composite darkness layer
    ctx.drawImage(lightCanvas, 0, 0);

    // Subtle red emergency beacon tint on top
    for (const b of beacons) {
      const bx = b.x + offsetX;
      const by = b.y + offsetY;
      const g = ctx.createRadialGradient(bx, by, 4, bx, by, b.r * 0.75);
      g.addColorStop(0, b.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, b.r * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const sx = screenShake > 0 ? (Math.random() - 0.5) * screenShake : 0;
    const sy = screenShake > 0 ? (Math.random() - 0.5) * screenShake : 0;
    const offsetX = Math.round(canvas.width / 2 - camera.x + sx);
    const offsetY = Math.round(canvas.height / 2 - camera.y + sy);

    ctx.save();
    ctx.translate(offsetX, offsetY);

    drawFloor();
    drawFactoryDetails();
    drawBrokenWindowsAndGlass();
    drawExitDoor();
    drawWalls();
    drawMachinery();
    drawMovingObstacles();
    drawEnvHazards();
    drawMirrors();
    drawMirrorSwitch();
    drawSeqSwitches();
    drawSunlightAndReceiver();
    drawPickups();
    if (entity) drawEntity();
    if (player) drawPlayer();
    drawParticlesAndDust();

    ctx.restore();

    drawLighting(offsetX, offsetY);
    drawAtmosphericFog(offsetX, offsetY);
    drawWindWarningOverlay();
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTime) / 1000 || 0.016);
    lastTime = ts;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Event listeners
  window.addEventListener('resize', resize);

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyF' && mode === 'playing') {
      if (player.battery > 0) {
        player.flashlightOn = !player.flashlightOn;
        audio.playClick();
      }
    } else if (e.code === 'KeyE' && mode === 'playing') {
      triggerInteract();
    } else if (e.code === 'KeyM') {
      audio.init();
      audio.setMuted(!audio.muted);
    }
  });

  window.addEventListener('keyup', (e) => keys.delete(e.code));

  window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (mode === 'playing' && player.battery > 0) {
      player.flashlightOn = !player.flashlightOn;
      audio.playClick();
    }
  });

  muteBtn.addEventListener('click', () => {
    audio.init();
    audio.setMuted(!audio.muted);
  });

  const tutorialPanel = document.getElementById('tutorial-panel');
  const tutorialToggle = document.getElementById('tutorial-toggle');
  if (tutorialToggle && tutorialPanel) {
    tutorialToggle.addEventListener('click', () => {
      const collapsed = tutorialPanel.classList.toggle('collapsed');
      tutorialToggle.textContent = collapsed ? 'SHOW' : 'HIDE';
    });
  }

  function startGame(level = currentLevel) {
    currentLevel = level;
    audio.init();
    resetGame();
    if (currentLevel === 2) {
      parabolicMirrors[0].rotation = 20;
      parabolicMirrors[1].rotation = 115;
      parabolicMirrors[2].rotation = 225;
      showToast('LEVEL 2: Abandoned Factory — Activate R1, R2, and R3.', 3.8);
    }
    for (const rec of solarReceivers) {
      rec.charge = 0;
      rec.powered = false;
      rec.hit = false;
    }
    mode = 'playing';
    titleScreen.classList.add('hidden');
    gameoverScreen.classList.add('hidden');
    victoryScreen.classList.add('hidden');
    hud.classList.remove('hidden');
    damageFlash.style.opacity = '0';
  }

  startBtn.addEventListener('click', () => startGame(1));
  const startL2Btn = document.getElementById('start-level2-btn');
  if (startL2Btn) startL2Btn.addEventListener('click', () => startGame(2));
  const nextLevelBtn = document.getElementById('next-level-btn');
  if (nextLevelBtn) nextLevelBtn.addEventListener('click', () => startGame(2));
  retryBtn.addEventListener('click', () => startGame(currentLevel));
  playAgainBtn.addEventListener('click', () => startGame(currentLevel));

  // Init
  resize();
  initDustAndDecals();
  resetGame();
  requestAnimationFrame(loop);
})();

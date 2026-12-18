(() => {
  "use strict";

  // ===================== CONSTANTS & CONFIG =====================
  const WORLD_W = 2500;
  const WORLD_H = 1650;
  const TOTAL_LAPS = 3;
  const ROAD_HALF = 96;
  const CURB_W = 15;
  const WALL_HALF = 162;

  const KART_PRESETS = [
    { id: "rojo", name: "Rojo", color: "#ff3d00", accent: "#ffea00", top: 470, accel: 340, grip: 1.0, stat: "Equilibrado" },
    { id: "azul", name: "Azul", color: "#00b0ff", accent: "#e0f7fa", top: 482, accel: 325, grip: 0.96, stat: "Velocidad +" },
    { id: "verde", name: "Verde", color: "#00e676", accent: "#fff59d", top: 460, accel: 360, grip: 1.06, stat: "Aceleración +" },
    { id: "rosa", name: "Rosa", color: "#ff4081", accent: "#ffffff", top: 464, accel: 350, grip: 1.05, stat: "Derrape +" },
    { id: "dorado", name: "Dorado", color: "#ffb300", accent: "#263238", top: 478, accel: 334, grip: 0.99, stat: "Turbo +" },
    { id: "morado", name: "Morado", color: "#aa00ff", accent: "#00e5ff", top: 474, accel: 338, grip: 1.01, stat: "Control +" },
  ];

  const ITEMS = {
    mushroom: { id: "mushroom", icon: "🍄", label: "TURBO" },
    green_shell: { id: "green_shell", icon: "🐢", label: "VERDE" },
    red_shell: { id: "red_shell", icon: "🎯", label: "ROJO" },
    shield: { id: "shield", icon: "🛡️", label: "ESCUDO" },
  };

  // Closed-circuit control points (validated >400px non-adjacent clearance)
  const CONTROL_POINTS = [
    [680, 1340],
    [1180, 1340],
    [1740, 1340],
    [2080, 1180],
    [2140, 840],
    [1940, 580],
    [1660, 740],
    [1380, 620],
    [1440, 290],
    [1060, 230],
    [680, 310],
    [400, 540],
    [340, 880],
    [460, 1180],
  ];

  // ===================== DOM REFERENCES =====================
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const minimapCanvas = document.getElementById("minimap");
  const mctx = minimapCanvas.getContext("2d");

  const hudEl = document.getElementById("hud");
  const hudPosNum = document.getElementById("hud-pos-num");
  const hudLapVal = document.getElementById("hud-lap-val");
  const hudTimeVal = document.getElementById("hud-time-val");
  const hudItemSlot = document.getElementById("hud-item-slot");
  const hudItemIcon = document.getElementById("hud-item-icon");
  const hudItemLabel = document.getElementById("hud-item-label");
  const hudDriftBar = document.getElementById("hud-drift-bar");
  const hudDriftFill = document.getElementById("hud-drift-fill");
  const hudToast = document.getElementById("hud-toast");
  const wrongWayEl = document.getElementById("wrong-way");

  const countdownEl = document.getElementById("countdown");
  const menuScreen = document.getElementById("menu-screen");
  const pauseScreen = document.getElementById("pause-screen");
  const resultsScreen = document.getElementById("results-screen");
  const kartSelectorEl = document.getElementById("kart-selector");
  const optAutoGas = document.getElementById("opt-auto-gas");
  const optSfx = document.getElementById("opt-sfx");

  const btnItem = document.getElementById("btn-item");
  const btnItemIcon = document.getElementById("btn-item-icon");
  const btnMute = document.getElementById("btn-mute");

  // ===================== AUDIO ENGINE (SYNTHETIC SFX) =====================
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.engineOsc = null;
      this.engineGain = null;
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.engineOsc && this.ctx) {
        this.engineOsc = this.ctx.createOscillator();
        this.engineGain = this.ctx.createGain();
        this.engineOsc.type = "sawtooth";
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 280;
        this.engineOsc.connect(filter);
        filter.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);
        this.engineGain.gain.value = 0;
        this.engineOsc.start();
      }
    }

    setEnabled(flag) {
      this.enabled = flag;
      btnMute.textContent = flag ? "🔊" : "🔇";
      optSfx.checked = flag;
      if (!flag && this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
    }

    updateEngine(speedRatio, active, boosting) {
      if (!this.ctx || !this.engineGain || !this.engineOsc) return;
      const now = this.ctx.currentTime;
      if (!this.enabled || !active) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.06);
        return;
      }
      const clamped = Math.max(0, Math.min(1.4, speedRatio));
      const freq = 58 + clamped * 92 + (boosting ? 38 : 0);
      this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.025 + clamped * 0.022, now, 0.06);
    }

    beep(freq, dur = 0.12, type = "triangle", vol = 0.08, slideTo = null) {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    countdown(go) {
      if (go) {
        this.beep(660, 0.28, "square", 0.09, 880);
      } else {
        this.beep(440, 0.15, "triangle", 0.08);
      }
    }

    driftTier(tier) {
      const f = tier === 1 ? 520 : tier === 2 ? 700 : 940;
      this.beep(f, 0.09, "sine", 0.07, f * 1.2);
    }

    boost(power = 1) {
      this.beep(220, 0.26, "sawtooth", 0.07, 680 * Math.min(1.4, power));
    }

    pickupTick() {
      this.beep(780, 0.04, "square", 0.03);
    }

    pickupReady() {
      this.beep(523, 0.09, "triangle", 0.08);
      setTimeout(() => this.beep(659, 0.09, "triangle", 0.08), 80);
      setTimeout(() => this.beep(784, 0.14, "triangle", 0.08), 160);
    }

    throwShell() {
      this.beep(480, 0.14, "sawtooth", 0.08, 170);
    }

    hit() {
      this.beep(160, 0.26, "sawtooth", 0.11, 55);
    }

    shield() {
      this.beep(420, 0.18, "sine", 0.08, 840);
      setTimeout(() => this.beep(620, 0.18, "sine", 0.06, 980), 90);
    }

    lap() {
      this.beep(587, 0.1, "triangle", 0.08);
      setTimeout(() => this.beep(784, 0.18, "triangle", 0.08), 100);
    }

    finish(won) {
      const notes = won ? [523, 659, 784, 1046] : [440, 392, 349, 392];
      notes.forEach((n, idx) => {
        setTimeout(() => this.beep(n, idx === 3 ? 0.34 : 0.12, "triangle", 0.09), idx * 120);
      });
    }
  }

  const sfx = new SoundEngine();

  // ===================== TRACK BUILDER =====================
  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    ];
  }

  function buildTrack() {
    const raw = [];
    const n = CONTROL_POINTS.length;
    for (let i = 0; i < n; i++) {
      const p0 = CONTROL_POINTS[(i - 1 + n) % n];
      const p1 = CONTROL_POINTS[i];
      const p2 = CONTROL_POINTS[(i + 1) % n];
      const p3 = CONTROL_POINTS[(i + 2) % n];
      for (let s = 0; s < 22; s++) {
        raw.push(catmullRom(p0, p1, p2, p3, s / 22));
      }
    }

    // Arc-length resample to evenly spaced waypoints
    const cum = [0];
    for (let i = 1; i <= raw.length; i++) {
      const a = raw[i - 1];
      const b = raw[i % raw.length];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const totalLen = cum[cum.length - 1];
    const count = 180;
    const points = [];
    let j = 0;
    for (let i = 0; i < count; i++) {
      const target = (i / count) * totalLen;
      while (j < raw.length - 1 && cum[j + 1] < target) j++;
      const segLen = Math.max(0.0001, cum[j + 1] - cum[j]);
      const t = (target - cum[j]) / segLen;
      const a = raw[j];
      const b = raw[(j + 1) % raw.length];
      points.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t });
    }

    // Compute tangents & normals
    for (let i = 0; i < count; i++) {
      const prev = points[(i - 1 + count) % count];
      const next = points[(i + 1) % count];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      points[i].tx = dx / len;
      points[i].ty = dy / len;
      points[i].nx = -dy / len;
      points[i].ny = dx / len;
      points[i].angle = Math.atan2(dy, dx);
    }

    return { points, count, totalLen };
  }

  const track = buildTrack();

  // Boost pads on selected segments
  const boostPads = [16, 62, 118, 152].map((idx) => {
    const p = track.points[idx];
    return { x: p.x, y: p.y, angle: p.angle, idx, r: 34 };
  });

  // Respawnable item box clusters (4 sets across the circuit)
  const itemBoxes = [];
  [26, 76, 108, 142].forEach((idx) => {
    const p = track.points[idx];
    [-54, 0, 54].forEach((lat, k) => {
      itemBoxes.push({
        x: p.x + p.nx * lat,
        y: p.y + p.ny * lat,
        respawn: 0,
        phase: k * 1.4 + idx * 0.1,
      });
    });
  });

  function closestTrackInfo(x, y, hintIdx = -1) {
    const pts = track.points;
    const n = track.count;
    let bestIdx = 0;
    let bestD2 = Infinity;

    if (hintIdx >= 0) {
      for (let off = -12; off <= 12; off++) {
        const i = (hintIdx + off + n) % n;
        const dx = x - pts[i].x;
        const dy = y - pts[i].y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
      // Fallback full scan if far from hint
      if (bestD2 > WALL_HALF * WALL_HALF * 1.4) {
        for (let i = 0; i < n; i++) {
          const dx = x - pts[i].x;
          const dy = y - pts[i].y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        const dx = x - pts[i].x;
        const dy = y - pts[i].y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
    }

    const p = pts[bestIdx];
    const dist = Math.sqrt(bestD2);
    const side = (x - p.x) * p.nx + (y - p.y) * p.ny;
    return { idx: bestIdx, point: p, dist, side };
  }

  // ===================== PRE-RENDERED STATIC TRACK CANVAS =====================
  const trackCanvas = document.createElement("canvas");
  trackCanvas.width = WORLD_W;
  trackCanvas.height = WORLD_H;
  const tctx = trackCanvas.getContext("2d");

  function traceCenterline(c) {
    c.beginPath();
    const pts = track.points;
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.closePath();
  }

  function renderStaticTrack() {
    // 1. Vibrant mowed grass stripes
    tctx.fillStyle = "#2e7d32";
    tctx.fillRect(0, 0, WORLD_W, WORLD_H);
    tctx.fillStyle = "#388e3c";
    for (let x = -WORLD_H; x < WORLD_W + WORLD_H; x += 120) {
      tctx.beginPath();
      tctx.moveTo(x, 0);
      tctx.lineTo(x + 60, 0);
      tctx.lineTo(x + 60 - 400, WORLD_H);
      tctx.lineTo(x - 400, WORLD_H);
      tctx.closePath();
      tctx.fill();
    }

    // 2. Decorative pond
    tctx.save();
    tctx.fillStyle = "#c8b37b";
    tctx.beginPath();
    tctx.ellipse(980, 880, 195, 130, -0.18, 0, Math.PI * 2);
    tctx.fill();
    tctx.fillStyle = "#0288d1";
    tctx.beginPath();
    tctx.ellipse(980, 880, 175, 112, -0.18, 0, Math.PI * 2);
    tctx.fill();
    tctx.fillStyle = "#29b6f6";
    tctx.beginPath();
    tctx.ellipse(945, 855, 100, 48, -0.2, 0, Math.PI * 2);
    tctx.fill();
    tctx.restore();

    // 3. Outer barrier shadow & wall ring
    tctx.lineJoin = "round";
    tctx.lineCap = "round";
    traceCenterline(tctx);
    tctx.strokeStyle = "rgba(0,0,0,0.28)";
    tctx.lineWidth = WALL_HALF * 2 + 34;
    tctx.stroke();

    traceCenterline(tctx);
    tctx.strokeStyle = "#f5f5f5";
    tctx.lineWidth = WALL_HALF * 2 + 18;
    tctx.stroke();

    traceCenterline(tctx);
    tctx.strokeStyle = "#d32f2f";
    tctx.lineWidth = WALL_HALF * 2 + 16;
    tctx.setLineDash([42, 42]);
    tctx.stroke();
    tctx.setLineDash([]);

    // 4. Off-track gravel/sand runoff
    traceCenterline(tctx);
    tctx.strokeStyle = "#c9a66b";
    tctx.lineWidth = WALL_HALF * 2;
    tctx.stroke();

    // Soft inner grass patch next to curb
    traceCenterline(tctx);
    tctx.strokeStyle = "#66bb6a";
    tctx.lineWidth = (ROAD_HALF + CURB_W + 24) * 2;
    tctx.stroke();

    // 5. Red-white rumble curbs
    traceCenterline(tctx);
    tctx.strokeStyle = "#ffffff";
    tctx.lineWidth = (ROAD_HALF + CURB_W) * 2;
    tctx.stroke();

    traceCenterline(tctx);
    tctx.strokeStyle = "#e53935";
    tctx.lineWidth = (ROAD_HALF + CURB_W) * 2;
    tctx.setLineDash([28, 28]);
    tctx.stroke();
    tctx.setLineDash([]);

    // 6. Main asphalt road
    traceCenterline(tctx);
    tctx.strokeStyle = "#37474f";
    tctx.lineWidth = ROAD_HALF * 2;
    tctx.stroke();

    // Slightly lighter inner racing surface
    traceCenterline(tctx);
    tctx.strokeStyle = "#455a64";
    tctx.lineWidth = ROAD_HALF * 2 - 20;
    tctx.stroke();

    // Subtle white road edge lines
    traceCenterline(tctx);
    tctx.strokeStyle = "rgba(255,255,255,0.65)";
    tctx.lineWidth = ROAD_HALF * 2 - 6;
    tctx.stroke();
    traceCenterline(tctx);
    tctx.strokeStyle = "#455a64";
    tctx.lineWidth = ROAD_HALF * 2 - 14;
    tctx.stroke();

    // 7. Dashed yellow centerline
    traceCenterline(tctx);
    tctx.strokeStyle = "rgba(255,234,0,0.45)";
    tctx.lineWidth = 4;
    tctx.setLineDash([26, 28]);
    tctx.stroke();
    tctx.setLineDash([]);

    // 8. Checkered Start / Finish Line
    const s = track.points[0];
    tctx.save();
    tctx.translate(s.x, s.y);
    tctx.rotate(s.angle);
    const sq = 16;
    for (let row = 0; row < 2; row++) {
      for (let col = -6; col < 6; col++) {
        tctx.fillStyle = (row + col) % 2 === 0 ? "#ffffff" : "#111111";
        tctx.fillRect((row - 1) * sq, col * sq, sq, sq);
      }
    }
    // Gantry pillars
    tctx.fillStyle = "#ffca28";
    tctx.fillRect(-10, -ROAD_HALF - 18, 20, 14);
    tctx.fillRect(-10, ROAD_HALF + 4, 20, 14);
    tctx.restore();

    // 9. Grandstands near start/finish
    tctx.save();
    tctx.translate(920, 1555);
    tctx.fillStyle = "#263238";
    tctx.fillRect(-200, -32, 400, 64);
    const seatColors = ["#ef5350", "#42a5f5", "#ffca28", "#66bb6a", "#ab47bc", "#ffffff"];
    for (let r = 0; r < 3; r++) {
      for (let c = -180; c < 180; c += 22) {
        tctx.fillStyle = seatColors[Math.abs((c * 3 + r * 7) % seatColors.length)];
        tctx.beginPath();
        tctx.arc(c, -18 + r * 18, 5, 0, Math.PI * 2);
        tctx.fill();
      }
    }
    tctx.restore();

    // 10. Decorative trees safely outside track walls
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 85; i++) {
      const tx = 80 + rand() * (WORLD_W - 160);
      const ty = 80 + rand() * (WORLD_H - 160);
      if (Math.hypot((tx - 980) / 230, (ty - 880) / 160) < 1.05) continue;
      if (tx > 660 && tx < 1180 && ty > 1490) continue;
      const info = closestTrackInfo(tx, ty);
      if (info.dist < WALL_HALF + 48) continue;

      const rad = 20 + rand() * 14;
      tctx.fillStyle = "rgba(0,0,0,0.2)";
      tctx.beginPath();
      tctx.arc(tx + 6, ty + 8, rad, 0, Math.PI * 2);
      tctx.fill();

      tctx.fillStyle = rand() > 0.5 ? "#1b5e20" : "#2e7d32";
      tctx.beginPath();
      tctx.arc(tx, ty, rad, 0, Math.PI * 2);
      tctx.fill();

      tctx.fillStyle = "#4caf50";
      tctx.beginPath();
      tctx.arc(tx - rad * 0.25, ty - rad * 0.25, rad * 0.55, 0, Math.PI * 2);
      tctx.fill();
    }
  }

  renderStaticTrack();

  // ===================== GAME STATE =====================
  let state = "menu"; // menu | countdown | racing | paused | finished
  let selectedKartIdx = 0;
  let karts = [];
  let projectiles = [];
  let particles = [];
  let skidMarks = [];
  let confetti = [];
  let raceTime = 0;
  let countdownTimer = 0;
  let lastCountdownBeep = 4;
  let toastTimer = 0;
  let itemRouletteTimer = 0;
  let pendingItemId = null;
  let cam = { x: 700, y: 1340, zoom: 1.0 };

  const input = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    drift: false,
  };

  // ===================== MENU & KART SELECTOR =====================
  function buildKartSelector() {
    kartSelectorEl.innerHTML = "";
    KART_PRESETS.forEach((preset, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "kart-card" + (idx === selectedKartIdx ? " selected" : "");
      btn.innerHTML = `
        <div class="kart-swatch" style="background:${preset.color};"></div>
        <div class="kart-name">${preset.name}</div>
        <div class="kart-stat">${preset.stat}</div>
      `;
      btn.addEventListener("click", () => {
        sfx.unlock();
        sfx.beep(520, 0.06, "triangle", 0.06);
        selectedKartIdx = idx;
        document.querySelectorAll(".kart-card").forEach((el, i) => {
          el.classList.toggle("selected", i === idx);
        });
      });
      kartSelectorEl.appendChild(btn);
    });
  }

  buildKartSelector();

  // ===================== KART CREATION =====================
  function createKarts() {
    const startIdx = track.count - 4;
    const playerPreset = KART_PRESETS[selectedKartIdx];
    const aiPresets = KART_PRESETS.filter((_, i) => i !== selectedKartIdx);

    const grid = [
      { preset: playerPreset, isPlayer: true },
      ...aiPresets.map((p) => ({ preset: p, isPlayer: false })),
    ];

    // Place player on slot 5 (front-ish mid-pack feel for exciting overtakes)
    const ordered = [grid[1], grid[2], grid[3], grid[4], grid[0], grid[5]];

    karts = ordered.map((entry, slot) => {
      const row = Math.floor(slot / 2);
      const col = slot % 2 === 0 ? -36 : 36;
      const wpIdx = (startIdx - row * 2 + track.count) % track.count;
      const p = track.points[wpIdx];
      return {
        id: slot,
        name: entry.isPlayer ? "TÚ" : entry.preset.name,
        color: entry.preset.color,
        accent: entry.preset.accent,
        isPlayer: entry.isPlayer,
        x: p.x + p.nx * col,
        y: p.y + p.ny * col,
        angle: p.angle,
        vx: 0,
        vy: 0,
        speed: 0,
        topSpeed: entry.preset.top,
        accel: entry.preset.accel,
        grip: entry.preset.grip,
        // Drift & Boost
        drifting: false,
        driftDir: 0,
        driftCharge: 0,
        driftTier: 0,
        boostTimer: 0,
        boostPower: 1,
        hopAnim: 0,
        // Item & Effects
        item: null,
        shieldTimer: 0,
        spinTimer: 0,
        invulnTimer: 0,
        // Race progress
        segIdx: wpIdx,
        lap: 1,
        maxSector: 0,
        wrongWay: false,
        finished: false,
        finishTime: 0,
        rank: slot + 1,
        progress: 0,
        // AI traits
        aiLane: (slot - 2.5) * 20,
        aiSkill: 0.92 + (slot % 4) * 0.032,
        aiItemDelay: 1.5,
      };
    });
  }

  function getPlayer() {
    return karts.find((k) => k.isPlayer);
  }

  // ===================== RACE FLOW =====================
  function startRace() {
    sfx.unlock();
    menuScreen.classList.add("hidden");
    pauseScreen.classList.add("hidden");
    resultsScreen.classList.add("hidden");
    hudEl.classList.remove("hidden");

    projectiles = [];
    particles = [];
    skidMarks = [];
    confetti = [];
    itemBoxes.forEach((b) => (b.respawn = 0));

    createKarts();
    const player = getPlayer();
    cam.x = player.x;
    cam.y = player.y;
    cam.zoom = 1.0;

    raceTime = 0;
    countdownTimer = 3.2;
    lastCountdownBeep = 4;
    itemRouletteTimer = 0;
    pendingItemId = null;
    updateItemHUD(null, false);

    state = "countdown";
    countdownEl.classList.remove("hidden", "go");
    countdownEl.textContent = "3";
    wrongWayEl.classList.add("hidden");
    hudToast.classList.add("hidden");
  }

  function togglePause() {
    if (state === "racing") {
      state = "paused";
      pauseScreen.classList.remove("hidden");
      sfx.updateEngine(0, false, false);
    } else if (state === "paused") {
      state = "racing";
      pauseScreen.classList.add("hidden");
    }
  }

  function goToMenu() {
    state = "menu";
    sfx.updateEngine(0, false, false);
    hudEl.classList.add("hidden");
    pauseScreen.classList.add("hidden");
    resultsScreen.classList.add("hidden");
    countdownEl.classList.add("hidden");
    menuScreen.classList.remove("hidden");
  }

  function showToast(text, dur = 1.3) {
    hudToast.textContent = text;
    hudToast.classList.remove("hidden");
    toastTimer = dur;
  }

  // Android hardware back / lifecycle hooks
  window.onAndroidBack = () => {
    if (state === "racing") togglePause();
    else if (state === "paused" || state === "finished") goToMenu();
  };
  window.onAndroidPause = () => {
    if (state === "racing") togglePause();
  };

  // ===================== ITEMS =====================
  function rollItemForRank(rank) {
    const r = Math.random();
    if (rank === 1) {
      if (r < 0.42) return "green_shell";
      if (r < 0.78) return "shield";
      return "mushroom";
    }
    if (rank <= 3) {
      if (r < 0.30) return "mushroom";
      if (r < 0.60) return "green_shell";
      if (r < 0.80) return "red_shell";
      return "shield";
    }
    if (r < 0.42) return "mushroom";
    if (r < 0.78) return "red_shell";
    if (r < 0.90) return "shield";
    return "green_shell";
  }

  function updateItemHUD(itemId, rolling) {
    hudItemSlot.classList.toggle("rolling", !!rolling);
    if (!itemId) {
      hudItemSlot.classList.add("empty");
      hudItemIcon.textContent = "?";
      hudItemLabel.textContent = "";
      btnItem.classList.add("disabled");
      btnItemIcon.textContent = "⚡";
    } else {
      const def = ITEMS[itemId];
      hudItemSlot.classList.remove("empty");
      hudItemIcon.textContent = def.icon;
      hudItemLabel.textContent = def.label;
      btnItem.classList.remove("disabled");
      btnItemIcon.textContent = def.icon;
    }
  }

  function giveItem(kart) {
    if (kart.item || (kart.isPlayer && itemRouletteTimer > 0)) return;
    const chosen = rollItemForRank(kart.rank);
    if (kart.isPlayer) {
      pendingItemId = chosen;
      itemRouletteTimer = 0.75;
      hudItemSlot.classList.add("rolling");
    } else {
      kart.item = chosen;
      kart.aiItemDelay = 1.0 + Math.random() * 2.2;
    }
  }

  function useItem(kart) {
    if (!kart.item || kart.spinTimer > 0) return;
    const id = kart.item;
    kart.item = null;
    if (kart.isPlayer) updateItemHUD(null, false);

    if (id === "mushroom") {
      kart.boostTimer = 1.35;
      kart.boostPower = 1.48;
      if (kart.isPlayer) {
        sfx.boost(1.4);
        showToast("¡TURBO!", 0.8);
      }
      spawnBurst(kart.x, kart.y, "#ffca28", 14);
    } else if (id === "shield") {
      kart.shieldTimer = 5.5;
      if (kart.isPlayer) {
        sfx.shield();
        showToast("¡ESCUDO!", 0.9);
      }
    } else if (id === "green_shell" || id === "red_shell") {
      const spd = id === "green_shell" ? 760 : 690;
      const fx = Math.cos(kart.angle);
      const fy = Math.sin(kart.angle);
      projectiles.push({
        type: id,
        owner: kart.id,
        x: kart.x + fx * 30,
        y: kart.y + fy * 30,
        vx: fx * spd,
        vy: fy * spd,
        speed: spd,
        bounces: 0,
        life: 6.5,
      });
      if (kart.isPlayer) sfx.throwShell();
    }
  }

  // ===================== PARTICLES =====================
  function spawnParticle(x, y, vx, vy, color, size, life) {
    if (particles.length > 220) particles.shift();
    particles.push({ x, y, vx, vy, color, size, life, maxLife: life });
  }

  function spawnBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 190;
      spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, color, 4 + Math.random() * 4, 0.35 + Math.random() * 0.25);
    }
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const cs = Math.floor((sec * 100) % 100);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
  }

  // ===================== UPDATE SIMULATION =====================
  function updateKart(kart, dt) {
    // Timers
    if (kart.boostTimer > 0) kart.boostTimer = Math.max(0, kart.boostTimer - dt);
    if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
    if (kart.invulnTimer > 0) kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
    if (kart.hopAnim > 0) kart.hopAnim = Math.max(0, kart.hopAnim - dt * 5);

    const trackInfo = closestTrackInfo(kart.x, kart.y, kart.segIdx);
    const onCurb = trackInfo.dist > ROAD_HALF && trackInfo.dist <= ROAD_HALF + CURB_W;
    const offTrack = trackInfo.dist > ROAD_HALF + CURB_W;

    // Spinout handling
    if (kart.spinTimer > 0) {
      kart.spinTimer = Math.max(0, kart.spinTimer - dt);
      kart.drifting = false;
      kart.driftCharge = 0;
      kart.driftTier = 0;
      kart.speed *= Math.pow(0.25, dt);
      kart.vx = Math.cos(kart.angle) * kart.speed;
      kart.vy = Math.sin(kart.angle) * kart.speed;
      kart.x += kart.vx * dt;
      kart.y += kart.vy * dt;
      kart.angle += dt * 11;
      return;
    }

    // Gather controls (player vs AI)
    let steer = 0;
    let throttle = 0;
    let wantDrift = false;

    if (kart.isPlayer && !kart.finished) {
      if (input.left) steer -= 1;
      if (input.right) steer += 1;
      const autoGas = optAutoGas.checked;
      if (input.brake) throttle = -1;
      else if (input.gas || autoGas) throttle = 1;
      wantDrift = input.drift;
    } else {
      // AI waypoint following with gentle rubber-banding
      const look = (trackInfo.idx + 7) % track.count;
      const wp = track.points[look];
      const tx = wp.x + wp.nx * kart.aiLane;
      const ty = wp.y + wp.ny * kart.aiLane;
      const targetAngle = Math.atan2(ty - kart.y, tx - kart.x);
      let diff = targetAngle - kart.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      steer = Math.max(-1, Math.min(1, diff * 2.6));
      throttle = Math.abs(diff) > 0.7 ? 0.68 : 1;

      if (kart.item && !kart.finished) {
        kart.aiItemDelay -= dt;
        if (kart.aiItemDelay <= 0) useItem(kart);
      }
    }

    // Speed targets with off-track slowdown & gentle AI rubber-banding
    let maxSpd = kart.topSpeed;
    if (!kart.isPlayer) {
      const player = getPlayer();
      const gap = kart.progress - player.progress; // positive = AI ahead
      const rubber = Math.max(0.86, Math.min(1.13, 1 - gap * 0.0014));
      maxSpd *= kart.aiSkill * rubber;
    }
    if (offTrack && kart.boostTimer <= 0) maxSpd *= 0.62;
    else if (onCurb) maxSpd *= 0.94;
    if (kart.boostTimer > 0) maxSpd *= kart.boostPower;

    // Acceleration / braking / reverse
    if (throttle > 0) {
      const acc = kart.boostTimer > 0 ? kart.accel * 2.1 : kart.accel;
      kart.speed += acc * throttle * dt;
    } else if (throttle < 0) {
      if (kart.speed > 40) kart.speed -= kart.accel * 1.9 * dt;
      else kart.speed -= kart.accel * 0.85 * dt;
    } else {
      kart.speed *= Math.pow(0.45, dt);
    }

    if (kart.speed > maxSpd) {
      kart.speed += (maxSpd - kart.speed) * Math.min(1, dt * (kart.boostTimer > 0 ? 8 : 3.5));
    }
    if (kart.speed < -140) kart.speed = -140;

    // Drift state & 3-tier mini-turbo charging (Blue -> Orange -> Rainbow)
    const prevTier = kart.driftTier;
    if (wantDrift && kart.speed > 210 && Math.abs(steer) > 0.1 && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = steer > 0 ? 1 : -1;
      kart.driftCharge = 0;
      kart.driftTier = 0;
      kart.hopAnim = 1;
    } else if (!wantDrift && kart.drifting) {
      if (kart.driftTier > 0) {
        const dur = kart.driftTier === 1 ? 0.62 : kart.driftTier === 2 ? 1.05 : 1.55;
        const pwr = kart.driftTier === 1 ? 1.24 : kart.driftTier === 2 ? 1.38 : 1.56;
        kart.boostTimer = Math.max(kart.boostTimer, dur);
        kart.boostPower = Math.max(kart.boostPower, pwr);
        if (kart.isPlayer) {
          sfx.boost(pwr);
          const names = ["", "¡MINI-TURBO!", "¡SUPER-TURBO!", "¡ULTRA-ARCOÍRIS!"];
          showToast(names[kart.driftTier], 0.75);
        }
        const col = kart.driftTier === 1 ? "#00e5ff" : kart.driftTier === 2 ? "#ff9100" : "#ff4081";
        spawnBurst(kart.x, kart.y, col, 10 + kart.driftTier * 4);
      }
      kart.drifting = false;
      kart.driftDir = 0;
      kart.driftCharge = 0;
      kart.driftTier = 0;
    }

    if (kart.drifting) {
      if (kart.speed < 130) {
        kart.drifting = false;
        kart.driftCharge = 0;
        kart.driftTier = 0;
      } else {
        const chargeRate = steer * kart.driftDir > 0 ? 1.25 : 0.7;
        kart.driftCharge += dt * chargeRate;
        if (kart.driftCharge >= 2.25) kart.driftTier = 3;
        else if (kart.driftCharge >= 1.3) kart.driftTier = 2;
        else if (kart.driftCharge >= 0.5) kart.driftTier = 1;
        if (kart.driftTier > prevTier && kart.isPlayer) {
          sfx.driftTier(kart.driftTier);
        }

        // Sparks
        if (Math.random() < 0.75) {
          const backX = kart.x - Math.cos(kart.angle) * 20;
          const backY = kart.y - Math.sin(kart.angle) * 20;
          const rainbow = `hsl(${Math.floor((raceTime * 420) % 360)}, 100%, 60%)`;
          const sparkCol = kart.driftTier === 3 ? rainbow : kart.driftTier === 2 ? "#ff9100" : kart.driftTier === 1 ? "#00e5ff" : "#fff59d";
          spawnParticle(
            backX + (Math.random() - 0.5) * 14,
            backY + (Math.random() - 0.5) * 14,
            -Math.cos(kart.angle) * 60 + (Math.random() - 0.5) * 90,
            -Math.sin(kart.angle) * 60 + (Math.random() - 0.5) * 90,
            sparkCol,
            kart.driftTier >= 2 ? 5.5 : 4,
            0.22
          );
        }
      }
    }

    // Steering response
    const spdFactor = Math.min(1, Math.abs(kart.speed) / 140);
    const revSign = kart.speed >= -5 ? 1 : -1;
    let turnRate = 2.65 * kart.grip;
    if (kart.drifting) {
      const bias = kart.driftDir * 0.65 + steer * 0.8;
      kart.angle += bias * 2.5 * spdFactor * dt;
    } else {
      kart.angle += steer * turnRate * spdFactor * revSign * dt;
    }

    // Arcade grip velocity blending
    const fx = Math.cos(kart.angle);
    const fy = Math.sin(kart.angle);
    const targetVx = fx * kart.speed;
    const targetVy = fy * kart.speed;
    const blend = Math.min(1, dt * (kart.drifting ? 4.2 : 10.5));
    kart.vx += (targetVx - kart.vx) * blend;
    kart.vy += (targetVy - kart.vy) * blend;
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;

    // Skid marks while drifting
    if (kart.drifting && Math.random() < 0.6) {
      const nx = -fy;
      const ny = fx;
      const bx = kart.x - fx * 15;
      const by = kart.y - fy * 15;
      skidMarks.push({ x: bx + nx * 9, y: by + ny * 9, a: kart.angle, life: 1.0 });
      skidMarks.push({ x: bx - nx * 9, y: by - ny * 9, a: kart.angle, life: 1.0 });
      if (skidMarks.length > 260) skidMarks.splice(0, 2);
    }

    // Off-track dust particles
    if (offTrack && Math.abs(kart.speed) > 90 && Math.random() < 0.45) {
      spawnParticle(
        kart.x - fx * 18 + (Math.random() - 0.5) * 14,
        kart.y - fy * 18 + (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 40,
        (Math.random() - 0.5) * 40,
        "#d7ccc8",
        5,
        0.35
      );
    }

    // Boost exhaust flames
    if (kart.boostTimer > 0 && Math.random() < 0.85) {
      spawnParticle(
        kart.x - fx * 22 + (Math.random() - 0.5) * 8,
        kart.y - fy * 22 + (Math.random() - 0.5) * 8,
        -fx * 120,
        -fy * 120,
        Math.random() > 0.4 ? "#ff9100" : "#ffea00",
        6 + Math.random() * 3,
        0.2
      );
    }

    // Soft outer wall bounce & safety respawn
    const postInfo = closestTrackInfo(kart.x, kart.y, kart.segIdx);
    if (postInfo.dist > WALL_HALF - 16) {
      const p = postInfo.point;
      const dx = kart.x - p.x;
      const dy = kart.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const ux = dx / d;
      const uy = dy / d;
      if (postInfo.dist > WALL_HALF + 85) {
        // Quick respawn on last valid waypoint
        kart.x = p.x;
        kart.y = p.y;
        kart.angle = p.angle;
        kart.speed = 0;
        kart.vx = 0;
        kart.vy = 0;
        if (kart.isPlayer) showToast("REUBICADO", 0.7);
      } else {
        kart.x = p.x + ux * (WALL_HALF - 16);
        kart.y = p.y + uy * (WALL_HALF - 16);
        const vn = kart.vx * ux + kart.vy * uy;
        if (vn > 0) {
          kart.vx -= 1.35 * vn * ux;
          kart.vy -= 1.35 * vn * uy;
          kart.speed *= 0.82;
        }
      }
    }

    // Boost pads
    for (const pad of boostPads) {
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < pad.r + 12) {
        if (kart.boostTimer < 0.7) {
          kart.boostTimer = 0.9;
          kart.boostPower = 1.42;
          if (kart.isPlayer) sfx.boost(1.3);
        }
      }
    }

    // Item box collection
    for (const box of itemBoxes) {
      if (box.respawn > 0) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 30) {
        box.respawn = 5.0;
        spawnBurst(box.x, box.y, "#ffca28", 12);
        giveItem(kart);
      }
    }

    // Ordered checkpoints & lap counting (4 sectors)
    const oldIdx = kart.segIdx;
    const newIdx = postInfo.idx;
    const sector = Math.floor((newIdx / track.count) * 4);
    if (sector === kart.maxSector + 1) kart.maxSector = sector;

    // Crossed start/finish line forward
    if (oldIdx > track.count * 0.78 && newIdx < track.count * 0.22 && kart.maxSector >= 2) {
      kart.maxSector = 0;
      if (!kart.finished) {
        if (kart.lap < TOTAL_LAPS) {
          kart.lap++;
          if (kart.isPlayer) {
            sfx.lap();
            showToast(kart.lap === TOTAL_LAPS ? "¡ÚLTIMA VUELTA!" : `VUELTA ${kart.lap}/${TOTAL_LAPS}`, 1.4);
          }
        } else {
          kart.finished = true;
          kart.finishTime = raceTime;
          if (kart.isPlayer) finishRace();
        }
      }
    }

    kart.segIdx = newIdx;
    kart.progress = (kart.lap - 1) * track.count + newIdx;

    // Wrong way detection
    const dot = Math.cos(kart.angle) * postInfo.point.tx + Math.sin(kart.angle) * postInfo.point.ty;
    kart.wrongWay = kart.speed > 70 && dot < -0.35;
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        projectiles.splice(i, 1);
        continue;
      }

      // Red shell homes onto closest rival (prefer ahead)
      if (pr.type === "red_shell") {
        let target = null;
        let bestScore = Infinity;
        for (const k of karts) {
          if (k.id === pr.owner || k.spinTimer > 0) continue;
          const d = Math.hypot(k.x - pr.x, k.y - pr.y);
          if (d < 560 && d < bestScore) {
            bestScore = d;
            target = k;
          }
        }
        if (target) {
          const desired = Math.atan2(target.y - pr.y, target.x - pr.x);
          const cur = Math.atan2(pr.vy, pr.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const na = cur + Math.max(-5.5 * dt, Math.min(5.5 * dt, diff));
          pr.vx = Math.cos(na) * pr.speed;
          pr.vy = Math.sin(na) * pr.speed;
        }
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // Wall bounce
      const info = closestTrackInfo(pr.x, pr.y);
      if (info.dist > WALL_HALF - 10) {
        if (pr.type === "red_shell" || pr.bounces >= 4) {
          spawnBurst(pr.x, pr.y, pr.type === "red_shell" ? "#ff3d00" : "#00e676", 10);
          projectiles.splice(i, 1);
          continue;
        }
        const dx = pr.x - info.point.x;
        const dy = pr.y - info.point.y;
        const d = Math.hypot(dx, dy) || 1;
        const ux = dx / d;
        const uy = dy / d;
        const vn = pr.vx * ux + pr.vy * uy;
        if (vn > 0) {
          pr.vx -= 2 * vn * ux;
          pr.vy -= 2 * vn * uy;
          pr.x = info.point.x + ux * (WALL_HALF - 12);
          pr.y = info.point.y + uy * (WALL_HALF - 12);
          pr.bounces++;
        }
      }

      // Hit karts
      for (const k of karts) {
        if (k.id === pr.owner && pr.life > 6.1) continue;
        if (Math.hypot(k.x - pr.x, k.y - pr.y) < 28) {
          if (k.shieldTimer > 0) {
            spawnBurst(pr.x, pr.y, "#00e5ff", 12);
            if (k.isPlayer) sfx.shield();
          } else if (k.invulnTimer <= 0) {
            k.spinTimer = 0.85;
            k.invulnTimer = 1.6;
            spawnBurst(k.x, k.y, "#ffea00", 14);
            if (k.isPlayer) {
              sfx.hit();
              showToast("¡GOLPE!", 0.7);
            }
          }
          projectiles.splice(i, 1);
          break;
        }
      }
    }
  }

  function resolveKartCollisions() {
    for (let i = 0; i < karts.length; i++) {
      for (let j = i + 1; j < karts.length; j++) {
        const a = karts[i];
        const b = karts[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = 32;
        if (d > 0 && d < minD) {
          const push = (minD - d) * 0.5;
          const ux = dx / d;
          const uy = dy / d;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;

          // Shield bumps rival into mini-spin
          if (a.shieldTimer > 0 && b.shieldTimer <= 0 && b.invulnTimer <= 0) {
            b.spinTimer = 0.55;
            b.invulnTimer = 1.2;
          } else if (b.shieldTimer > 0 && a.shieldTimer <= 0 && a.invulnTimer <= 0) {
            a.spinTimer = 0.55;
            a.invulnTimer = 1.2;
          }
        }
      }
    }
  }

  function updateRankings() {
    const sorted = [...karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    sorted.forEach((k, idx) => (k.rank = idx + 1));
  }

  function finishRace() {
    state = "finished";
    sfx.updateEngine(0, false, false);
    const player = getPlayer();
    updateRankings();
    sfx.finish(player.rank <= 3);

    // Fill estimated finish times for unfinished AI so podium looks complete
    karts.forEach((k) => {
      if (!k.finished) {
        const rem = Math.max(0.2, ((TOTAL_LAPS * track.count - k.progress) / track.count) * 14);
        k.finishTime = raceTime + rem;
      }
    });

    const sorted = [...karts].sort((a, b) => a.rank - b.rank);
    const badge = player.rank === 1 ? "🏆" : player.rank === 2 ? "🥈" : player.rank === 3 ? "🥉" : "🏁";
    document.getElementById("results-badge").textContent = badge;
    document.getElementById("results-title").textContent = `¡${player.rank}° LUGAR!`;
    document.getElementById("results-time").textContent = `Tiempo: ${formatTime(player.finishTime)}`;

    const list = document.getElementById("results-standings");
    list.innerHTML = sorted
      .map(
        (k) => `
      <div class="standing-row ${k.isPlayer ? "player" : ""}">
        <div class="standing-left">
          <span>${k.rank}°</span>
          <span class="standing-dot" style="background:${k.color};"></span>
          <span>${k.name}</span>
        </div>
        <span>${formatTime(k.finishTime)}</span>
      </div>`
      )
      .join("");

    // Spawn celebration confetti
    for (let i = 0; i < 90; i++) {
      confetti.push({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * 200,
        vx: (Math.random() - 0.5) * 90,
        vy: 100 + Math.random() * 140,
        color: `hsl(${Math.random() * 360}, 95%, 60%)`,
        size: 6 + Math.random() * 6,
        rot: Math.random() * 6,
      });
    }

    hudEl.classList.add("hidden");
    resultsScreen.classList.remove("hidden");
  }

  function update(dt) {
    if (state === "paused" || state === "menu") return;

    if (state === "countdown") {
      countdownTimer -= dt;
      const ceil = Math.ceil(countdownTimer);
      if (ceil < lastCountdownBeep && ceil >= 1 && ceil <= 3) {
        lastCountdownBeep = ceil;
        countdownEl.textContent = String(ceil);
        sfx.countdown(false);
      } else if (countdownTimer <= 0.25 && lastCountdownBeep > 0) {
        lastCountdownBeep = 0;
        countdownEl.textContent = "¡YA!";
        countdownEl.classList.add("go");
        sfx.countdown(true);
      }
      if (countdownTimer <= -0.45) {
        countdownEl.classList.add("hidden");
        state = "racing";
      }
      updateCamera(dt);
      return;
    }

    if (state === "finished") {
      for (const c of confetti) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += dt * 4;
      }
      return;
    }

    // Active racing
    raceTime += dt;
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) hudToast.classList.add("hidden");
    }

    // Item roulette animation
    if (itemRouletteTimer > 0) {
      itemRouletteTimer -= dt;
      const keys = Object.keys(ITEMS);
      const flick = keys[Math.floor(raceTime * 18) % keys.length];
      hudItemIcon.textContent = ITEMS[flick].icon;
      if (Math.random() < 0.25) sfx.pickupTick();
      if (itemRouletteTimer <= 0) {
        const player = getPlayer();
        player.item = pendingItemId;
        pendingItemId = null;
        updateItemHUD(player.item, false);
        sfx.pickupReady();
      }
    }

    // Respawn item boxes
    for (const b of itemBoxes) {
      if (b.respawn > 0) b.respawn = Math.max(0, b.respawn - dt);
      b.phase += dt * 3;
    }

    // Update karts, projectiles, collisions, rankings
    karts.forEach((k) => updateKart(k, dt));
    resolveKartCollisions();
    updateProjectiles(dt);
    updateRankings();

    // Update particles & skids
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
      else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
    for (let i = skidMarks.length - 1; i >= 0; i--) {
      skidMarks[i].life -= dt * 0.22;
      if (skidMarks[i].life <= 0) skidMarks.splice(i, 1);
    }

    const player = getPlayer();
    sfx.updateEngine(Math.abs(player.speed) / player.topSpeed, true, player.boostTimer > 0);
    updateCamera(dt);
    updateHUD(player);
  }

  function updateCamera(dt) {
    const player = getPlayer();
    if (!player) return;
    const lookX = player.x + Math.cos(player.angle) * Math.min(95, player.speed * 0.18);
    const lookY = player.y + Math.sin(player.angle) * Math.min(95, player.speed * 0.18);
    const lerp = Math.min(1, dt * 6.5);
    cam.x += (lookX - cam.x) * lerp;
    cam.y += (lookY - cam.y) * lerp;
    const targetZoom = player.boostTimer > 0 ? 0.9 : 1.0;
    cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 4);
  }

  function updateHUD(player) {
    hudPosNum.textContent = String(player.rank);
    hudLapVal.textContent = `${Math.min(TOTAL_LAPS, player.lap)}/${TOTAL_LAPS}`;
    hudTimeVal.textContent = formatTime(raceTime);
    wrongWayEl.classList.toggle("hidden", !player.wrongWay);

    if (player.drifting) {
      hudDriftBar.classList.remove("hidden");
      const pct = Math.min(100, (player.driftCharge / 2.25) * 100);
      hudDriftFill.style.width = `${pct}%`;
      hudDriftFill.style.background =
        player.driftTier === 3
          ? "linear-gradient(90deg, #ff1744, #ffea00, #00e676, #00b0ff, #d500f9)"
          : player.driftTier === 2
          ? "#ff9100"
          : player.driftTier === 1
          ? "#00e5ff"
          : "#ffffff";
    } else {
      hudDriftBar.classList.add("hidden");
    }
  }

  // ===================== RENDERING =====================
  function drawKart(k) {
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.angle);
    const scale = 1 + k.hopAnim * 0.16;
    ctx.scale(scale, scale);

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.beginPath();
    ctx.ellipse(-2, 5, 22, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wheels
    ctx.fillStyle = "#111";
    ctx.fillRect(-16, -15, 11, 6);
    ctx.fillRect(-16, 9, 11, 6);
    ctx.fillRect(6, -14, 10, 5);
    ctx.fillRect(6, 9, 10, 5);

    // Chassis
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.quadraticCurveTo(20, -12, 6, -12);
    ctx.lineTo(-18, -11);
    ctx.lineTo(-20, 0);
    ctx.lineTo(-18, 11);
    ctx.lineTo(6, 12);
    ctx.quadraticCurveTo(20, 12, 22, 0);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    // Racing stripe
    ctx.fillStyle = k.accent;
    ctx.fillRect(-16, -3, 30, 6);

    // Driver helmet
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(-2, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.arc(-3, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    // Visor
    ctx.fillStyle = "#263238";
    ctx.beginPath();
    ctx.arc(2, 0, 4.2, -0.9, 0.9);
    ctx.fill();

    // Shield bubble
    if (k.shieldTimer > 0) {
      ctx.strokeStyle = `rgba(0, 229, 255, ${0.65 + Math.sin(raceTime * 12) * 0.25})`;
      ctx.fillStyle = "rgba(0, 229, 255, 0.22)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // Subtle player arrow marker
    if (k.isPlayer) {
      ctx.fillStyle = "#ffea00";
      ctx.beginPath();
      ctx.moveTo(k.x, k.y - 30);
      ctx.lineTo(k.x - 6, k.y - 40);
      ctx.lineTo(k.x + 6, k.y - 40);
      ctx.closePath();
      ctx.fill();
    }
  }

  function renderMinimap() {
    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    mctx.clearRect(0, 0, w, h);
    const sx = w / WORLD_W;
    const sy = h / WORLD_H;

    mctx.beginPath();
    track.points.forEach((p, i) => {
      const mx = p.x * sx;
      const my = p.y * sy;
      if (i === 0) mctx.moveTo(mx, my);
      else mctx.lineTo(mx, my);
    });
    mctx.closePath();
    mctx.strokeStyle = "rgba(255,255,255,0.45)";
    mctx.lineWidth = 5;
    mctx.stroke();

    karts.forEach((k) => {
      mctx.fillStyle = k.isPlayer ? "#ffea00" : k.color;
      mctx.beginPath();
      mctx.arc(k.x * sx, k.y * sy, k.isPlayer ? 4.2 : 2.8, 0, Math.PI * 2);
      mctx.fill();
    });
  }

  function render() {
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.fillStyle = "#1b5e20";
    ctx.fillRect(0, 0, cw, ch);

    if (state === "menu") {
      // Gentle cinematic overview camera behind the menu
      const t = performance.now() * 0.00025;
      const px = WORLD_W * 0.5 + Math.cos(t) * 280;
      const py = WORLD_H * 0.5 + Math.sin(t) * 160;
      const baseScale = Math.max(cw / 1600, ch / 1000);
      ctx.save();
      ctx.translate(cw / 2, ch / 2);
      ctx.scale(baseScale, baseScale);
      ctx.drawImage(trackCanvas, -px, -py);
      ctx.restore();
      return;
    }

    const baseScale = Math.min(cw / 920, ch / 520) * cam.zoom;
    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.scale(baseScale, baseScale);
    ctx.translate(-cam.x, -cam.y);

    // Pre-rendered track
    ctx.drawImage(trackCanvas, 0, 0);

    // Animated boost pads
    const pulse = (performance.now() * 0.006) % 1;
    for (const pad of boostPads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      ctx.fillStyle = "#263238";
      ctx.fillRect(-30, -24, 60, 48);
      for (let i = -1; i <= 1; i++) {
        ctx.fillStyle = (Math.floor(pulse * 3) === i + 1) ? "#00e5ff" : "#ffea00";
        ctx.beginPath();
        ctx.moveTo(i * 16 + 10, 0);
        ctx.lineTo(i * 16 - 4, -15);
        ctx.lineTo(i * 16 - 12, -15);
        ctx.lineTo(i * 16 + 2, 0);
        ctx.lineTo(i * 16 - 12, 15);
        ctx.lineTo(i * 16 - 4, 15);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Skid marks
    for (const s of skidMarks) {
      ctx.fillStyle = `rgba(20,20,20,${s.life * 0.45})`;
      ctx.fillRect(s.x - 3, s.y - 3, 6, 6);
    }

    // Item boxes
    for (const b of itemBoxes) {
      if (b.respawn > 0) continue;
      ctx.save();
      ctx.translate(b.x, b.y + Math.sin(b.phase) * 3);
      ctx.rotate(Math.sin(b.phase * 0.6) * 0.25);
      ctx.fillStyle = "#ffca28";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-16, -16, 32, 32, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#d50000";
      ctx.font = "900 20px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", 0, 1);
      ctx.restore();
    }

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Projectiles
    for (const pr of projectiles) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(performance.now() * 0.015);
      ctx.fillStyle = pr.type === "red_shell" ? "#ff1744" : "#00e676";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath();
      ctx.arc(-4, -4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Karts
    karts.forEach(drawKart);
    ctx.restore();

    // Confetti on finish screen
    if (state === "finished") {
      for (const c of confetti) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.size / 2, -c.size / 2, c.size, c.size * 0.6);
        ctx.restore();
      }
    } else {
      renderMinimap();
    }
  }

  // ===================== INPUT HANDLING (MULTI-TOUCH + KEYBOARD) =====================
  function bindHoldButton(id, field) {
    const el = document.getElementById(id);
    const activeIds = new Set();

    const press = (e) => {
      e.preventDefault();
      sfx.unlock();
      if (e.changedTouches) {
        for (const t of e.changedTouches) activeIds.add(t.identifier);
      } else {
        activeIds.add("mouse");
      }
      input[field] = true;
      el.classList.add("active");
    };

    const release = (e) => {
      e.preventDefault();
      if (e.changedTouches) {
        for (const t of e.changedTouches) activeIds.delete(t.identifier);
      } else {
        activeIds.delete("mouse");
      }
      if (activeIds.size === 0) {
        input[field] = false;
        el.classList.remove("active");
      }
    };

    el.addEventListener("touchstart", press, { passive: false });
    el.addEventListener("touchend", release, { passive: false });
    el.addEventListener("touchcancel", release, { passive: false });
    el.addEventListener("mousedown", press);
    window.addEventListener("mouseup", () => {
      if (activeIds.delete("mouse") && activeIds.size === 0) {
        input[field] = false;
        el.classList.remove("active");
      }
    });
  }

  bindHoldButton("btn-left", "left");
  bindHoldButton("btn-right", "right");
  bindHoldButton("btn-gas", "gas");
  bindHoldButton("btn-brake", "brake");
  bindHoldButton("btn-drift", "drift");

  btnItem.addEventListener("touchstart", (e) => {
    e.preventDefault();
    sfx.unlock();
    if (state === "racing") useItem(getPlayer());
  }, { passive: false });
  btnItem.addEventListener("click", () => {
    sfx.unlock();
    if (state === "racing") useItem(getPlayer());
  });

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "ArrowLeft" || e.code === "KeyA") input.left = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") input.right = true;
    if (e.code === "ArrowUp" || e.code === "KeyW") input.gas = true;
    if (e.code === "ArrowDown" || e.code === "KeyS") input.brake = true;
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") input.drift = true;
    if (e.code === "Space" || e.code === "KeyE") {
      if (state === "racing") useItem(getPlayer());
    }
    if (e.code === "KeyP" || e.code === "Escape") togglePause();
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") input.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") input.right = false;
    if (e.code === "ArrowUp" || e.code === "KeyW") input.gas = false;
    if (e.code === "ArrowDown" || e.code === "KeyS") input.brake = false;
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") input.drift = false;
  });

  // UI Buttons
  document.getElementById("btn-play").addEventListener("click", startRace);
  document.getElementById("btn-pause").addEventListener("click", togglePause);
  document.getElementById("btn-resume").addEventListener("click", togglePause);
  document.getElementById("btn-restart").addEventListener("click", startRace);
  document.getElementById("btn-retry").addEventListener("click", startRace);
  document.getElementById("btn-menu").addEventListener("click", goToMenu);
  document.getElementById("btn-change-kart").addEventListener("click", goToMenu);

  btnMute.addEventListener("click", () => {
    sfx.unlock();
    sfx.setEnabled(!sfx.enabled);
  });
  optSfx.addEventListener("change", () => {
    sfx.unlock();
    sfx.setEnabled(optSfx.checked);
  });

  // ===================== RESIZE & MAIN LOOP =====================
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }
  window.addEventListener("resize", resize);
  resize();

  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

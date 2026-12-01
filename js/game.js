import { RaceAudio } from './audio.js';

// ============================================================
// NIGHTFALL // underground racing
// A pseudo-3D night circuit with synthesized engine audio.
// ============================================================

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d', { alpha: false });

const SEG_LEN = 200;
const ROAD_W = 1500;
const TRACK_SEGMENTS = 480;
const TRACK_LENGTH = SEG_LEN * TRACK_SEGMENTS;
const TOTAL_LAPS = 3;
const DRAW_DISTANCE = 150;
const CAM_HEIGHT = 1400;
const FIELD_OF_VIEW = 100;
const BASE_DEPTH = 1 / Math.tan((FIELD_OF_VIEW * 0.5) * Math.PI / 180);
const PLAYER_Z = CAM_HEIGHT * BASE_DEPTH;
const SPEED_UNIT = 11.5;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mod = (n, m) => ((n % m) + m) % m;

function mulberry32(seed) {
  return function () {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ordinal(n) {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return n + 'TH';
}

function pad(n, len = 2) {
  return String(Math.floor(n)).padStart(len, '0');
}

function formatTime(seconds, decimals = 2) {
  if (!Number.isFinite(seconds) || seconds <= 0) return decimals > 1 ? '--:--.--' : '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  const fixed = s.toFixed(decimals);
  return `${pad(m)}:${fixed.padStart(decimals > 0 ? 3 + decimals : 2, '0')}`;
}

function formatGap(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0.005) return '—';
  return `+${seconds.toFixed(2)}s`;
}

let W = 0;
let H = 0;
let DPR = 1;
let RENDER_SCALE = 0.72;
let bgCache = null;

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 1.25);
  // The game is rendered slightly below CSS resolution. It keeps the neon
  // painterly, and makes the software-rendered previews hold a steady frame.
  RENDER_SCALE = (W * H > 800000 ? 0.68 : 0.82) * Math.min(DPR, 1);
  canvas.width = Math.floor(W * RENDER_SCALE);
  canvas.height = Math.floor(H * RENDER_SCALE);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  buildBackgroundCache();
  buildRain();
}

window.addEventListener('resize', resize);

// ============================================================
// Track
// ============================================================

const segments = [];

function buildTrack() {
  for (let i = 0; i < TRACK_SEGMENTS; i++) {
    const a = (i / TRACK_SEGMENTS) * Math.PI * 2;
    const curve =
      Math.sin(a * 3) * 2.1 +
      Math.sin(a * 7 + 1.2) * 1.05 +
      Math.sin(a * 13 + 0.4) * 0.36;
    const y =
      Math.sin(a * 2) * 820 +
      Math.sin(a * 5 + 0.8) * 360 +
      Math.sin(a * 9 + 2.1) * 150;
    const nextA = ((i + 1) / TRACK_SEGMENTS) * Math.PI * 2;
    const nextY =
      Math.sin(nextA * 2) * 820 +
      Math.sin(nextA * 5 + 0.8) * 360 +
      Math.sin(nextA * 9 + 2.1) * 150;
    segments.push({
      index: i,
      curve,
      y,
      p1: { world: { x: 0, y, z: i * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { x: 0, y: nextY, z: (i + 1) * SEG_LEN }, camera: {}, screen: {} },
      fog: 0,
      clip: 0,
      deco: null,
    });
  }

  const rng = mulberry32(90210);
  for (let i = 0; i < TRACK_SEGMENTS; i++) {
    const seg = segments[i];
    const deco = {
      lamp: i % 10 === 0,
      building: null,
      gantry: i === 4 || i % 112 === 0,
      billboard: null,
    };
    if (i % 9 === 0 && rng() > 0.14) {
      deco.building = {
        side: rng() > 0.5 ? 1 : -1,
        variant: Math.floor(rng() * 14),
        offset: 0.25 + rng() * 0.7,
        height: 2800 + rng() * 3400,
      };
    }
    if (i % 47 === 0 && rng() > 0.35) {
      deco.billboard = {
        side: rng() > 0.5 ? 1 : -1,
        variant: Math.floor(rng() * 8),
        offset: 0.15 + rng() * 0.4,
        height: 1150 + rng() * 600,
      };
    }
    seg.deco = deco;
  }
}

function findSegment(z) {
  return segments[Math.floor(mod(z, TRACK_LENGTH) / SEG_LEN) % TRACK_SEGMENTS];
}

function percentRemaining(n, total) {
  return (n % total) / total;
}

function relativeZ(z, playerZ) {
  let rel = mod(z, TRACK_LENGTH) - mod(playerZ, TRACK_LENGTH);
  if (rel > TRACK_LENGTH / 2) rel -= TRACK_LENGTH;
  if (rel < -TRACK_LENGTH / 2) rel += TRACK_LENGTH;
  return rel;
}

// ============================================================
// Procedural sprites
// ============================================================

const buildingSprites = [];
const billboardSprites = [];
const rivalSprites = [];
const glowSprites = {};
let skylineFar;
let skylineNear;
let stars = [];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeGlow(color, size = 128) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, color);
  grd.addColorStop(0.18, color);
  grd.addColorStop(0.5, color.replace(/[\d.]+\)$/, '0.2)'));
  grd.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

function buildSprites() {
  const rng = mulberry32(77881);

  const signWords = ['NIGHT', 'RUSH', 'REDLINE', '96', 'R34', 'DRIFT', 'UNDER', 'TOKYO', 'NEON', 'S13', 'ZERO', 'RACE', 'KAIDO', 'R7'];
  const neonColors = ['#56f6ff', '#ff2f7d', '#ffbd59', '#a97bff', '#c6ff5e'];

  for (let v = 0; v < 14; v++) {
    const c = makeCanvas(220, 340);
    const g = c.getContext('2d');
    const width = 150 + Math.floor(rng() * 60);
    const x = (220 - width) / 2;
    const top = 16 + Math.floor(rng() * 80);
    const bottom = 340;

    const body = g.createLinearGradient(x, top, x + width, bottom);
    body.addColorStop(0, v % 3 === 0 ? '#171528' : '#0d0d17');
    body.addColorStop(0.55, '#090911');
    body.addColorStop(1, '#04040a');
    g.fillStyle = body;
    g.fillRect(x, top, width, bottom - top);

    // Side shade and roof detail.
    g.fillStyle = 'rgba(255,255,255,.035)';
    g.fillRect(x, top, 2, bottom - top);
    g.fillStyle = 'rgba(0,0,0,.5)';
    g.fillRect(x + width - 6, top, 6, bottom - top);

    // Windows.
    const winColor = neonColors[Math.floor(rng() * neonColors.length)];
    const cols = 4 + Math.floor(rng() * 4);
    const rows = 10 + Math.floor(rng() * 9);
    const cw = (width - 20) / cols;
    const ch = (bottom - top - 38) / rows;
    for (let yy = 0; yy < rows; yy++) {
      for (let xx = 0; xx < cols; xx++) {
        if (rng() > 0.48) {
          const lit = rng();
          g.fillStyle = lit > 0.9 ? winColor : lit > 0.72 ? '#ffd79a' : 'rgba(92,160,190,.32)';
          g.globalAlpha = 0.25 + rng() * 0.55;
          g.fillRect(x + 10 + xx * cw, top + 18 + yy * ch, Math.max(2, cw * 0.55), Math.max(2, ch * 0.42));
        }
      }
    }
    g.globalAlpha = 1;

    // Neon crown.
    const crown = neonColors[Math.floor(rng() * neonColors.length)];
    g.shadowColor = crown;
    g.shadowBlur = 14;
    g.fillStyle = crown;
    g.fillRect(x + 4, top + 7, width - 8, 2);
    g.shadowBlur = 0;

    // Vertical sign.
    if (v % 2 === 0) {
      const signH = 92 + rng() * 60;
      const sx = rng() > 0.5 ? x + 10 : x + width - 28;
      g.fillStyle = 'rgba(3,3,8,.9)';
      g.fillRect(sx, top + 38, 18, signH);
      g.strokeStyle = crown;
      g.lineWidth = 1;
      g.shadowColor = crown;
      g.shadowBlur = 10;
      g.strokeRect(sx + 1, top + 39, 16, signH - 2);
      g.shadowBlur = 0;
      g.save();
      g.translate(sx + 9, top + 46);
      g.rotate(Math.PI / 2);
      g.fillStyle = '#f4f0ff';
      g.font = 'bold 10px "DejaVu Sans", sans-serif';
      g.fillText(signWords[Math.floor(rng() * signWords.length)], 0, 3);
      g.restore();
    }

    // Rooftop antenna.
    if (v % 4 === 1) {
      g.strokeStyle = 'rgba(160,170,200,.4)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x + width * 0.6, top);
      g.lineTo(x + width * 0.6, top - 28);
      g.stroke();
      g.fillStyle = '#ff2f7d';
      g.shadowColor = '#ff2f7d';
      g.shadowBlur = 9;
      g.fillRect(x + width * 0.6 - 1, top - 30, 3, 3);
      g.shadowBlur = 0;
    }

    // Street-level haze.
    const haze = g.createLinearGradient(0, bottom - 70, 0, bottom);
    haze.addColorStop(0, 'rgba(7,5,14,0)');
    haze.addColorStop(1, 'rgba(7,5,14,.9)');
    g.fillStyle = haze;
    g.fillRect(x, bottom - 70, width, 70);

    buildingSprites.push(c);
  }

  const billboardWords = ['NIGHTFALL', 'REDLINE', 'N2O', 'MIDNIGHT', 'RUN 07', 'KAIDO', 'BOOST', 'NO BRAKES'];
  for (let v = 0; v < 8; v++) {
    const c = makeCanvas(300, 130);
    const g = c.getContext('2d');
    const color = neonColors[v % neonColors.length];
    g.fillStyle = 'rgba(4,3,10,.94)';
    g.fillRect(0, 0, 300, 130);
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.shadowColor = color;
    g.shadowBlur = 14;
    g.strokeRect(4, 4, 292, 122);
    g.shadowBlur = 0;
    g.fillStyle = color;
    g.fillRect(18, 14, 3, 102);
    g.fillStyle = '#f5f0ff';
    g.font = 'italic 900 30px "Arial Black", "DejaVu Sans", sans-serif';
    g.textAlign = 'center';
    g.fillText(billboardWords[v], 158, 63);
    g.fillStyle = color;
    g.font = '10px "DejaVu Sans Mono", monospace';
    g.fillText('UNDERGROUND // 03:17', 158, 91);
    billboardSprites.push(c);
  }

  const carModels = [
    { model: 'rx7', palette: ['#ff476f', '#ffb35c', '#ffd2a1'] },
    { model: 's15', palette: ['#4be4ff', '#8c6bff', '#d8ffff'] },
    { model: 'evo', palette: ['#ffcf5c', '#ff6d2e', '#fff2c0'] },
    { model: 'supra', palette: ['#b48cff', '#ff4fa3', '#f0e4ff'] },
  ];
  for (const entry of carModels) rivalSprites.push(makeRivalSprite(entry.palette, entry.model));

  glowSprites.cyan = makeGlow('rgba(86,246,255,0.9)');
  glowSprites.pink = makeGlow('rgba(255,47,125,0.9)');
  glowSprites.amber = makeGlow('rgba(255,189,89,0.9)');
  glowSprites.white = makeGlow('rgba(220,230,255,0.75)');

  skylineFar = makeSkyline(4432, '#0a0718', 'rgba(130,110,190,.25)', '#241746', 0.68);
  skylineNear = makeSkyline(9913, '#05050d', 'rgba(86,246,255,.2)', '#0d0a1b', 1);

  const starRng = mulberry32(1213);
  stars = [];
  for (let i = 0; i < 150; i++) {
    stars.push({
      x: starRng(),
      y: starRng() * 0.46,
      r: 0.4 + starRng() * 1.3,
      a: 0.15 + starRng() * 0.65,
      tw: starRng() * Math.PI * 2,
    });
  }
}

function makeSkyline(seed, base, windowColor, accent, density) {
  const c = makeCanvas(2048, 420);
  const g = c.getContext('2d');
  const rng = mulberry32(seed);
  g.clearRect(0, 0, c.width, c.height);
  let x = -40;
  while (x < c.width + 80) {
    const w = 34 + rng() * 110;
    const h = 90 + rng() * 290 * density;
    const y = 420 - h;
    g.fillStyle = base;
    g.fillRect(x, y, w, h);
    if (rng() > 0.65) {
      g.fillStyle = accent;
      g.globalAlpha = 0.45;
      g.fillRect(x + w * 0.1, y, w * 0.8, 2);
      g.globalAlpha = 1;
    }
    if (rng() > 0.55) {
      g.strokeStyle = 'rgba(120,130,180,.18)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x + w * 0.5, y);
      g.lineTo(x + w * 0.5, y - 14 - rng() * 28);
      g.stroke();
    }
    const cols = Math.floor(w / 7);
    const rows = Math.floor(h / 9);
    for (let yy = 1; yy < rows; yy++) {
      for (let xx = 0; xx < cols; xx++) {
        if (rng() > 0.83) {
          g.fillStyle = windowColor;
          g.globalAlpha = 0.35 + rng() * 0.55;
          g.fillRect(x + 4 + xx * 7, y + 5 + yy * 9, 2, 2);
        }
      }
    }
    g.globalAlpha = 1;
    x += w + 2 + rng() * 10;
  }
  return c;
}

function makeRivalSprite(palette, model) {
  const c = makeCanvas(300, 154);
  const g = c.getContext('2d');
  const [main, accent, light] = palette;

  // Ground glow.
  g.save();
  g.globalCompositeOperation = 'lighter';
  const ug = g.createRadialGradient(150, 140, 4, 150, 140, 105);
  ug.addColorStop(0, accent + '99');
  ug.addColorStop(0.45, main + '33');
  ug.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = ug;
  g.fillRect(24, 106, 252, 48);
  g.restore();

  // Shadow.
  g.fillStyle = 'rgba(0,0,0,.68)';
  g.beginPath();
  g.ellipse(150, 143, 116, 10, 0, 0, Math.PI * 2);
  g.fill();

  // Wheels / stance.
  g.fillStyle = '#050509';
  if (model === 'evo') {
    g.fillRect(28, 100, 36, 42);
    g.fillRect(236, 100, 36, 42);
  } else if (model === 's15') {
    g.fillRect(40, 103, 29, 39);
    g.fillRect(231, 103, 29, 39);
  } else {
    g.fillRect(34, 101, 33, 41);
    g.fillRect(233, 101, 33, 41);
  }
  g.fillStyle = 'rgba(160,170,200,.16)';
  g.fillRect(38, 108, 25, 28);
  g.fillRect(237, 108, 25, 28);

  // Every model shares the same neon-night paint treatment, but not the sheetmetal.
  const body = g.createLinearGradient(0, 34, 0, 140);
  body.addColorStop(0, '#2b2b3b');
  body.addColorStop(0.3, '#161620');
  body.addColorStop(1, '#050509');
  g.fillStyle = body;
  g.lineJoin = 'round';

  g.beginPath();
  if (model === 'rx7') {
    // FD3S: low, round, wide hips and a full-width rear light panel.
    g.moveTo(40, 126);
    g.quadraticCurveTo(33, 105, 38, 84);
    g.quadraticCurveTo(43, 69, 76, 64);
    g.lineTo(104, 58);
    g.quadraticCurveTo(117, 38, 150, 37);
    g.quadraticCurveTo(183, 38, 196, 58);
    g.lineTo(224, 64);
    g.quadraticCurveTo(257, 69, 262, 84);
    g.quadraticCurveTo(267, 105, 260, 126);
    g.quadraticCurveTo(225, 137, 150, 137);
    g.quadraticCurveTo(75, 137, 40, 126);
  } else if (model === 's15') {
    // S15: slim, tucked, and topped with a circuit wing.
    g.moveTo(49, 125);
    g.quadraticCurveTo(42, 104, 47, 85);
    g.quadraticCurveTo(53, 69, 83, 65);
    g.lineTo(108, 59);
    g.quadraticCurveTo(120, 41, 150, 40);
    g.quadraticCurveTo(180, 41, 192, 59);
    g.lineTo(217, 65);
    g.quadraticCurveTo(247, 69, 253, 85);
    g.quadraticCurveTo(258, 104, 251, 125);
    g.quadraticCurveTo(223, 136, 150, 136);
    g.quadraticCurveTo(77, 136, 49, 125);
  } else if (model === 'evo') {
    // Evolution: square shoulders, big arches, rally-bred wing.
    g.moveTo(35, 124);
    g.lineTo(38, 97);
    g.lineTo(46, 72);
    g.lineTo(86, 65);
    g.lineTo(111, 59);
    g.quadraticCurveTo(120, 45, 150, 44);
    g.quadraticCurveTo(180, 45, 189, 59);
    g.lineTo(214, 65);
    g.lineTo(254, 72);
    g.lineTo(262, 97);
    g.lineTo(265, 124);
    g.quadraticCurveTo(230, 137, 150, 137);
    g.quadraticCurveTo(70, 137, 35, 124);
  } else {
    // Supra: broad haunches and a long, curved hatch.
    g.moveTo(37, 126);
    g.quadraticCurveTo(29, 105, 35, 86);
    g.quadraticCurveTo(40, 70, 72, 65);
    g.lineTo(103, 60);
    g.quadraticCurveTo(117, 41, 150, 40);
    g.quadraticCurveTo(183, 41, 197, 60);
    g.lineTo(228, 65);
    g.quadraticCurveTo(260, 70, 265, 86);
    g.quadraticCurveTo(271, 105, 263, 126);
    g.quadraticCurveTo(229, 138, 150, 138);
    g.quadraticCurveTo(71, 138, 37, 126);
  }
  g.closePath();
  g.fill();

  // Shoulder highlights.
  g.strokeStyle = main + '55';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(model === 's15' ? 57 : 47, 119);
  g.lineTo(model === 's15' ? 62 : 53, 87);
  g.lineTo(model === 'evo' ? 98 : 103, 71);
  g.stroke();
  g.beginPath();
  g.moveTo(model === 's15' ? 243 : 253, 119);
  g.lineTo(model === 's15' ? 238 : 247, 87);
  g.lineTo(197, 71);
  g.stroke();

  // Rear glass — different shapes sell the model.
  const win = g.createLinearGradient(0, 35, 0, 82);
  win.addColorStop(0, '#342b57');
  win.addColorStop(0.42, '#17142a');
  win.addColorStop(1, '#05040b');
  g.fillStyle = win;
  g.beginPath();
  if (model === 'rx7') {
    g.moveTo(112, 64);
    g.quadraticCurveTo(124, 45, 150, 45);
    g.quadraticCurveTo(176, 45, 188, 64);
    g.quadraticCurveTo(150, 72, 112, 64);
  } else if (model === 's15') {
    g.moveTo(117, 65);
    g.lineTo(130, 46);
    g.quadraticCurveTo(150, 40, 170, 46);
    g.lineTo(183, 65);
    g.closePath();
  } else if (model === 'evo') {
    g.moveTo(116, 64);
    g.lineTo(127, 50);
    g.lineTo(173, 50);
    g.lineTo(184, 64);
    g.closePath();
  } else {
    g.moveTo(110, 65);
    g.quadraticCurveTo(123, 44, 150, 43);
    g.quadraticCurveTo(177, 44, 190, 65);
    g.quadraticCurveTo(150, 74, 110, 65);
  }
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,.14)';
  g.lineWidth = 1;
  g.stroke();

  // Window reflection slash.
  g.fillStyle = 'rgba(255,255,255,.055)';
  g.beginPath();
  g.moveTo(124, 63);
  g.lineTo(135, 47);
  g.lineTo(151, 47);
  g.lineTo(139, 63);
  g.closePath();
  g.fill();

  // Wings and deck details.
  if (model === 's15') {
    g.fillStyle = '#07070c';
    g.fillRect(91, 36, 118, 6);
    g.fillRect(101, 42, 5, 24);
    g.fillRect(194, 42, 5, 24);
    g.fillStyle = main + 'cc';
    g.fillRect(93, 36, 114, 1.5);
    g.fillStyle = '#0a0a11';
    g.fillRect(108, 67, 84, 8);
  } else if (model === 'evo') {
    g.fillStyle = '#07070c';
    g.fillRect(78, 39, 144, 7);
    g.fillRect(92, 46, 6, 20);
    g.fillRect(202, 46, 6, 20);
    g.fillStyle = main + 'cc';
    g.fillRect(80, 39, 140, 2);
    // Vortex fins on the roof.
    g.fillStyle = '#0a0a11';
    for (let i = 0; i < 5; i++) g.fillRect(132 + i * 9, 47, 3, 7);
  } else if (model === 'rx7') {
    g.fillStyle = '#08080e';
    g.beginPath();
    g.moveTo(95, 57);
    g.quadraticCurveTo(150, 51, 205, 57);
    g.lineTo(201, 62);
    g.quadraticCurveTo(150, 57, 99, 62);
    g.closePath();
    g.fill();
    g.fillStyle = main + 'aa';
    g.fillRect(101, 58, 98, 1.2);
  } else {
    // Supra ducktail.
    g.fillStyle = '#08080e';
    g.beginPath();
    g.moveTo(105, 60);
    g.quadraticCurveTo(150, 54, 195, 60);
    g.lineTo(192, 65);
    g.quadraticCurveTo(150, 60, 108, 65);
    g.closePath();
    g.fill();
  }

  // Tail light signatures.
  g.save();
  g.shadowColor = main;
  g.shadowBlur = 14;
  g.fillStyle = main;
  if (model === 'rx7') {
    // Full-width bath-tub bar.
    g.fillRect(57, 91, 186, 8);
    g.fillStyle = '#08080d';
    g.fillRect(145, 90, 10, 10);
    g.fillStyle = light;
    g.fillRect(62, 92, 80, 2.5);
    g.fillRect(158, 92, 80, 2.5);
  } else if (model === 's15') {
    // Twin round lamps.
    g.beginPath();
    g.arc(74, 98, 9, 0, Math.PI * 2);
    g.arc(98, 98, 9, 0, Math.PI * 2);
    g.arc(202, 98, 9, 0, Math.PI * 2);
    g.arc(226, 98, 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = light;
    g.beginPath();
    g.arc(74, 97, 4, 0, Math.PI * 2);
    g.arc(98, 97, 4, 0, Math.PI * 2);
    g.arc(202, 97, 4, 0, Math.PI * 2);
    g.arc(226, 97, 4, 0, Math.PI * 2);
    g.fill();
  } else if (model === 'evo') {
    // Squared rally lamps.
    g.fillRect(57, 91, 54, 12);
    g.fillRect(189, 91, 54, 12);
    g.fillStyle = light;
    g.fillRect(61, 93, 20, 3);
    g.fillRect(193, 93, 20, 3);
    g.fillStyle = '#ff9d3c';
    g.fillRect(85, 93, 22, 7);
    g.fillRect(193, 93, 22, 7);
  } else {
    // Supra oval bar with centre badge.
    g.beginPath();
    g.ellipse(82, 96, 23, 7, 0, 0, Math.PI * 2);
    g.ellipse(218, 96, 23, 7, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = light;
    g.fillRect(64, 94, 36, 2);
    g.fillRect(200, 94, 36, 2);
    g.fillStyle = '#08080d';
    g.fillRect(139, 90, 22, 12);
  }
  g.restore();

  // Bumpers, plates and badges.
  g.fillStyle = '#08080d';
  if (model === 'evo') {
    g.fillRect(70, 108, 160, 18);
    g.fillStyle = accent;
    g.fillRect(44, 118, 16, 12);
    g.fillRect(240, 118, 16, 12);
  } else {
    g.fillRect(84, 108, 132, 17);
  }
  g.fillStyle = 'rgba(230,225,245,.58)';
  g.font = 'bold 7px "DejaVu Sans Mono", monospace';
  g.textAlign = 'center';
  const badge = model === 'rx7' ? 'RX // 07' : model === 's15' ? 'S15 // 02' : model === 'evo' ? 'EVO // 03' : 'A80 // 04';
  g.fillText(badge, 150, 119);

  // Diffuser / exhaust.
  g.fillStyle = '#030306';
  for (let i = -3; i <= 3; i++) g.fillRect(150 + i * 17 - 2, 126, 4, 9);
  g.fillStyle = accent;
  g.fillRect(64, 131, model === 'evo' ? 36 : 22, 3);
  g.fillStyle = main;
  g.fillRect(150 - (model === 'supra' ? 14 : 3), 132, model === 'supra' ? 28 : 6, 3);

  return c;
}

// ============================================================
// Game state
// ============================================================

const audio = new RaceAudio();

const state = {
  mode: 'menu',
  time: 0,
  menuTime: 0,
  speed: 0,
  dist: 0,
  playerX: 0,
  nitro: 100,
  boosting: false,
  boostHeld: false,
  offroad: 0,
  gear: 1,
  rpm: 0.2,
  raceTime: 0,
  lastLapStart: 0,
  lastLap: 0,
  bestLap: 0,
  topSpeed: 0,
  position: 5,
  prevPosition: 5,
  shake: 0,
  collisionShake: 0,
  countdown: 0,
  countLabel: '',
  goTimer: 0,
  pausedFrom: 'racing',
  resultsShown: false,
  finishTime: 0,
  curveLean: 0,
  bgOffset: 0,
  toastTimer: 0,
  collisionCooldown: 0,
  lastGear: 1,
  boostWasActive: false,
  finishDelay: 0,
};

const input = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  nitro: false,
};

const rivalDefs = [
  { name: 'KAI', car: 'MAZDA RX-7', color: '#ff476f', base: 216, grid: 2600, offset: -0.38, phase: 0.4 },
  { name: 'MIRA', car: 'NISSAN S15', color: '#4be4ff', base: 221, grid: 3500, offset: 0.32, phase: 2.1 },
  { name: 'DEX', car: 'MITSUBISHI EVO', color: '#ffcf5c', base: 225, grid: 4400, offset: -0.05, phase: 4.3 },
  { name: 'ONI', car: 'TOYOTA SUPRA', color: '#b48cff', base: 230, grid: 5300, offset: 0.46, phase: 1.4 },
];

let rivals = [];

function makeRivals() {
  rivals = rivalDefs.map((def, i) => ({
    ...def,
    id: i,
    dist: 0.02 + i * 0.02,
    z: def.grid,
    speed: 0,
    offset: def.offset,
    finished: false,
    finishTime: 0,
    laneTarget: def.offset,
    laneTimer: 1 + i * 0.8,
  }));
}

function resetRace() {
  state.speed = 0;
  state.dist = 0;
  state.playerX = 0;
  state.nitro = 100;
  state.boosting = false;
  state.boostHeld = false;
  state.offroad = 0;
  state.gear = 1;
  state.rpm = 0.18;
  state.raceTime = 0;
  state.lastLapStart = 0;
  state.lastLap = 0;
  state.bestLap = 0;
  state.topSpeed = 0;
  state.position = 5;
  state.prevPosition = 5;
  state.shake = 0;
  state.collisionShake = 0;
  state.collisionCooldown = 0;
  state.countdown = 3.9;
  state.countLabel = '';
  state.goTimer = 0;
  state.resultsShown = false;
  state.finishTime = 0;
  state.lastGear = 1;
  state.boostWasActive = false;
  state.finishDelay = 0;
  makeRivals();
  for (const r of rivals) {
    r.dist = 0.02 + r.id * 0.02;
    r.z = mod(r.grid + r.dist, TRACK_LENGTH);
    r.speed = 0;
    r.finished = false;
    r.finishTime = 0;
  }
  state.mode = 'countdown';
  state.countdown = 3.9;
  updateCountdown(3);
  countdownEl.classList.remove('is-hidden');
  countLabelEl.classList.remove('go');
  countLabelEl.textContent = '3';
  raceHudEl.classList.remove('is-hidden');
  menuEl.classList.add('is-hidden');
  resultsEl.classList.add('is-hidden');
  pauseEl.classList.add('is-hidden');
  touchControls.classList.remove('is-hidden');
  audio.musicIntensity = 0.8;
}

function menuMode() {
  state.mode = 'menu';
  state.menuTime = 0;
  state.speed = 150;
  state.dist = 0;
  state.playerX = 0;
  state.nitro = 100;
  state.boosting = false;
  state.offroad = 0;
  state.shake = 0;
  state.collisionShake = 0;
  state.resultsShown = false;
  state.finishTime = 0;
  makeRivals();
  for (let i = 0; i < rivals.length; i++) {
    rivals[i].dist = 900 + i * 700;
    rivals[i].z = rivals[i].dist % TRACK_LENGTH;
    rivals[i].speed = 155 + i * 4;
    rivals[i].offset = rivalDefs[i].offset;
  }
  menuEl.classList.remove('is-hidden');
  raceHudEl.classList.add('is-hidden');
  countdownEl.classList.add('is-hidden');
  resultsEl.classList.add('is-hidden');
  pauseEl.classList.add('is-hidden');
  touchControls.classList.add('is-hidden');
  audio.musicIntensity = 0.48;
}

// ============================================================
// DOM
// ============================================================

const menuEl = document.getElementById('menu');
const raceHudEl = document.getElementById('raceHud');
const countdownEl = document.getElementById('countdown');
const countLabelEl = document.getElementById('countLabel');
const pauseEl = document.getElementById('pauseScreen');
const resultsEl = document.getElementById('results');
const touchControls = document.getElementById('touchControls');
const startBtn = document.getElementById('startBtn');
const pauseBtn = document.getElementById('pauseBtn');
const resumeBtn = document.getElementById('resumeBtn');
const quitBtn = document.getElementById('quitBtn');
const againBtn = document.getElementById('againBtn');
const menuBtn = document.getElementById('menuBtn');
const speedGlow = document.querySelector('.speed-glow');
const boostFlash = document.getElementById('boostFlash');
const toastEl = document.getElementById('toast');

const hud = {
  pos: document.getElementById('hudPos'),
  lap: document.getElementById('hudLap'),
  time: document.getElementById('hudTime'),
  speed: document.getElementById('speed'),
  gear: document.getElementById('gear'),
  gauge: document.getElementById('gaugeFill'),
  rpm: document.getElementById('rpmFill'),
  nitro: document.getElementById('nitroFill'),
  nitroPct: document.getElementById('nitroPct'),
};

const resultEls = {
  kicker: document.getElementById('resultKicker'),
  title: document.getElementById('resultTitle'),
  pos: document.getElementById('resultPos'),
  time: document.getElementById('resultTime'),
  best: document.getElementById('resultBest'),
  speed: document.getElementById('resultSpeed'),
  list: document.getElementById('resultList'),
};

// ============================================================
// Input
// ============================================================

function setKey(e, down) {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd'].includes(k)) e.preventDefault();
  if (k === 'arrowup' || k === 'w') input.throttle = down;
  if (k === 'arrowdown' || k === 's') input.brake = down;
  if (k === 'arrowleft' || k === 'a') input.left = down;
  if (k === 'arrowright' || k === 'd') input.right = down;
  if (k === 'shift') input.nitro = down;
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) {
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'enter' || k === ' ') {
    if (state.mode === 'menu') {
      e.preventDefault();
      startRace();
      return;
    }
  }
  if (k === 'escape' || k === 'p') {
    if (state.mode === 'racing' || state.mode === 'countdown') pauseRace();
    else if (state.mode === 'paused') resumeRace();
    return;
  }
  if (k === 'm') {
    const muted = audio.toggleMute();
    showToast(muted ? 'AUDIO <span>MUTED</span>' : 'AUDIO <span>ONLINE</span>', 1000);
    return;
  }
  if (k === 'r') {
    if (state.mode === 'racing' || state.mode === 'countdown' || state.mode === 'finished' || state.mode === 'paused') {
      startRace();
    }
    return;
  }
  setKey(e, true);
});

window.addEventListener('keyup', (e) => setKey(e, false));

window.addEventListener('blur', () => {
  input.throttle = false;
  input.brake = false;
  input.left = false;
  input.right = false;
  input.nitro = false;
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && (state.mode === 'racing' || state.mode === 'countdown')) pauseRace();
});

startBtn.addEventListener('click', startRace);
pauseBtn.addEventListener('click', pauseRace);
resumeBtn.addEventListener('click', resumeRace);
quitBtn.addEventListener('click', quitToMenu);
againBtn.addEventListener('click', startRace);
menuBtn.addEventListener('click', quitToMenu);

for (const btn of document.querySelectorAll('[data-touch]')) {
  const key = btn.dataset.touch;
  const set = (on) => {
    if (key === 'gas') input.throttle = on;
    if (key === 'brake') input.brake = on;
    if (key === 'left') input.left = on;
    if (key === 'right') input.right = on;
    if (key === 'nitro') input.nitro = on;
    btn.classList.toggle('active', on);
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    set(true);
  });
  btn.addEventListener('pointerup', () => set(false));
  btn.addEventListener('pointercancel', () => set(false));
  btn.addEventListener('lostpointercapture', () => set(false));
}

// ============================================================
// Race flow
// ============================================================

function startRace() {
  audio.init().catch(() => {});
  resetRace();
  state.mode = 'countdown';
  state.time = 0;
  countdownEl.classList.remove('is-hidden');
  raceHudEl.classList.remove('is-hidden');
  resultsEl.classList.add('is-hidden');
  pauseEl.classList.add('is-hidden');
  menuEl.classList.add('is-hidden');
  touchControls.classList.remove('is-hidden');
  updateHud(true);
}

function updateCountdown(n) {
  state.countLabel = String(n);
  countLabelEl.textContent = String(n);
  countLabelEl.classList.remove('go');
  countLabelEl.style.animation = 'none';
  void countLabelEl.offsetWidth;
  countLabelEl.style.animation = '';
  audio.countdown(n);
}

function goRace() {
  state.mode = 'racing';
  state.raceTime = 0;
  state.lastLapStart = 0;
  state.goTimer = 0.7;
  countLabelEl.textContent = 'GO';
  countLabelEl.classList.add('go');
  countLabelEl.style.animation = 'none';
  void countLabelEl.offsetWidth;
  countLabelEl.style.animation = '';
  audio.countdown(0);
  showToast('LIGHTS OUT // <span>GO</span>', 1100);
}

function pauseRace() {
  if (state.mode !== 'racing' && state.mode !== 'countdown') return;
  state.pausedFrom = state.mode;
  state.mode = 'paused';
  pauseEl.classList.remove('is-hidden');
  audio.musicIntensity = 0.16;
}

function resumeRace() {
  if (state.mode !== 'paused') return;
  state.mode = state.pausedFrom;
  pauseEl.classList.add('is-hidden');
  audio.musicIntensity = 0.8;
}

function quitToMenu() {
  pauseEl.classList.add('is-hidden');
  resultsEl.classList.add('is-hidden');
  menuMode();
  audio.musicIntensity = 0.48;
}

function finishRace() {
  if (state.mode === 'finished') return;
  state.mode = 'finished';
  state.finishTime = state.raceTime;
  state.finishDelay = 1.1;
  state.resultsShown = false;
  countdownEl.classList.add('is-hidden');
  audio.musicIntensity = 0.38;
  const pos = getPlayerPosition();
  showToast(pos === 1 ? 'FINISH // <span>VICTORY</span>' : `FINISH // <span>P${pos}</span>`, 1600);
}

function showResults() {
  if (state.resultsShown) return;
  state.resultsShown = true;
  const entries = [
    { name: 'YOU', car: 'NISSAN R34', dist: state.dist, you: true, finished: true, time: state.finishTime },
    ...rivals.map((r) => ({ name: r.name, car: r.car, dist: r.dist, you: false, finished: r.finished, time: r.finishTime })),
  ].sort((a, b) => b.dist - a.dist);
  const playerIndex = entries.findIndex((e) => e.you);
  const pos = playerIndex + 1;
  const leader = entries[0];
  const speedForGap = Math.max(1400, state.topSpeed * SPEED_UNIT);

  resultEls.kicker.textContent = pos === 1 ? 'RACE COMPLETE // CLEAN SWEEP' : 'RACE COMPLETE // NIGHTFALL';
  resultEls.title.textContent = pos === 1 ? 'VICTORY' : pos <= 3 ? 'PODIUM' : 'DEFEAT';
  resultEls.title.style.color = pos === 1 ? '#f4f0ff' : pos <= 3 ? '#ffbd59' : '#ff2f7d';
  resultEls.pos.textContent = ordinal(pos);
  resultEls.time.textContent = formatTime(state.finishTime || state.raceTime, 2);
  resultEls.best.textContent = formatTime(state.bestLap, 2);
  resultEls.speed.innerHTML = `${Math.round(state.topSpeed)}<small>MPH</small>`;
  resultEls.list.innerHTML = entries.map((e, i) => {
    const gap = i === 0 ? 'LEADER' : formatGap((leader.dist - e.dist) / speedForGap);
    return `<li class="${e.you ? 'you' : ''}"><b>${ordinal(i + 1)}</b><span>${e.name} <small style="opacity:.45">// ${e.car}</small></span><span>${gap}</span></li>`;
  }).join('');

  resultsEl.classList.remove('is-hidden');
  raceHudEl.classList.add('is-hidden');
  touchControls.classList.add('is-hidden');
}

function getPlayerPosition() {
  let ahead = 0;
  for (const r of rivals) if (r.dist > state.dist + 0.01) ahead++;
  return ahead + 1;
}

function showToast(html, ms = 1500) {
  toastEl.innerHTML = html;
  toastEl.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ============================================================
// Update
// ============================================================

function getGearRpm(speed, throttle) {
  const thresholds = [0, 43, 84, 128, 174, 220, 300];
  let gear = 1;
  for (let i = 1; i < thresholds.length - 1; i++) {
    if (speed >= thresholds[i]) gear = i + 1;
  }
  gear = clamp(gear, 1, 6);
  const lo = thresholds[gear - 1];
  const hi = thresholds[gear];
  let rpm = 0.2 + clamp((speed - lo) / (hi - lo), 0, 1) * 0.76;
  if (throttle < 0.15) rpm *= 0.78;
  return { gear, rpm: clamp(rpm, 0.12, 0.99) };
}

function update(dt) {
  state.time += dt;

  if (state.mode === 'menu') {
    updateMenu(dt);
  } else if (state.mode === 'countdown') {
    updateCountdownState(dt);
  } else if (state.mode === 'racing') {
    updateRace(dt);
  } else if (state.mode === 'finished') {
    updateFinished(dt);
  } else if (state.mode === 'paused') {
    // Keep the engine warm but silent.
    audio.update({ rpm: state.rpm, throttle: 0, speed: state.speed, boost: 0, offroad: 0, braking: 0 });
  }

  updateRain(dt);
  updateAudio();
}

function updateMenu(dt) {
  state.menuTime += dt;
  state.dist += 760 * dt;
  const t = state.menuTime;
  state.speed = 152 + Math.sin(t * 0.5) * 6;
  state.playerX = Math.sin(t * 0.33) * 0.19 + Math.sin(t * 0.11) * 0.06;
  state.curveLean = lerp(state.curveLean, findSegment(state.dist + PLAYER_Z).curve, 0.02);
  state.bgOffset += (state.playerX * 0.9 + state.curveLean * 0.12) * dt;
  state.shake = 0.8;

  for (const r of rivals) {
    r.dist += r.speed * SPEED_UNIT * dt;
    r.z = mod(r.grid + r.dist, TRACK_LENGTH);
    r.offset = lerp(r.offset, Math.sin(t * 0.3 + r.phase) * 0.5, 0.015);
  }
  const { gear, rpm } = getGearRpm(state.speed, 0.7);
  state.gear = gear;
  state.rpm = rpm;
}

function updateCountdownState(dt) {
  const prev = state.countdown;
  state.countdown -= dt;
  state.speed = 0;
  state.playerX = lerp(state.playerX, 0, 0.04);
  state.offroad = 0;
  state.shake = 0.7;
  const { gear, rpm } = getGearRpm(0, 0.8);
  state.gear = gear;
  state.rpm = input.throttle ? 0.75 + Math.sin(state.time * 15) * 0.08 : 0.25;

  if (prev > 2.9 && state.countdown <= 2.9) updateCountdown(2);
  if (prev > 1.9 && state.countdown <= 1.9) updateCountdown(1);
  if (prev > 0 && state.countdown <= 0) goRace();
}

function updateRace(dt) {
  if (state.goTimer > 0) {
    state.goTimer -= dt;
    if (state.goTimer <= 0) countdownEl.classList.add('is-hidden');
  }

  state.raceTime += dt;
  state.collisionCooldown = Math.max(0, state.collisionCooldown - dt);
  state.collisionShake *= Math.pow(0.035, dt);

  const speedN = clamp(state.speed / 300, 0, 1);
  const throttle = input.throttle ? 1 : 0;
  const brake = input.brake ? 1 : 0;

  state.boostHeld = input.nitro && state.nitro > 1;
  const boosting = state.boostHeld && state.speed > 25;
  if (boosting && !state.boostWasActive) {
    audio.boost();
    state.collisionShake = Math.max(state.collisionShake, 0.15);
  }
  state.boostWasActive = boosting;
  state.boosting = boosting;

  let maxSpeed = 247;
  if (boosting) maxSpeed = 302;
  if (state.offroad > 0.35) maxSpeed = Math.min(maxSpeed, 105);

  if (throttle) {
    const accel = boosting ? 92 : 62;
    state.speed += accel * (1 - Math.pow(clamp(state.speed / maxSpeed, 0, 1), 1.45)) * dt;
  }
  if (brake) {
    state.speed -= 120 * dt;
  }
  if (!throttle && !brake) {
    state.speed -= (4 + state.speed * 0.045) * dt;
  }
  if (boosting) {
    state.nitro = Math.max(0, state.nitro - 24 * dt);
    if (state.nitro <= 0) {
      state.boostHeld = false;
      state.boosting = false;
      showToast('NITRO <span>EMPTY</span>', 900);
    }
  } else {
    state.nitro = Math.min(100, state.nitro + 6.5 * dt);
  }

  state.speed = clamp(state.speed, 0, 305);
  if (state.speed > maxSpeed + 10) state.speed = lerp(state.speed, maxSpeed, 1 - Math.pow(0.15, dt));
  if (state.speed < 0) state.speed = 0;
  state.topSpeed = Math.max(state.topSpeed, state.speed);

  // Steering. The car is allowed to bite the shoulder but not escape the world.
  const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const steerRate = 0.82 + speedN * 0.62;
  const prevX = state.playerX;
  state.playerX += steerInput * steerRate * dt;
  const seg = findSegment(state.dist + PLAYER_Z);
  state.playerX -= seg.curve * speedN * dt * 0.034;
  state.playerX = clamp(state.playerX, -1.19, 1.19);

  if (Math.abs(state.playerX) > 0.93) {
    state.offroad = Math.min(1, state.offroad + dt * 2.6);
    state.speed -= state.speed * 0.13 * dt;
    state.collisionShake = Math.max(state.collisionShake, 0.22);
    if (Math.random() < dt * 12) audio.noiseBurst(0.08, 900, 0.03, 0.6);
  } else {
    state.offroad = Math.max(0, state.offroad - dt * 3.4);
  }
  if (Math.abs(state.playerX) >= 1.185 && Math.abs(prevX) < 1.185) {
    state.speed *= 0.9;
    state.collisionShake = Math.max(state.collisionShake, 0.7);
    audio.crash(0.55);
  }

  // Distance and lap timing.
  const prevLap = Math.floor(state.dist / TRACK_LENGTH);
  state.dist += state.speed * SPEED_UNIT * dt;
  const lapNow = Math.floor(state.dist / TRACK_LENGTH);
  if (lapNow > prevLap) {
    const lapTime = state.raceTime - state.lastLapStart;
    state.lastLap = lapTime;
    if (!state.bestLap || lapTime < state.bestLap) state.bestLap = lapTime;
    state.lastLapStart = state.raceTime;
    if (lapNow < TOTAL_LAPS) {
      if (lapNow === TOTAL_LAPS - 1) showToast('FINAL LAP // <span>EMPTY THE TANK</span>', 1800);
      else showToast(`LAP ${lapNow + 1} // <span>KEEP IT CLEAN</span>`, 1400);
    }
    audio.beep(620, 0.08, 'square', 0.04, 180);
  }

  // Rivals.
  for (const r of rivals) {
    if (r.finished) {
      r.speed = lerp(r.speed, 0, 1 - Math.pow(0.2, dt));
    } else {
      const rSeg = findSegment(r.z);
      const curvePenalty = Math.abs(rSeg.curve) * 3.2;
      const target = r.base - curvePenalty + Math.sin(state.raceTime * 0.23 + r.phase) * 2.6;
      r.speed = lerp(r.speed, target, 1 - Math.pow(0.35, dt));
      r.dist += r.speed * SPEED_UNIT * dt;
      if (r.dist >= TRACK_LENGTH * TOTAL_LAPS) {
        r.finished = true;
        r.finishTime = state.raceTime;
        r.dist = TRACK_LENGTH * TOTAL_LAPS + 1;
      }
    }
    r.z = mod(r.grid + r.dist, TRACK_LENGTH);
    r.laneTimer -= dt;
    if (r.laneTimer <= 0) {
      r.laneTimer = 2.3 + Math.random() * 3.5;
      r.laneTarget = clamp(r.offset + (Math.random() - 0.5) * 0.55, -0.68, 0.68);
    }
    r.offset = lerp(r.offset, r.laneTarget, 1 - Math.pow(0.3, dt));

    // Contact. Only when the rival is physically close ahead.
    const rel = relativeZ(r.z, state.dist);
    if (rel > 20 && rel < 300 && Math.abs(r.offset - state.playerX) < 0.23 && state.collisionCooldown <= 0) {
      state.speed *= 0.58;
      state.playerX += (state.playerX > r.offset ? 0.26 : -0.26);
      state.playerX = clamp(state.playerX, -1.1, 1.1);
      state.collisionShake = Math.max(state.collisionShake, 1);
      state.collisionCooldown = 0.75;
      r.laneTarget = r.offset + (r.offset > state.playerX ? 0.2 : -0.2);
      audio.crash(1);
      spawnSparks();
      showToast('CONTACT // <span>BACK OFF</span>', 900);
    }
  }

  const pos = getPlayerPosition();
  if (pos !== state.position) {
    if (pos < state.position && state.position > 0) {
      showToast(`P${pos} // <span>TARGET ACQUIRED</span>`, 1200);
    } else if (pos > state.position) {
      showToast(`P${pos} // <span>PUSH HARDER</span>`, 1000);
    }
    state.prevPosition = state.position;
    state.position = pos;
  }

  const gearInfo = getGearRpm(state.speed, throttle);
  if (gearInfo.gear !== state.lastGear && state.speed > 12) {
    audio.shift();
    if (Math.random() < 0.55) audio.backfire();
  }
  state.lastGear = gearInfo.gear;
  state.gear = gearInfo.gear;
  state.rpm = gearInfo.rpm;

  state.curveLean = lerp(state.curveLean, seg.curve, 1 - Math.pow(0.2, dt));
  state.bgOffset += (state.playerX * 0.6 + state.curveLean * 0.16) * dt;
  state.shake = 0.35 + Math.pow(speedN, 2.1) * 5.2 + (boosting ? 2.8 : 0) + state.offroad * 3.4;

  if (state.dist >= TRACK_LENGTH * TOTAL_LAPS) finishRace();
}

function updateFinished(dt) {
  state.finishDelay -= dt;
  state.speed = Math.max(0, state.speed - (state.speed * 0.25 + 12) * dt);
  state.dist += state.speed * SPEED_UNIT * dt;
  state.shake = 0.4 + clamp(state.speed / 240, 0, 1) * 2.2;
  state.rpm = Math.max(0.14, state.rpm - dt * 0.3);
  state.offroad = Math.max(0, state.offroad - dt * 2);
  state.collisionShake *= Math.pow(0.05, dt);
  for (const r of rivals) {
    r.z = mod(r.grid + r.dist, TRACK_LENGTH);
    if (!r.finished) {
      r.speed = lerp(r.speed, 0, 1 - Math.pow(0.4, dt));
    }
  }
  if (!state.resultsShown && state.finishDelay <= 0) showResults();
}

function updateAudio() {
  const throttle = state.mode === 'countdown' ? (input.throttle ? 1 : 0) : (input.throttle ? 1 : 0);
  audio.update({
    rpm: state.rpm,
    throttle,
    speed: state.speed,
    boost: state.boosting ? 1 : 0,
    offroad: state.offroad,
    braking: input.brake ? 1 : 0,
  });
  speedGlow.style.opacity = String(clamp((state.speed - 90) / 230, 0, 0.82));
  boostFlash.classList.toggle('active', state.boosting);
}

// ============================================================
// Render helpers
// ============================================================

function drawPolygon(points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fill();
}

function project(p, cameraX, cameraY, cameraZ, cameraDepth) {
  p.camera.x = p.world.x - cameraX;
  p.camera.y = p.world.y - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = cameraDepth / p.camera.z;
  p.screen.x = W / 2 + p.screen.scale * p.camera.x * W / 2;
  p.screen.y = H / 2 - p.screen.scale * p.camera.y * H / 2;
  p.screen.w = p.screen.scale * ROAD_W * W / 2;
}

function fogAlpha(n) {
  return Math.max(0.03, 1 - Math.pow(n / DRAW_DISTANCE, 1.65) * 0.97);
}

function mix(base, target, t) {
  return [
    Math.round(lerp(base[0], target[0], t)),
    Math.round(lerp(base[1], target[1], t)),
    Math.round(lerp(base[2], target[2], t)),
  ];
}

const FOG_RGB = [12, 9, 26];

// ============================================================
// Background
// ============================================================

function buildBackgroundCache() {
  bgCache = makeCanvas(Math.max(1, Math.ceil(W)), Math.max(1, Math.ceil(H)));
  const g = bgCache.getContext('2d');
  const horizon = H * 0.49;
  const sky = g.createLinearGradient(0, 0, 0, horizon + 60);
  sky.addColorStop(0, '#020208');
  sky.addColorStop(0.34, '#070615');
  sky.addColorStop(0.66, '#130d29');
  sky.addColorStop(0.9, '#2a123d');
  sky.addColorStop(1, '#351544');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, horizon + 60);

  // Moon.
  const mx = W * 0.77;
  const my = H * 0.155;
  const mr = Math.min(W, H) * 0.077;
  const moonGlow = g.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 3.8);
  moonGlow.addColorStop(0, 'rgba(255,232,246,.26)');
  moonGlow.addColorStop(0.3, 'rgba(255,160,210,.11)');
  moonGlow.addColorStop(1, 'rgba(255,100,190,0)');
  g.fillStyle = moonGlow;
  g.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
  const moon = g.createRadialGradient(mx - mr * 0.3, my - mr * 0.35, mr * 0.1, mx, my, mr);
  moon.addColorStop(0, '#fff5fb');
  moon.addColorStop(0.5, '#f3d3e7');
  moon.addColorStop(0.82, '#c89bc3');
  moon.addColorStop(1, '#8f6897');
  g.fillStyle = moon;
  g.beginPath();
  g.arc(mx, my, mr, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(mx, my, mr, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = 'rgba(80,45,100,.16)';
  for (let i = 0; i < 4; i++) {
    g.fillRect(mx - mr, my - mr * 0.4 + i * mr * 0.24, mr * 2, mr * 0.045);
  }
  g.restore();

  // Static stars with a soft distribution.
  for (const s of stars) {
    g.globalAlpha = s.a;
    g.fillStyle = '#dfe6ff';
    g.fillRect(s.x * W, s.y * H, s.r, s.r);
  }
  g.globalAlpha = 1;

  // Distant city glow baked into the horizon.
  const glow = g.createLinearGradient(0, horizon - 60, 0, horizon + 20);
  glow.addColorStop(0, 'rgba(80,30,110,0)');
  glow.addColorStop(1, 'rgba(120,38,120,.16)');
  g.fillStyle = glow;
  g.fillRect(0, horizon - 60, W, 90);
}

function drawBackground(now) {
  const horizon = H * 0.49;
  if (bgCache) ctx.drawImage(bgCache, 0, 0, W, H);

  // Searchlights sweeping above the city.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const beams = [
    { x: W * 0.22, angle: -0.36 + Math.sin(now * 0.00011) * 0.17, len: H * 0.82, a: 0.075 },
    { x: W * 0.55, angle: -0.52 + Math.sin(now * 0.00008 + 2.4) * 0.2, len: H * 0.68, a: 0.055 },
    { x: W * 0.88, angle: -0.41 + Math.sin(now * 0.00009 + 4.2) * 0.16, len: H * 0.78, a: 0.05 },
  ];
  for (const b of beams) {
    ctx.save();
    ctx.translate(b.x, horizon + 20);
    ctx.rotate(b.angle);
    const g = ctx.createLinearGradient(0, 0, 0, -b.len);
    g.addColorStop(0, `rgba(155,220,255,${b.a})`);
    g.addColorStop(0.55, `rgba(120,140,255,${b.a * 0.5})`);
    g.addColorStop(1, 'rgba(100,110,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.lineTo(-b.len * 0.1, -b.len);
    ctx.lineTo(b.len * 0.1, -b.len);
    ctx.lineTo(3, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Skyline layers with parallax.
  drawSkylineLayer(skylineFar, horizon + 22, 0.52, 0.52, 0.02);
  drawSkylineLayer(skylineNear, horizon + 30, 0.82, 1, 0.06);

  // Horizon haze.
  const haze = ctx.createLinearGradient(0, horizon - H * 0.12, 0, horizon + H * 0.16);
  haze.addColorStop(0, 'rgba(20,12,40,0)');
  haze.addColorStop(0.5, 'rgba(42,19,55,.58)');
  haze.addColorStop(1, 'rgba(8,6,18,.88)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, horizon - H * 0.12, W, H * 0.28);
}

function drawSkylineLayer(img, bottom, heightRatio, alpha, parallax) {
  const drawW = Math.max(W * 1.22, 1800);
  const drawH = Math.min(H * 0.44, drawW * (img.height / img.width));
  const baseOffset = (state.dist * parallax + state.bgOffset * 28 + state.curveLean * 34) % drawW;
  const y = bottom - drawH;
  ctx.globalAlpha = alpha;
  for (let i = -1; i <= 1; i++) {
    const x = -baseOffset + i * drawW;
    ctx.drawImage(img, x, y, drawW, drawH);
  }
  ctx.globalAlpha = 1;
}

// ============================================================
// Road render
// ============================================================

let visibleSegments = [];

function renderWorld(now) {
  const speedN = clamp(state.speed / 300, 0, 1);
  const cameraDepth = BASE_DEPTH * (1 - speedN * 0.075);
  const trackPos = mod(state.dist, TRACK_LENGTH);
  const baseSegment = findSegment(trackPos);
  const basePercent = percentRemaining(trackPos, SEG_LEN);
  const playerSegment = findSegment(trackPos + PLAYER_Z);
  const playerPercent = percentRemaining(trackPos + PLAYER_Z, SEG_LEN);
  const playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);
  const cameraY = playerY + CAM_HEIGHT;
  const cameraX = state.playerX * ROAD_W;

  // A single ground wash replaces hundreds of per-segment side polygons.
  const ground = ctx.createLinearGradient(0, H * 0.44, 0, H);
  ground.addColorStop(0, '#080611');
  ground.addColorStop(0.55, '#07060f');
  ground.addColorStop(1, '#04040a');
  ctx.fillStyle = ground;
  ctx.fillRect(0, H * 0.44, W, H * 0.56);

  let maxy = H;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  visibleSegments.length = 0;

  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const segment = segments[(baseSegment.index + n) % TRACK_SEGMENTS];
    segment.looped = segment.index < baseSegment.index;
    segment.fog = 1 - fogAlpha(n);
    segment.clip = maxy;

    const loopOffset = segment.looped ? TRACK_LENGTH : 0;
    project(segment.p1, cameraX - x, cameraY, trackPos - loopOffset, cameraDepth);
    project(segment.p2, cameraX - x - dx, cameraY, trackPos - loopOffset, cameraDepth);

    x += dx;
    dx += segment.curve;

    if (segment.p1.camera.z <= cameraDepth || segment.p2.screen.y >= segment.p1.screen.y || segment.p2.screen.y >= maxy) {
      continue;
    }

    renderSegment(segment, n, maxy);
    visibleSegments.push(segment);
    maxy = segment.p1.screen.y;
  }

  // Environment back to front so nearer silhouettes overlap distant ones.
  for (let i = visibleSegments.length - 1; i >= 0; i--) {
    drawEnvironment(visibleSegments[i], now);
  }

  drawRivals(trackPos);
  drawPlayerCar(now);
  drawRain();
  drawSpeedLines(now, speedN);
  drawSparks(dtSparks);
  drawWetHaze(speedN);
}

function renderSegment(segment, n, maxy) {
  const p1 = segment.p1.screen;
  const p2 = segment.p2.screen;
  if (p2.y >= p1.y) return;

  const alpha = fogAlpha(n);
  const fogT = clamp(Math.pow(n / DRAW_DISTANCE, 1.3), 0, 1);
  const roadBase = segment.index % 2 === 0 ? [18, 17, 28] : [15, 14, 24];
  const road = mix(roadBase, FOG_RGB, fogT);

  ctx.globalAlpha = alpha;

  // Road.
  drawPolygon([
    [p1.x - p1.w, p1.y], [p1.x + p1.w, p1.y],
    [p2.x + p2.w, p2.y], [p2.x - p2.w, p2.y],
  ], `rgb(${road[0]},${road[1]},${road[2]})`);

  // Wet sheen: a soft ribbon along the crown of the road.
  if (n < 70) {
    ctx.globalAlpha = alpha * 0.075;
    drawPolygon([
      [p1.x - p1.w * 0.35, p1.y], [p1.x + p1.w * 0.35, p1.y],
      [p2.x + p2.w * 0.35, p2.y], [p2.x - p2.w * 0.35, p2.y],
    ], 'rgba(130,170,255,.8)');
    ctx.globalAlpha = alpha;
  }

  // Finish line checker.
  if (segment.index === 4) {
    const cols = 12;
    for (let c = 0; c < cols; c++) {
      const o1 = -1 + (c / cols) * 2;
      const o2 = -1 + ((c + 1) / cols) * 2;
      const color = c % 2 === 0 ? 'rgba(236,234,255,.82)' : 'rgba(16,15,26,.92)';
      drawPolygon([
        [p1.x + p1.w * o1, p1.y], [p1.x + p1.w * o2, p1.y],
        [p2.x + p2.w * o2, p2.y], [p2.x + p2.w * o1, p2.y],
      ], color);
    }
  }

  // Rumble strips only in the readable foreground.
  if (n < 115) {
    const rumbleColor = segment.index % 4 < 2 ? '86,246,255' : '255,47,125';
    ctx.globalAlpha = alpha * 0.65;
    for (const side of [-1, 1]) {
      const o = side;
      drawPolygon([
        [p1.x + p1.w * (o - 0.045), p1.y], [p1.x + p1.w * (o + 0.045), p1.y],
        [p2.x + p2.w * (o + 0.045), p2.y], [p2.x + p2.w * (o - 0.045), p2.y],
      ], `rgba(${rumbleColor},.72)`);
    }
    ctx.globalAlpha = alpha;

    // Edge neon.
    ctx.globalAlpha = alpha * 0.85;
    for (const side of [-1, 1]) {
      const color = side < 0 ? '86,246,255' : '255,47,125';
      const o = side * 0.965;
      drawPolygon([
        [p1.x + p1.w * (o - 0.012), p1.y], [p1.x + p1.w * (o + 0.012), p1.y],
        [p2.x + p2.w * (o + 0.012), p2.y], [p2.x + p2.w * (o - 0.012), p2.y],
      ], `rgba(${color},.9)`);
    }
    ctx.globalAlpha = alpha;
  }

  // Lane dashes.
  if (n < 115 && segment.index % 8 < 4) {
    ctx.globalAlpha = alpha * 0.45;
    for (const lane of [-1 / 3, 1 / 3]) {
      drawPolygon([
        [p1.x + p1.w * (lane - 0.007), p1.y], [p1.x + p1.w * (lane + 0.007), p1.y],
        [p2.x + p2.w * (lane + 0.007), p2.y], [p2.x + p2.w * (lane - 0.007), p2.y],
      ], 'rgba(215,210,235,.9)');
    }
  }
  ctx.globalAlpha = 1;

  // Save screens for sprites.
  segment.screenP1 = { x: p1.x, y: p1.y, w: p1.w, scale: p1.scale };
  segment.screenP2 = { x: p2.x, y: p2.y, w: p2.w, scale: p2.scale };
}

function drawEnvironment(segment, now) {
  const p = segment.screenP1;
  if (!p) return;
  const n = segment.index;
  const fog = clamp(Math.pow((segment.clip ? 1 : 0) + 0, 0), 0, 1);
  const alpha = clamp(1 - (segment.fog || 0) * 0.96, 0.02, 1);
  const deco = segment.deco;

  if (deco.building) {
    const b = deco.building;
    const sprite = buildingSprites[b.variant];
    const scale = p.scale;
    const drawH = scale * b.height * H / 2;
    const drawW = drawH * (sprite.width / sprite.height);
    if (drawH > 2 && drawH < H * 2.5) {
      const baseX = p.x + b.side * p.w * (1.38 + b.offset);
      const x = b.side < 0 ? baseX - drawW : baseX;
      ctx.globalAlpha = alpha * 0.92;
      ctx.drawImage(sprite, x, p.y - drawH, drawW, drawH);
      ctx.globalAlpha = 1;
    }
  }

  if (deco.billboard) {
    const b = deco.billboard;
    const sprite = billboardSprites[b.variant];
    const scale = p.scale;
    const drawW = scale * 1900 * W / 2;
    const drawH = drawW * (sprite.height / sprite.width);
    if (drawW > 2 && drawW < W * 1.6) {
      const baseX = p.x + b.side * p.w * (1.2 + b.offset);
      const x = b.side < 0 ? baseX - drawW : baseX;
      const y = p.y - scale * b.height * H / 2;
      ctx.globalAlpha = alpha * 0.86;
      ctx.drawImage(sprite, x, y, drawW, drawH);
      ctx.globalAlpha = 1;
    }
  }

  if (deco.lamp) {
    const scale = p.scale;
    const poleH = scale * 1550 * H / 2;
    if (poleH > 1) {
      const lineW = Math.max(0.6, scale * 15 * W / 2);
      for (const side of [-1, 1]) {
        const bx = p.x + side * p.w * 1.075;
        const ty = p.y - poleH;
        ctx.globalAlpha = alpha * 0.7;
        ctx.strokeStyle = 'rgba(100,105,135,.65)';
        ctx.lineWidth = lineW;
        ctx.beginPath();
        ctx.moveTo(bx, p.y);
        ctx.lineTo(bx + side * p.w * 0.03, ty);
        ctx.stroke();
        const color = side < 0 ? 'cyan' : 'pink';
        const glow = glowSprites[color];
        const gs = Math.max(2, scale * 310 * W / 2);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.7;
        ctx.drawImage(glow, bx + side * p.w * 0.03 - gs / 2, ty - gs / 2, gs, gs);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
    }
  }

  if (deco.gantry) {
    drawGantry(segment);
  }
}

function drawGantry(segment) {
  const a = segment.screenP1;
  const b = segment.screenP2;
  if (!a || !b) return;
  const alpha = clamp(1 - (segment.fog || 0) * 0.9, 0.1, 1);
  const h1 = a.scale * 2450 * H / 2;
  const h2 = b.scale * 2450 * H / 2;
  const y1 = a.y - h1;
  const y2 = b.y - h2;
  const x1l = a.x - a.w * 1.08;
  const x1r = a.x + a.w * 1.08;
  const x2l = b.x - b.w * 1.08;
  const x2r = b.x + b.w * 1.08;
  const isStart = segment.index === 4;
  const color = isStart ? '86,246,255' : '255,47,125';

  ctx.globalAlpha = alpha * 0.8;
  ctx.strokeStyle = 'rgba(90,85,115,.8)';
  ctx.lineWidth = Math.max(0.8, a.scale * 34 * W / 2);
  ctx.beginPath();
  ctx.moveTo(x1l, a.y);
  ctx.lineTo(x1l, y1);
  ctx.moveTo(x1r, a.y);
  ctx.lineTo(x1r, y1);
  ctx.stroke();

  // Beam.
  drawPolygon([
    [x1l, y1], [x1r, y1], [x2r, y2], [x2l, y2],
  ], 'rgba(12,10,22,.9)');
  ctx.strokeStyle = `rgba(${color},.9)`;
  ctx.lineWidth = Math.max(1, a.scale * 12 * W / 2);
  ctx.beginPath();
  ctx.moveTo(x1l, y1 + 2);
  ctx.lineTo(x1r, y1 + 2);
  ctx.stroke();

  if (isStart && a.w > 30) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#e9e5f6';
    ctx.font = `900 ${Math.max(5, Math.min(20, a.scale * 480 * W / 2))}px "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('NIGHTFALL', (x1l + x1r) / 2, y1 + h1 * 0.1 + 6);
  }
  ctx.globalAlpha = 1;
}

// ============================================================
// Rival rendering
// ============================================================

function drawRivals(trackPos) {
  const list = [];
  for (const r of rivals) {
    const rel = relativeZ(r.z, trackPos);
    if (rel > 180 && rel < DRAW_DISTANCE * SEG_LEN - 300) list.push({ r, rel });
  }
  list.sort((a, b) => b.rel - a.rel);

  for (const { r, rel } of list) {
    const seg = findSegment(r.z);
    if (!seg.screenP1) continue;
    const f = percentRemaining(r.z, SEG_LEN);
    const p1 = seg.screenP1;
    const p2 = seg.screenP2;
    const x = lerp(p1.x, p2.x, f);
    const y = lerp(p1.y, p2.y, f);
    const scale = lerp(p1.scale, p2.scale, f);
    const sx = x + scale * r.offset * ROAD_W * W / 2;
    const sprite = rivalSprites[r.id % rivalSprites.length];
    const carW = scale * 1180 * W / 2;
    const carH = carW * (sprite.height / sprite.width);
    if (carW < 1 || carW > W * 1.4) continue;
    const alpha = clamp(1 - (seg.fog || 0) * 0.95, 0.02, 1);
    ctx.globalAlpha = alpha;
    // Tail-light reflection on the road.
    ctx.globalCompositeOperation = 'lighter';
    const glow = glowSprites[r.id % 2 === 0 ? 'pink' : 'cyan'];
    const gs = Math.max(4, carW * 0.9);
    ctx.globalAlpha = alpha * 0.35;
    ctx.drawImage(glow, sx - gs / 2, y - gs * 0.35, gs, gs * 0.55);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, sx - carW / 2, y - carH * 0.95, carW, carH);
    ctx.globalAlpha = 1;
  }
}

// ============================================================
// Player car
// ============================================================

function drawPlayerCar(now) {
  const speedN = clamp(state.speed / 300, 0, 1);
  const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const carScale = Math.min(W / 1440, 1.22) * (1 + speedN * 0.018);
  const baseY = H - Math.max(44, H * 0.052);
  const bounce = Math.sin(now * 0.017) * speedN * 2.2 + (Math.random() - 0.5) * speedN * 1.2;
  const cx = W / 2 + Math.sin(now * 0.004) * speedN * 1.5;

  ctx.save();
  ctx.translate(cx, baseY + bounce);
  ctx.rotate(-steerInput * 0.012 + Math.sin(now * 0.0017) * 0.0025);
  ctx.scale(carScale, carScale);

  const brake = input.brake && state.speed > 1;
  const boosting = state.boosting;

  // Wet road underglow.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ug = ctx.createRadialGradient(0, -10, 8, 0, -10, 260);
  ug.addColorStop(0, boosting ? 'rgba(86,246,255,.34)' : 'rgba(255,47,125,.2)');
  ug.addColorStop(0.38, 'rgba(86,120,255,.1)');
  ug.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ug;
  ctx.fillRect(-280, -92, 560, 110);
  ctx.restore();

  // Ground shadow.
  const shadow = ctx.createRadialGradient(0, -6, 8, 0, -6, 220);
  shadow.addColorStop(0, 'rgba(0,0,0,.85)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(0, -5, 228, 28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Exhaust flames.
  if (boosting || (input.throttle && Math.random() < 0.18)) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      const fx = side * 72;
      const len = boosting ? 55 + Math.random() * 32 : 18 + Math.random() * 12;
      const fg = ctx.createLinearGradient(fx, -22, fx, -22 + len);
      fg.addColorStop(0, 'rgba(255,255,255,.95)');
      fg.addColorStop(0.25, 'rgba(86,246,255,.9)');
      fg.addColorStop(0.65, 'rgba(120,80,255,.45)');
      fg.addColorStop(1, 'rgba(120,40,255,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(fx - 7, -22);
      ctx.quadraticCurveTo(fx - 3, -22 + len * 0.5, fx, -22 + len);
      ctx.quadraticCurveTo(fx + 3, -22 + len * 0.5, fx + 7, -22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Wheels.
  for (const side of [-1, 1]) {
    const wx = side * 184;
    ctx.fillStyle = '#030306';
    roundRect(ctx, wx - 27, -82, 54, 78, 12);
    ctx.fill();
    ctx.fillStyle = 'rgba(120,125,155,.14)';
    roundRect(ctx, wx - 20, -74, 40, 55, 7);
    ctx.fill();
    ctx.fillStyle = '#11111a';
    roundRect(ctx, wx - 13, -65, 26, 35, 5);
    ctx.fill();
  }

  // Main body.
  const body = ctx.createLinearGradient(0, -202, 0, -10);
  body.addColorStop(0, '#303141');
  body.addColorStop(0.24, '#171824');
  body.addColorStop(0.62, '#0d0d16');
  body.addColorStop(1, '#05050a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-210, -27);
  ctx.lineTo(-218, -69);
  ctx.quadraticCurveTo(-218, -105, -179, -121);
  ctx.lineTo(-132, -134);
  ctx.lineTo(-101, -177);
  ctx.quadraticCurveTo(-82, -198, 0, -201);
  ctx.quadraticCurveTo(82, -198, 101, -177);
  ctx.lineTo(132, -134);
  ctx.lineTo(179, -121);
  ctx.quadraticCurveTo(218, -105, 218, -69);
  ctx.lineTo(210, -27);
  ctx.quadraticCurveTo(179, -13, 145, -11);
  ctx.lineTo(-145, -11);
  ctx.quadraticCurveTo(-179, -13, -210, -27);
  ctx.closePath();
  ctx.fill();

  // Body edge light.
  ctx.strokeStyle = 'rgba(86,246,255,.16)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Fender highlights.
  const fender = ctx.createLinearGradient(-220, -130, -80, -30);
  fender.addColorStop(0, 'rgba(86,246,255,.12)');
  fender.addColorStop(0.5, 'rgba(255,255,255,.02)');
  fender.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fender;
  ctx.beginPath();
  ctx.moveTo(-214, -72);
  ctx.lineTo(-176, -119);
  ctx.lineTo(-124, -132);
  ctx.lineTo(-146, -88);
  ctx.lineTo(-199, -52);
  ctx.closePath();
  ctx.fill();

  const fenderR = ctx.createLinearGradient(220, -130, 80, -30);
  fenderR.addColorStop(0, 'rgba(255,47,125,.11)');
  fenderR.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fenderR;
  ctx.beginPath();
  ctx.moveTo(214, -72);
  ctx.lineTo(176, -119);
  ctx.lineTo(124, -132);
  ctx.lineTo(146, -88);
  ctx.lineTo(199, -52);
  ctx.closePath();
  ctx.fill();

  // Rear window.
  const win = ctx.createLinearGradient(0, -196, 0, -138);
  win.addColorStop(0, '#372c59');
  win.addColorStop(0.32, '#1b1830');
  win.addColorStop(1, '#05040b');
  ctx.fillStyle = win;
  ctx.beginPath();
  ctx.moveTo(-93, -185);
  ctx.lineTo(-70, -151);
  ctx.lineTo(70, -151);
  ctx.lineTo(93, -185);
  ctx.quadraticCurveTo(0, -196, -93, -185);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,180,255,.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Window reflection.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-88, -182);
  ctx.lineTo(-68, -155);
  ctx.lineTo(-18, -155);
  ctx.lineTo(-56, -182);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,.055)';
  ctx.fill();
  ctx.restore();

  // Rear deck and spoiler.
  ctx.fillStyle = '#0a0a12';
  roundRect(ctx, -154, -156, 308, 9, 4);
  ctx.fill();
  ctx.fillStyle = '#171824';
  ctx.fillRect(-132, -149, 7, 20);
  ctx.fillRect(125, -149, 7, 20);
  ctx.fillStyle = 'rgba(86,246,255,.6)';
  ctx.fillRect(-154, -156, 308, 1.5);

  // BNR34 signature: four round tail lamps in dark housings.
  ctx.fillStyle = '#08080d';
  roundRect(ctx, -184, -126, 94, 30, 7);
  ctx.fill();
  roundRect(ctx, 90, -126, 94, 30, 7);
  ctx.save();
  ctx.shadowColor = '#ff2f7d';
  ctx.shadowBlur = brake ? 30 : 17;
  for (const x of [-153, -116, 116, 153]) {
    const lamp = ctx.createRadialGradient(x - 4, -116, 1, x, -111, 15);
    lamp.addColorStop(0, brake ? '#fff2f7' : '#ffadc6');
    lamp.addColorStop(0.42, brake ? '#ffd7e3' : '#ff3b7f');
    lamp.addColorStop(1, '#d1134d');
    ctx.fillStyle = lamp;
    ctx.beginPath();
    ctx.arc(x, -111, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,228,.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();

  // Center garnish.
  ctx.fillStyle = brake ? 'rgba(255,215,230,.55)' : 'rgba(255,47,125,.32)';
  ctx.fillRect(-32, -111, 64, 3);

  // Bumper details.
  ctx.fillStyle = '#08080d';
  roundRect(ctx, -134, -83, 268, 34, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.07)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Plate.
  ctx.fillStyle = '#d6d1e2';
  roundRect(ctx, -35, -77, 70, 21, 2);
  ctx.fill();
  ctx.fillStyle = '#191523';
  ctx.font = 'bold 10px "DejaVu Sans Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('NF-07', 0, -62);

  // Diffuser fins.
  ctx.fillStyle = '#040407';
  for (let i = -3; i <= 3; i++) {
    ctx.fillRect(i * 22 - 3, -45, 6, 23);
  }

  // Exhaust tips.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#181821';
    ctx.beginPath();
    ctx.ellipse(side * 72, -23, 12, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = boosting ? 'rgba(86,246,255,.95)' : 'rgba(255,140,80,.65)';
    ctx.beginPath();
    ctx.ellipse(side * 72, -23, 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Side mirror / roof accents.
  ctx.fillStyle = '#0a0a12';
  ctx.fillRect(-116, -176, 24, 6);
  ctx.fillRect(92, -176, 24, 6);

  // Little roof fin.
  ctx.fillStyle = '#151521';
  ctx.beginPath();
  ctx.moveTo(-7, -199);
  ctx.lineTo(7, -199);
  ctx.lineTo(10, -187);
  ctx.lineTo(-10, -187);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function roundRect(c, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

// ============================================================
// Weather and effects
// ============================================================

let rain = [];
let sparks = [];
let dtSparks = 0;

function buildRain() {
  const rng = mulberry32(5511);
  rain = [];
  const count = Math.floor(clamp(W / 11, 70, 170));
  for (let i = 0; i < count; i++) {
    rain.push({
      x: rng() * W,
      y: rng() * H,
      len: 5 + rng() * 18,
      speed: 320 + rng() * 550,
      a: 0.06 + rng() * 0.22,
    });
  }
}

function updateRain(dt) {
  const speedN = clamp(state.speed / 260, 0, 1);
  const drift = 60 + speedN * 240;
  for (const d of rain) {
    d.y += (d.speed + speedN * 900) * dt;
    d.x -= drift * dt;
    if (d.y > H + 30) {
      d.y = -30;
      d.x = Math.random() * W;
    }
    if (d.x < -30) d.x = W + 20;
  }
  for (const s of sparks) {
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vy += 780 * dt;
    s.vx *= Math.pow(0.2, dt);
  }
  sparks = sparks.filter((s) => s.life > 0);
  dtSparks = dt;
}

function drawRain() {
  const speedN = clamp(state.speed / 280, 0, 1);
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(170,200,255,.22)';
  ctx.beginPath();
  for (const d of rain) {
    ctx.globalAlpha = d.a * (0.45 + speedN * 0.8);
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x + d.len * (0.15 + speedN * 0.4), d.y - d.len * (0.55 + speedN * 0.7));
  }
  ctx.stroke();
  ctx.restore();
}

function drawSpeedLines(now, speedN) {
  if (speedN < 0.22) return;
  const alpha = Math.pow(speedN, 2.2) * 0.32 + (state.boosting ? 0.08 : 0);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = state.boosting ? 'rgba(86,246,255,.7)' : 'rgba(190,205,255,.55)';
  ctx.lineWidth = 1;
  const cx = W / 2;
  const cy = H * 0.49;
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.sin(now * 0.0004 + i) * 0.05;
    const inner = Math.min(W, H) * (0.29 + ((i * 37) % 10) * 0.012);
    const outer = inner + Math.min(W, H) * (0.09 + speedN * 0.16);
    ctx.globalAlpha = alpha * (0.35 + ((i * 13) % 7) / 10);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner * 0.66);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer * 0.66);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWetHaze(speedN) {
  const g = ctx.createLinearGradient(0, H * 0.78, 0, H);
  g.addColorStop(0, 'rgba(20,15,40,0)');
  g.addColorStop(0.55, `rgba(24,16,50,${0.08 + speedN * 0.05})`);
  g.addColorStop(1, 'rgba(5,4,13,.4)');
  ctx.fillStyle = g;
  ctx.fillRect(0, H * 0.78, W, H * 0.22);
}

function spawnSparks() {
  const baseY = H - Math.max(60, H * 0.08);
  for (let i = 0; i < 26; i++) {
    sparks.push({
      x: W / 2 + (Math.random() - 0.5) * 180,
      y: baseY - 60 - Math.random() * 40,
      vx: (Math.random() - 0.5) * 480,
      vy: -100 - Math.random() * 260,
      life: 0.35 + Math.random() * 0.45,
      size: 1 + Math.random() * 2.4,
    });
  }
}

function drawSparks(dt) {
  if (!sparks.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of sparks) {
    ctx.globalAlpha = clamp(s.life * 2.4, 0, 1);
    ctx.fillStyle = Math.random() > 0.35 ? '#ffbd59' : '#ff2f7d';
    ctx.fillRect(s.x, s.y, s.size, s.size);
  }
  ctx.restore();
}

// ============================================================
// HUD
// ============================================================

let hudAccum = 0;

function updateHud(force = false) {
  if (!force && state.mode !== 'racing' && state.mode !== 'countdown' && state.mode !== 'finished') return;
  const lap = clamp(Math.floor(state.dist / TRACK_LENGTH) + 1, 1, TOTAL_LAPS);
  hud.pos.textContent = String(getPlayerPosition());
  hud.lap.textContent = String(lap);
  hud.time.textContent = formatTime(state.raceTime, 1);
  hud.speed.textContent = String(Math.round(state.speed)).padStart(3, '0');
  hud.gear.textContent = String(state.gear);
  hud.nitro.style.transform = `scaleX(${clamp(state.nitro / 100, 0, 1)})`;
  hud.nitroPct.textContent = String(Math.round(state.nitro));
  hud.rpm.style.width = `${(state.rpm * 100).toFixed(1)}%`;
  const gaugeN = clamp(state.speed / 300, 0, 1);
  hud.gauge.style.strokeDashoffset = String(386 * (1 - gaugeN));
}

// ============================================================
// Main loop
// ============================================================

let last = performance.now();
let paused = false;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  update(dt);

  const shakeAmp = state.shake + state.collisionShake * 15 + (state.offroad > 0.1 ? state.offroad * 3.5 : 0);
  const sx = (Math.random() - 0.5) * shakeAmp * 1.4;
  const sy = (Math.random() - 0.5) * shakeAmp * 1.15;
  const rot = (Math.random() - 0.5) * shakeAmp * 0.00075;

  ctx.save();
  ctx.translate(sx, sy);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(rot);
  ctx.translate(-W / 2, -H / 2);

  const perf0 = performance.now();
  drawBackground(now);
  const perf1 = performance.now();
  renderWorld(now);
  const perf2 = performance.now();

  ctx.restore();
  window.NIGHTFALL && (window.NIGHTFALL.perf = { bg: perf1 - perf0, world: perf2 - perf1, frame: perf2 - perf0 });

  if (state.mode === 'racing' || state.mode === 'countdown' || state.mode === 'finished' || state.mode === 'paused') {
    hudAccum += dt;
    if (hudAccum > 0.055) {
      hudAccum = 0;
      updateHud();
    }
  }

  requestAnimationFrame(frame);
}

// ============================================================
// Boot
// ============================================================

buildTrack();
buildSprites();
makeRivals();
resize();
menuMode();
requestAnimationFrame(frame);

// Expose a tiny debug handle for screenshot/automation checks.
window.NIGHTFALL = {
  start: startRace,
  state,
  input,
  setSpeed(v) { state.speed = v; },
  setNitro(v) { state.nitro = v; },
  skipCountdown() {
    state.mode = 'racing';
    state.countdown = 0;
    countdownEl.classList.add('is-hidden');
    state.raceTime = 0;
    state.lastLapStart = 0;
  },
  toResults() {
    state.dist = TRACK_LENGTH * TOTAL_LAPS;
    state.raceTime = 100;
    state.bestLap = 32.4;
    state.topSpeed = 286;
    state.mode = 'finished';
    state.resultsShown = false;
    state.finishDelay = 0;
  },
};

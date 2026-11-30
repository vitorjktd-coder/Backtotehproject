import * as THREE from '../vendor/three.module.js';
import { createWorld } from './world.js';
import { Enemy } from './enemy.js';
import { Effects } from './effects.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);
const stage = $('stage');
const canvas = $('game');

const TOTAL_TARGETS = 8;
const MISSION_TIME = 150;
const MAG_SIZE = 5;
const RELOAD_TIME = 2.05;
const BOLT_TIME = .78;
const SCOPE_FOV = 8.5;
const HIP_FOV = 55;
const PLAYER_POS = new THREE.Vector3(0, 9.5, 19.5);
const START_YAW = .01;
const START_PITCH = -.045;

const el = {
  menu: $('menu'), pause: $('pause'), result: $('result'), intro: $('intro'),
  fade: $('fade'), flash: $('flash'), bloodLens: $('blood-lens'),
  cinematic: $('cinematic'), xray: $('xray'), killtext: $('killtext'),
  killWord: $('kill-word'), killDist: $('kill-dist'), killScore: $('kill-score'), killPart: $('kill-part'),
  cineSpeed: $('cine-speed'), cineMode: $('cine-mode'),
  tickerRange: $('ticker-range'), tickerVelocity: $('ticker-velocity'), tickerEnergy: $('ticker-energy'),
  timer: $('timer'), score: $('score'), objectivePips: $('objective-pips'), objectiveCount: $('objective-count'),
  ammo: $('ammo'), reloadFill: $('reload-fill'), breathFill: $('breath-fill'), breathLabel: $('breath-label'),
  windArrow: $('wind-arrow'), windSpeed: $('wind-speed'), rangeReadout: $('range-readout'),
  heading: $('heading'), statusText: $('status-text'), statusLine: document.querySelector('.status-line'),
  targetMarkers: $('target-markers'), hitmarker: $('hitmarker'), toast: $('toast'),
  scopeRange: $('scope-range'), scopeWind: $('scope-wind'), scopeHold: $('scope-hold'),
  startBtn: $('start-btn'), resumeBtn: $('resume-btn'), restartBtn: $('restart-btn'),
  resultKicker: $('result-kicker'), resultTitle: $('result-title'), resultSub: $('result-sub'),
  resKills: $('res-kills'), resHeads: $('res-heads'), resAcc: $('res-acc'), resLong: $('res-long'), resScore: $('res-score'),
  error: $('error')
};

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (error) {
  el.error.textContent = 'WebGL could not start on this device. Try Chrome or Edge with hardware acceleration enabled.';
  el.error.classList.remove('hidden');
  throw error;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x090b08);
const camera = new THREE.PerspectiveCamera(HIP_FOV, 16 / 9, .05, 1200);
camera.rotation.order = 'YXZ';

const world = createWorld(scene);
const effects = new Effects(scene);
const sound = new Sound();
const raycaster = new THREE.Raycaster();
raycaster.far = 700;

const enemies = [];
const markers = [];
const muzzleFlashes = [];
const playerPos = PLAYER_POS.clone();

const game = {
  state: 'menu',
  yaw: START_YAW, pitch: START_PITCH, yawT: START_YAW, pitchT: START_PITCH,
  scoped: true, fovTarget: SCOPE_FOV,
  breath: 1, steadying: false, breathLock: 0,
  recoilPitch: 0, recoilYaw: 0, shake: 0,
  ammo: MAG_SIZE, reloading: false, reloadT: 0, boltT: 0,
  score: 0, kills: 0, headshots: 0, shots: 0, hits: 0, bestDist: 0,
  time: MISSION_TIME, elapsed: 0, timeScale: 1,
  streak: 0, lastKill: -99999,
  wind: { speed: 2.2, sign: 1 },
  killParts: [],
  aimedEnemy: null,
  pendingWin: false,
  pendingToast: null,
  hadLock: false,
  returnTimer: 0,
  lastLowTimeToast: 0
};

let bulletcam = null;
let killcam = null;
let misscam = null;
let tracer = null;
let muzzleLight = null;
let toastTimer = 0;

function buildUI(){
  el.objectivePips.innerHTML = '';
  for (let i = 0; i < TOTAL_TARGETS; i++){
    const p = document.createElement('i');
    el.objectivePips.appendChild(p);
  }
  el.ammo.innerHTML = '';
  for (let i = 0; i < MAG_SIZE; i++){
    const a = document.createElement('i');
    el.ammo.appendChild(a);
  }
}

function resetGame(){
  clearTimeout(game.returnTimer);
  clearTimeout(toastTimer);
  if (bulletcam) removeTracer();
  bulletcam = killcam = misscam = null;
  game.state = game.state === 'menu' ? 'menu' : game.state;
  game.pendingWin = false;
  game.pendingToast = null;
  game.score = 0; game.kills = 0; game.headshots = 0; game.shots = 0; game.hits = 0; game.bestDist = 0;
  game.time = MISSION_TIME;
  game.elapsed = 0;
  game.timeScale = 1;
  game.streak = 0; game.lastKill = -99999;
  game.killParts = [];
  game.aimedEnemy = null;
  game.ammo = MAG_SIZE;
  game.reloading = false; game.reloadT = 0; game.boltT = 0;
  game.recoilPitch = 0; game.recoilYaw = 0; game.shake = 0;
  game.breath = 1; game.steadying = false; game.breathLock = 0;
  game.yaw = START_YAW; game.pitch = START_PITCH;
  game.yawT = START_YAW; game.pitchT = START_PITCH;
  game.scoped = true; game.fovTarget = SCOPE_FOV;
  game.wind.speed = 1.2 + Math.random() * 2.8;
  game.wind.sign = Math.random() < .5 ? -1 : 1;
  game.lastLowTimeToast = 0;

  // clear enemies & markers
  for (const e of enemies){ scene.remove(e.root); }
  enemies.length = 0;
  el.targetMarkers.innerHTML = '';
  markers.length = 0;

  effects.clear();
  spawnEnemies();

  el.result.classList.add('hidden');
  el.pause.classList.add('hidden');
  el.fade.style.opacity = '0';
  el.cinematic.classList.remove('show');
  el.xray.classList.remove('show');
  el.killtext.classList.remove('show');
  el.bloodLens.classList.remove('show');
  el.toast.classList.remove('show');
  stage.classList.remove('finished', 'cinematic', 'paused');
  stage.classList.toggle('scoped', game.scoped);
  if (muzzleLight) muzzleLight.intensity = 0;
  while (muzzleFlashes.length){
    const f = muzzleFlashes.pop();
    scene.remove(f.sprite);
    f.sprite.material.dispose();
  }

  camera.up.set(0, 1, 0);
  camera.rotation.order = 'YXZ';
  camera.position.copy(playerPos);
  camera.rotation.set(game.pitch, game.yaw, 0);
  camera.fov = HIP_FOV;
  camera.updateProjectionMatrix();

  if (!muzzleLight){
    muzzleLight = new THREE.PointLight(0xffb060, 0, 40, 2);
    scene.add(muzzleLight);
  }

  updateAmmoPips();
  updatePips();
  updateHUD(true);
}

function spawnEnemies(){
  const paths = [
    [[-8, -70], [14, -72], [14, -58], [-8, -56]],
    [[10, -92], [-12, -96], [-12, -82], [10, -80]],
    [[-2, -128], [12, -132], [12, -146], [-2, -142]],
    [[26, -118], [26, -148], [12, -152]],
    [[-30, -150], [-10, -156], [-10, -170]],
    [[18, -64], [18, -82], [2, -86]],
    [[-30, -90], [-30, -118], [-22, -118]],
    [[32, -84], [32, -104], [28, -104]]
  ];
  for (let i = 0; i < paths.length; i++){
    const e = new Enemy(scene, { path: paths[i], speed: 1.0 + Math.random() * .55, id: i });
    enemies.push(e);
    const m = document.createElement('div');
    m.className = 'tmark';
    const b = document.createElement('b');
    b.textContent = '---';
    m.appendChild(b);
    el.targetMarkers.appendChild(m);
    e.marker = m;
    e.markerLabel = b;
    markers.push(m);
  }
}

function beginMission(){
  game.state = 'playing';
  game.scoped = true;
  game.fovTarget = SCOPE_FOV;
  stage.classList.add('playing', 'scoped');
  stage.classList.remove('finished', 'paused', 'cinematic');
  el.menu.classList.add('hidden');
  el.pause.classList.add('hidden');
  el.result.classList.add('hidden');
  el.fade.style.opacity = '1';
  setTimeout(() => { el.fade.style.opacity = '0'; }, 80);
  sound.init();
  sound.ui();
  requestLock();
  game.hadLock = false;
  showToast('8 HOSTILES // WEAPONS FREE', false, 1700);
  updateHUD(true);
}

function endGame(win){
  if (game.state === 'result') return;
  game.state = 'result';
  game.scoped = false;
  sound.slowmo(false);
  if (document.pointerLockElement) document.exitPointerLock?.();
  stage.classList.remove('scoped', 'cinematic', 'paused');
  stage.classList.add('finished');
  el.cinematic.classList.remove('show');
  el.xray.classList.remove('show');
  el.killtext.classList.remove('show');
  el.bloodLens.classList.remove('show');
  el.result.classList.remove('hidden');

  const acc = game.shots ? Math.round(game.hits / game.shots * 100) : 0;
  el.resultKicker.textContent = win ? 'OPERATION COMPLETE' : 'OPERATION FAILED';
  el.resultTitle.textContent = win ? 'CELL ELIMINATED' : 'EXFIL MISSED';
  el.resultTitle.classList.toggle('fail', !win);
  el.resultSub.textContent = win
    ? 'All eight hostiles confirmed down. The ridge goes quiet. Nobody saw you.'
    : 'The window closed with hostiles still moving. The cell slipped back into the ruins.';
  el.resKills.textContent = String(game.kills);
  el.resHeads.textContent = String(game.headshots);
  el.resAcc.textContent = `${acc}%`;
  el.resLong.textContent = `${Math.round(game.bestDist)}M`;
  el.resScore.textContent = String(game.score);
  if (win) sound.complete(); else sound.fail();
}

function restartGame(){
  el.result.classList.add('hidden');
  stage.classList.remove('finished');
  resetGame();
  beginMission();
}

function pauseGame(){
  if (game.state !== 'playing') return;
  game.state = 'paused';
  stage.classList.add('paused');
  el.pause.classList.remove('hidden');
  game.steadying = false;
  sound.ui();
  if (document.pointerLockElement) document.exitPointerLock?.();
}

function resumeGame(){
  if (game.state !== 'paused') return;
  game.state = 'playing';
  stage.classList.remove('paused');
  el.pause.classList.add('hidden');
  sound.ui();
  requestLock();
}

function requestLock(){
  try {
    const result = canvas.requestPointerLock?.();
    if (result && result.catch) result.catch(() => {});
  } catch {}
}

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (locked){
    game.hadLock = true;
  } else if (game.hadLock && game.state === 'playing'){
    pauseGame();
  } else if (game.state !== 'playing'){
    game.hadLock = false;
  }
});

// ---------- input ----------
stage.addEventListener('contextmenu', e => e.preventDefault());

stage.addEventListener('mousedown', e => {
  if (e.target.closest('button')) return;
  if (game.state !== 'playing') return;
  if (e.button === 2){
    e.preventDefault();
    toggleScope();
    return;
  }
  if (e.button === 0){
    e.preventDefault();
    if (!document.pointerLockElement && game.hadLock === false){
      // headless / fallback: clicking still locks when possible
      requestLock();
    }
    if (!game.scoped) toggleScope(true);
    else fire();
  }
});

document.addEventListener('mousemove', e => {
  if (game.state !== 'playing') return;
  const locked = document.pointerLockElement === canvas;
  const sens = game.scoped ? .00038 : .0021;
  if (locked){
    game.yawT -= e.movementX * sens;
    game.pitchT -= e.movementY * sens;
  } else {
    const r = stage.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width * 2 - 1;
    const ny = (e.clientY - r.top) / r.height * 2 - 1;
    if (nx < -1.05 || nx > 1.05 || ny < -1.05 || ny > 1.05) return;
    game.yawT = -nx * .62;
    game.pitchT = START_PITCH - ny * .30;
  }
  game.yawT = THREE.MathUtils.clamp(game.yawT, -.66, .66);
  game.pitchT = THREE.MathUtils.clamp(game.pitchT, -.44, .14);
});

window.addEventListener('keydown', e => {
  if (e.code === 'Escape'){
    if (game.state === 'paused') resumeGame();
    else if (game.state === 'playing' && !document.pointerLockElement) pauseGame();
    return;
  }
  if (game.state !== 'playing') return;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight'){
    if (game.scoped && game.breath > .02) game.steadying = true;
  }
  if (e.code === 'KeyR') startReload();
});

window.addEventListener('keyup', e => {
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') game.steadying = false;
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing') pauseGame();
});

el.startBtn.addEventListener('click', () => {
  sound.init();
  resetGame();
  beginMission();
});
el.restartBtn.addEventListener('click', restartGame);
el.resumeBtn.addEventListener('click', resumeGame);

// ---------- scope ----------
function toggleScope(force){
  if (game.state !== 'playing') return;
  game.scoped = force === undefined ? !game.scoped : force;
  game.fovTarget = game.scoped ? SCOPE_FOV : HIP_FOV;
  stage.classList.toggle('scoped', game.scoped);
  sound.ui();
}

// ---------- firing ----------
function fire(){
  if (game.state !== 'playing' || game.reloading || game.boltT > 0) return;
  if (game.ammo <= 0){
    sound.dry();
    startReload();
    return;
  }
  game.ammo--;
  game.shots++;
  game.boltT = BOLT_TIME;
  updateAmmoPips();

  const dir = aimDirection();
  const shot = resolveShot(dir);
  shot.origin = camera.position.clone();
  shot.dir = dir;

  game.recoilPitch += .0165 + Math.random() * .005;
  game.recoilYaw += (Math.random() - .5) * .006;
  game.shake = 1;
  sound.shot();
  flashScreen('fire');
  spawnMuzzle(shot.origin, dir);

  for (const e of enemies) if (!e.dead) e.setAlert(6.5);

  bulletcam = {
    t: 0,
    dur: .22 + Math.min(.18, shot.distance / 900),
    shot,
    bulletPos: shot.origin.clone()
  };
  createTracer(shot.origin, dir);
  game.state = 'bulletcam';
  game.timeScale = .34;
  stage.classList.add('cinematic');
  el.cineMode.textContent = 'SHOT CAM';
  el.cineSpeed.textContent = '0.34×';
  el.killtext.classList.remove('show');
  el.xray.classList.remove('show');
  el.bloodLens.classList.remove('show');
  el.toast.classList.remove('show');
}

function aimDirection(){
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  // wind pushes the projectile; the shooter has to hold off
  dir.x += game.wind.speed * game.wind.sign * .0016;
  const spread = (game.steadying && game.breath > .05) ? .00035 : .00095;
  dir.x += (Math.random() - .5) * spread;
  dir.y += (Math.random() - .5) * spread;
  dir.z += (Math.random() - .5) * spread * .15;
  dir.normalize();
  return dir;
}

function resolveShot(dir){
  scene.updateMatrixWorld(true);
  const hitboxes = [];
  for (const e of enemies) if (!e.dead) hitboxes.push(...e.hitboxes);
  raycaster.set(camera.position, dir);
  const eHits = raycaster.intersectObjects(hitboxes, false);
  const wHits = raycaster.intersectObjects(world.colliders, true);
  let enemyHit = null;
  if (eHits.length){
    if (!wHits.length || eHits[0].distance < wHits[0].distance) enemyHit = eHits[0];
  }
  if (enemyHit){
    const enemy = enemyHit.object.userData.enemy;
    const part = enemyHit.object.userData.part;
    return {
      enemy, part,
      impact: enemyHit.point.clone(),
      distance: enemyHit.distance,
      normal: new THREE.Vector3(0, 1, 0),
      hit: true
    };
  }
  const w = wHits[0];
  if (w){
    let normal = new THREE.Vector3(0, 1, 0);
    if (w.face) normal = w.face.normal.clone().transformDirection(w.object.matrixWorld).normalize();
    return {
      enemy: null, part: null,
      impact: w.point.clone(),
      distance: w.distance,
      normal,
      hit: false
    };
  }
  return {
    enemy: null, part: null,
    impact: camera.position.clone().addScaledVector(dir, 350),
    distance: 350,
    normal: new THREE.Vector3(0, 1, 0),
    hit: false
  };
}

// ---------- tracer & muzzle ----------
function createTracer(origin, dir){
  removeTracer();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.022, .012, 1, 5), mat);
  mesh.renderOrder = 20;
  scene.add(mesh);
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: effects.soft, color: 0xfff0c0, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }));
  head.scale.setScalar(.32);
  scene.add(head);
  tracer = { mesh, head, origin: origin.clone(), dir: dir.clone() };
}

function updateTracer(pos, dir){
  if (!tracer) return;
  const len = 3.2;
  tracer.mesh.position.copy(pos).addScaledVector(dir, -len / 2);
  tracer.mesh.scale.set(1, len, 1);
  tracer.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  tracer.head.position.copy(pos);
}

function removeTracer(){
  if (!tracer) return;
  scene.remove(tracer.mesh);
  scene.remove(tracer.head);
  tracer.mesh.geometry.dispose();
  tracer.mesh.material.dispose();
  tracer.head.material.dispose();
  tracer = null;
}

function spawnMuzzle(origin, dir){
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: effects.soft, color: 0xffe0a0, transparent: true, opacity: .95,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  sprite.position.copy(origin).addScaledVector(dir, 1.4).add(new THREE.Vector3(0, -.12, 0));
  sprite.scale.setScalar(2.4);
  scene.add(sprite);
  muzzleFlashes.push({ sprite, life: 0, maxLife: .11 });
  if (muzzleLight){
    muzzleLight.position.copy(origin).addScaledVector(dir, 2);
    muzzleLight.intensity = 26;
  }
}

function updateMuzzle(dt){
  for (let i = muzzleFlashes.length - 1; i >= 0; i--){
    const f = muzzleFlashes[i];
    f.life += dt;
    const k = f.life / f.maxLife;
    if (k >= 1){
      scene.remove(f.sprite);
      f.sprite.material.dispose();
      muzzleFlashes.splice(i, 1);
      continue;
    }
    f.sprite.material.opacity = (1 - k) * .95;
    f.sprite.scale.setScalar(2.4 + k * 1.6);
  }
  if (muzzleLight) muzzleLight.intensity *= Math.exp(-dt * 26);
}

// ---------- bullet cam / kill cam ----------
function updateBulletcam(dt){
  const b = bulletcam;
  b.t += dt;
  const k = Math.min(1, b.t / b.dur);
  const e = k * k * (3 - 2 * k);
  b.bulletPos.lerpVectors(b.shot.origin, b.shot.impact, e);
  const dir = b.shot.dir;
  const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  camera.position.copy(b.bulletPos)
    .addScaledVector(dir, -1.8)
    .addScaledVector(side, .28)
    .add(new THREE.Vector3(0, .22, 0));
  camera.up.set(0, 1, 0);
  camera.lookAt(b.bulletPos.clone().addScaledVector(dir, 6));
  camera.fov += (HIP_FOV - camera.fov) * Math.min(1, dt * 12);
  camera.updateProjectionMatrix();
  updateTracer(b.bulletPos, dir);
  if (k >= 1){
    removeTracer();
    if (b.shot.enemy) startKillcam(b.shot);
    else startMisscam(b.shot);
  }
}

function registerKill(shot){
  const part = shot.part;
  const base = part === 'head' ? 500 : part === 'torso' ? 300 : 150;
  const now = performance.now();
  game.streak = (now - game.lastKill < 18000) ? game.streak + 1 : 1;
  game.lastKill = now;
  const points = Math.round((base + shot.distance * 2) * (1 + (game.streak - 1) * .25));
  game.score += points;
  game.kills++;
  game.hits++;
  if (part === 'head') game.headshots++;
  game.bestDist = Math.max(game.bestDist, shot.distance);
  game.killParts.push(part);
  if (shot.enemy?.marker) shot.enemy.marker.classList.add('dead');
  updatePips();
  return { points, base };
}

function startKillcam(shot){
  const enemy = shot.enemy;
  const dir = shot.dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const look = shot.impact.clone();

  const result = enemy.die(shot.part, shot.impact, shot.dir);
  if (result?.debris) for (const d of result.debris) effects.addDebris(d);

  const gorePos = shot.part === 'head' ? result.neck : shot.part === 'torso' ? result.chest : shot.impact;
  effects.bloodBurst(gorePos, dir, shot.part === 'head' ? 1.35 : 1.1, shot.part);
  if (shot.part !== 'legs') effects.bloodFountain(result.neck, dir, 1.15);
  if (shot.part === 'head'){
    effects.bloodBurst(result.neck, new THREE.Vector3(0, 1, 0), .55, 'head');
  }
  if (shot.part === 'legs'){
    effects.bloodFountain(shot.impact, dir, .7);
  }

  const stats = registerKill(shot);
  game.state = 'killcam';
  game.timeScale = .11;
  sound.impact(shot.part);
  sound.slowmo(true);
  flashScreen('red');
  showHitmarker();
  el.bloodLens.classList.add('show');
  el.xray.classList.add('show');
  el.killtext.classList.remove('show');
  void el.killtext.offsetWidth;
  el.killtext.classList.add('show');

  const word = shot.part === 'head' ? 'HEADSHOT' : shot.part === 'torso' ? 'TORSO KILL' : 'LEG KILL';
  const partLabel = shot.part === 'head' ? 'CRANIAL' : shot.part === 'torso' ? 'THORACIC' : 'LIMB';
  el.killWord.textContent = word;
  el.killDist.textContent = `${Math.round(shot.distance)} M`;
  el.killScore.textContent = `+${stats.points}`;
  el.killPart.textContent = game.streak > 1 ? `${partLabel} ×${game.streak}` : partLabel;
  el.tickerRange.textContent = `RANGE ${Math.round(shot.distance)}M`;
  el.tickerVelocity.textContent = `IMPACT ${Math.round(730 + Math.random() * 70)} M/S`;
  el.tickerEnergy.textContent = `ENERGY ${Math.round(3000 + Math.random() * 900).toLocaleString()} J`;
  el.cineMode.textContent = 'KILL CAM';
  el.cineSpeed.textContent = '0.11×';

  const camPos = look.clone()
    .addScaledVector(dir, -3.2)
    .addScaledVector(side, 1.4)
    .add(new THREE.Vector3(0, .55, 0));
  camera.up.set(0, 1, 0);
  camera.position.copy(camPos);
  camera.lookAt(look);
  camera.fov = 47;
  camera.updateProjectionMatrix();

  killcam = {
    t: 0, dur: 3.2, shot, enemy, dir, side, look,
    camPos, skeleton: 1
  };
  enemy.setSkeletonOpacity(.85);
}

function smoothstep(a, b, x){
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function updateKillcam(dt){
  const k = killcam;
  k.t += dt;
  const t = k.t;
  game.timeScale = t < 1.05 ? .10 : t < 2.1 ? .16 : .26;
  const p = Math.min(1, t / 2.7);
  const e = 1 - Math.pow(1 - p, 3);
  const dist = 3.2 - e * .55;
  const sideOff = 1.4 - e * .2 + Math.sin(t * .7) * .12;
  const look = k.look;
  const pos = look.clone()
    .addScaledVector(k.dir, -dist)
    .addScaledVector(k.side, sideOff)
    .add(new THREE.Vector3(0, .55 - e * .1, 0));
  const shake = Math.max(0, 1 - t / .42) * .05;
  pos.x += (Math.random() - .5) * shake;
  pos.y += (Math.random() - .5) * shake;
  pos.z += (Math.random() - .5) * shake;
  camera.position.copy(pos);
  const roll = Math.sin(t * .85) * .018;
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  camera.lookAt(look.clone().add(new THREE.Vector3(0, .02, 0)));
  camera.fov = THREE.MathUtils.lerp(47, 38, Math.min(1, t / 2.4));
  camera.updateProjectionMatrix();

  const sk = Math.max(0, 1 - smoothstep(.45, 1.15, t)) * (.55 + .45 * Math.sin(t * 31));
  k.enemy.setSkeletonOpacity(sk * .9);

  el.cineSpeed.textContent = `${game.timeScale.toFixed(2)}×`;
  if (t > 1.15) el.xray.classList.remove('show');
  if (t > 1.7) el.bloodLens.classList.remove('show');
  if (t >= k.dur){
    finishKillcam();
  }
}

function finishKillcam(){
  if (!killcam) return;
  killcam.enemy.setSkeletonOpacity(0);
  killcam = null;
  if (game.kills >= TOTAL_TARGETS) game.pendingWin = true;
  returnToScope();
}

function startMisscam(shot){
  game.state = 'misscam';
  game.timeScale = .65;
  const dir = shot.dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const look = shot.impact.clone();
  camera.up.set(0, 1, 0);
  camera.position.copy(look)
    .addScaledVector(dir, -6.5)
    .addScaledVector(side, .9)
    .add(new THREE.Vector3(0, 2.1, 0));
  camera.lookAt(look);
  camera.fov = 55;
  camera.updateProjectionMatrix();
  effects.impactDust(shot.impact, shot.normal);
  sound.whizz();
  el.cineMode.textContent = 'SHOT CAM';
  el.cineSpeed.textContent = '0.65×';
  game.pendingToast = { text: 'MISS // CELL ALERTED', bad: true, ms: 1600 };
  misscam = { t: 0, dur: .95, shot, dir, look };
}

function updateMisscam(dt){
  misscam.t += dt;
  const p = Math.min(1, misscam.t / misscam.dur);
  const e = 1 - Math.pow(1 - p, 3);
  camera.position.copy(misscam.look)
    .addScaledVector(misscam.dir, -6.5 + e * 1.2)
    .add(new THREE.Vector3(0, 2.1 - e * .2, 0));
  camera.lookAt(misscam.look);
  el.cineSpeed.textContent = '0.65×';
  if (misscam.t >= misscam.dur){
    misscam = null;
    returnToScope();
  }
}

function returnToScope(){
  if (game.state === 'returning') return;
  game.state = 'returning';
  sound.slowmo(false);
  el.fade.style.opacity = '1';
  clearTimeout(game.returnTimer);
  game.returnTimer = setTimeout(() => {
    stage.classList.remove('cinematic');
    el.xray.classList.remove('show');
    el.killtext.classList.remove('show');
    el.bloodLens.classList.remove('show');
    camera.up.set(0, 1, 0);
    camera.rotation.order = 'YXZ';
    camera.position.copy(playerPos);
    game.yaw = game.yawT;
    game.pitch = game.pitchT;
    camera.rotation.set(game.pitch, game.yaw, 0);
    camera.fov = SCOPE_FOV;
    camera.updateProjectionMatrix();
    game.scoped = true;
    stage.classList.add('scoped');
    el.fade.style.opacity = '0';
    if (game.pendingWin || game.kills >= TOTAL_TARGETS){
      game.pendingWin = false;
      endGame(true);
      return;
    }
    if (game.time <= 0){
      endGame(false);
      return;
    }
    game.state = 'playing';
    if (game.ammo <= 0) startReload();
    if (game.pendingToast){
      showToast(game.pendingToast.text, game.pendingToast.bad, game.pendingToast.ms);
      game.pendingToast = null;
    }
    updateHUD(true);
  }, 230);
}

// ---------- reload ----------
function startReload(){
  if (game.state !== 'playing' || game.reloading || game.ammo >= MAG_SIZE) return;
  game.reloading = true;
  game.reloadT = 0;
  sound.reload();
  showToast('RELOADING', false, 900);
}

function updateReload(dt){
  if (!game.reloading) return;
  game.reloadT += dt;
  if (game.reloadT >= RELOAD_TIME){
    game.reloading = false;
    game.reloadT = 0;
    game.ammo = MAG_SIZE;
    updateAmmoPips();
    showToast('MAGAZINE READY', false, 900);
  }
}

// ---------- camera ----------
function updatePlayerCamera(dt){
  const t = game.elapsed;
  const steady = game.steadying && game.breath > .03;
  const amp = game.scoped ? (steady ? .00022 : .00165) : .00055;
  const gasping = game.breath <= .03 ? 2.1 : 1;
  const swayYaw = (Math.sin(t * 1.13) * amp + Math.sin(t * .31 + 1.7) * amp * .55) * gasping;
  const swayPitch = (Math.sin(t * .87 + 2.1) * amp * .8 + Math.sin(t * 2.3) * amp * .24) * gasping;
  const swayRoll = Math.sin(t * .43 + .6) * amp * .55;

  const follow = Math.min(1, dt * 26);
  game.yaw += (game.yawT - game.yaw) * follow;
  game.pitch += (game.pitchT - game.pitch) * follow;

  const shake = game.shake;
  const shakePitch = (Math.random() - .5) * shake * .004;
  const shakeYaw = (Math.random() - .5) * shake * .004;

  camera.rotation.order = 'YXZ';
  camera.rotation.set(
    game.pitch + swayPitch + game.recoilPitch + shakePitch,
    game.yaw + swayYaw + game.recoilYaw + shakeYaw,
    swayRoll
  );
  camera.position.set(playerPos.x, playerPos.y + Math.sin(t * 1.4) * .006, playerPos.z);
  camera.fov += (game.fovTarget - camera.fov) * Math.min(1, dt * 10);
  camera.updateProjectionMatrix();

  game.recoilPitch *= Math.exp(-dt * 5.4);
  game.recoilYaw *= Math.exp(-dt * 5.4);
  game.shake *= Math.exp(-dt * 9);

  if (game.steadying && game.scoped && game.breath > 0 && !game.reloading){
    game.breath = Math.max(0, game.breath - dt * .23);
    if (game.breath <= 0){
      game.steadying = false;
      game.breathLock = .9;
    }
  } else {
    game.breath = Math.min(1, game.breath + dt * (game.breathLock > 0 ? .055 : .12));
  }
  game.breathLock = Math.max(0, game.breathLock - dt);
}

function updateMenuCamera(){
  const t = game.elapsed;
  camera.up.set(0, 1, 0);
  camera.position.set(Math.sin(t * .07) * 6, 17 + Math.sin(t * .12) * 1.2, 34);
  camera.lookAt(0, 5 + Math.sin(t * .16) * .4, -95);
  camera.fov = 50;
  camera.updateProjectionMatrix();
}

// ---------- HUD ----------
function showToast(text, bad = false, ms = 1400){
  el.toast.textContent = text;
  el.toast.classList.toggle('bad', bad);
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
}

function showHitmarker(){
  el.hitmarker.classList.remove('show');
  void el.hitmarker.offsetWidth;
  el.hitmarker.classList.add('show');
}

function flashScreen(kind){
  el.flash.classList.remove('fire', 'red');
  void el.flash.offsetWidth;
  el.flash.classList.add(kind);
}

function updatePips(){
  const pips = el.objectivePips.children;
  for (let i = 0; i < pips.length; i++){
    pips[i].className = '';
    if (i < game.killParts.length){
      pips[i].classList.add(game.killParts[i] === 'head' ? 'head' : 'down');
    }
  }
  el.objectiveCount.textContent = `${game.kills} / ${TOTAL_TARGETS}`;
}

function updateAmmoPips(){
  const pips = el.ammo.children;
  for (let i = 0; i < pips.length; i++){
    pips[i].classList.toggle('spent', i >= game.ammo);
  }
}

function centerRay(){
  scene.updateMatrixWorld(true);
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  raycaster.set(camera.position, dir);
  const hitboxes = [];
  for (const e of enemies) if (!e.dead) hitboxes.push(...e.hitboxes);
  const eHits = raycaster.intersectObjects(hitboxes, false);
  const wHits = raycaster.intersectObjects(world.colliders, true);
  if (eHits.length && (!wHits.length || eHits[0].distance < wHits[0].distance)){
    return eHits[0];
  }
  return null;
}

function updateHUD(force = false){
  const time = Math.max(0, Math.ceil(game.time));
  const mm = String(Math.floor(time / 60)).padStart(2, '0');
  const ss = String(time % 60).padStart(2, '0');
  el.timer.textContent = `${mm}:${ss}`;
  el.timer.classList.toggle('warn', game.time < 30);
  el.score.textContent = String(game.score).padStart(6, '0');
  el.objectiveCount.textContent = `${game.kills} / ${TOTAL_TARGETS}`;
  el.ammo.children.length && updateAmmoPips();
  el.reloadFill.style.width = `${game.reloading ? Math.min(1, game.reloadT / RELOAD_TIME) * 100 : 0}%`;
  el.breathFill.style.width = `${game.breath * 100}%`;
  el.breathFill.classList.toggle('low', game.breath < .3);
  el.breathLabel.textContent = game.breathLock > 0 ? 'GASPING' : game.steadying ? 'HOLDING' : game.breath < .3 ? 'LOW' : 'STEADY';
  el.windArrow.textContent = game.wind.sign > 0 ? '→' : '←';
  el.windSpeed.textContent = game.wind.speed.toFixed(1);

  const heading = Math.round((((-game.yaw * 180 / Math.PI) % 360) + 360) % 360);
  el.heading.textContent = `HDG ${String(heading).padStart(3, '0')}°`;

  let range = null;
  let aimed = null;
  if (game.state === 'playing' && game.scoped){
    const hit = centerRay();
    if (hit){
      aimed = hit.object.userData.enemy;
      range = hit.distance;
    }
  }
  game.aimedEnemy = aimed || null;
  el.rangeReadout.textContent = range ? String(Math.round(range)) : '---';
  el.scopeRange.textContent = range ? `RNG ${Math.round(range)}` : 'RNG ---';
  el.scopeWind.textContent = `WIND ${game.wind.sign > 0 ? '→' : '←'} ${game.wind.speed.toFixed(1)}`;
  el.scopeHold.textContent = range
    ? `HOLDOVER ${(game.wind.speed * range / 100 * .3).toFixed(1)} MIL`
    : 'HOLDOVER 0.0 MIL';

  let status = 'WEAPON READY';
  let alert = false;
  if (game.reloading){
    status = `RELOADING // ${Math.round(Math.min(1, game.reloadT / RELOAD_TIME) * 100)}%`;
    alert = true;
  } else if (game.boltT > 0){
    status = 'CYCLING BOLT';
  } else if (game.steadying && game.scoped){
    status = 'BREATH HELD';
  } else if (game.time < 30){
    status = 'EXFIL WINDOW CLOSING';
    alert = true;
  }
  el.statusText.textContent = status;
  el.statusLine.classList.toggle('alert', alert);

  // target markers
  if (game.state === 'playing' && game.scoped){
    const center = new THREE.Vector2(0, 0);
    for (const e of enemies){
      const m = e.marker;
      if (!m) continue;
      if (e.dead){ m.style.display = 'none'; continue; }
      const world = e.getWorldChest();
      const toEnemy = world.clone().sub(camera.position);
      const inFront = toEnemy.dot(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)) > 0;
      if (!inFront){ m.style.display = 'none'; continue; }
      const p = world.project(camera);
      if (p.z > 1 || p.z < -1 || Math.abs(p.x) > 1.06 || Math.abs(p.y) > 1.06){
        m.style.display = 'none';
        continue;
      }
      m.style.display = '';
      m.style.left = `${(p.x * .5 + .5) * 100}%`;
      m.style.top = `${(-p.y * .5 + .5) * 100}%`;
      const d = Math.round(camera.position.distanceTo(world));
      e.markerLabel.textContent = `${d}`;
      const near = Math.hypot(p.x, p.y) < .075;
      m.classList.toggle('hot', near || game.aimedEnemy === e);
    }
  }
}

// ---------- main loop ----------
let last = performance.now();

function update(dt){
  game.elapsed += dt;
  game.timeScale = 1;

  if (game.state === 'menu'){
    updateMenuCamera();
    for (const e of enemies) e.update(dt, game.elapsed);
    world.update(dt);
    effects.update(dt);
    updateMuzzle(dt);
    return;
  }
  if (game.state === 'paused'){
    return;
  }
  if (game.state === 'result'){
    world.update(dt);
    effects.update(dt);
    updateMuzzle(dt);
    return;
  }
  if (game.state === 'returning'){
    world.update(dt * .4);
    effects.update(dt * .4);
    updateMuzzle(dt);
    return;
  }

  if (game.state === 'playing'){
    updateReload(dt);
    if (game.boltT > 0) game.boltT = Math.max(0, game.boltT - dt);
    updatePlayerCamera(dt);
    game.time -= dt;
    if (game.time <= 0){
      game.time = 0;
      updateHUD();
      endGame(false);
      return;
    }
    if (game.time < 30 && game.time > 29.2 && game.lastLowTimeToast === 0){
      game.lastLowTimeToast = 1;
      showToast('EXFIL IN 30 SECONDS', true, 1500);
    }
    game.timeScale = 1;
    for (const e of enemies) e.update(dt, game.elapsed);
    world.update(dt);
    effects.update(dt);
    updateMuzzle(dt);
    updateHUD();
    return;
  }

  if (game.state === 'bulletcam'){
    updateBulletcam(dt);
    game.timeScale = .34;
  } else if (game.state === 'killcam'){
    updateKillcam(dt);
  } else if (game.state === 'misscam'){
    updateMisscam(dt);
  }

  const sdt = dt * game.timeScale;
  for (const e of enemies) e.update(sdt, game.elapsed);
  world.update(sdt);
  effects.update(sdt);
  updateMuzzle(dt);
}

function frame(now){
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function resize(){
  const w = stage.clientWidth || 1280;
  const h = stage.clientHeight || 720;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);
if (window.ResizeObserver){
  new ResizeObserver(resize).observe(stage);
}

// ---------- boot ----------
buildUI();
resetGame();
game.state = 'menu';
stage.classList.remove('playing', 'scoped', 'cinematic', 'finished', 'paused');
updateMenuCamera();
resize();
requestAnimationFrame(frame);

// debug / capture helpers
window.__DEADEYE = {
  game,
  enemies,
  renderer,
  scene,
  camera,
  startKillcam(part = 'head'){
    const e = enemies.find(en => !en.dead);
    if (!e) return false;
    const p = part === 'head' ? e.getWorldHead() : part === 'torso' ? e.getWorldChest() : new THREE.Vector3(e.root.position.x, .55, e.root.position.z);
    const dir = p.clone().sub(camera.position).normalize();
    const shot = {
      origin: camera.position.clone(), dir, impact: p.clone(), enemy: e, part,
      distance: camera.position.distanceTo(p), normal: new THREE.Vector3(0, 1, 0), hit: true
    };
    game.state = 'killcam';
    stage.classList.add('cinematic');
    removeTracer();
    startKillcam(shot);
    return true;
  },
  aimAt(index = 0){
    const e = enemies[index];
    if (!e) return false;
    const p = e.getWorldChest();
    const dir = p.clone().sub(camera.position).normalize();
    game.yaw = Math.atan2(-dir.x, -dir.z);
    game.yawT = game.yaw;
    game.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    game.pitchT = game.pitch;
    return true;
  },
  fire
};

import * as THREE from '../vendor/three.module.js';

function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function canvasTex(w, h, draw, {repeat = false, srgb = true} = {}){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat){ tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  tex.anisotropy = 4;
  return tex;
}

function noiseFill(ctx, w, h, rnd, amount, alpha, light){
  for (let i = 0; i < amount; i++){
    const x = rnd() * w, y = rnd() * h, r = rnd() * 2 + 0.4;
    ctx.fillStyle = `rgba(${light ? '255,238,210' : '20,14,8'},${alpha * (0.3 + rnd() * 0.7)})`;
    ctx.fillRect(x, y, r, r);
  }
}

function makeFacade(base, seed){
  const rnd = mulberry32(seed);
  const W = 256, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const ec = document.createElement('canvas'); ec.width = W; ec.height = H;
  const ectx = ec.getContext('2d');

  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
  ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);

  // broad grime bands
  for (let i = 0; i < 8; i++){
    const y = rnd() * H, hh = 20 + rnd() * 90;
    ctx.fillStyle = `rgba(30,24,16,${0.05 + rnd() * 0.1})`;
    ctx.fillRect(0, y, W, hh);
  }
  noiseFill(ctx, W, H, rnd, 2600, 0.10, false);
  noiseFill(ctx, W, H, rnd, 900, 0.05, true);

  const cols = 5, rows = 11;
  const cw = W / cols, rh = H / rows;
  for (let r = 0; r < rows; r++){
    for (let c = 0; c < cols; c++){
      const x = c * cw + 10, y = r * rh + 10;
      const ww = cw - 20, hh = rh - 22;
      const lit = rnd() < 0.24;
      const broken = rnd() < 0.08;
      ctx.fillStyle = broken ? '#0a0b0a' : lit ? '#f4c37b' : '#1a2027';
      ctx.fillRect(x, y, ww, hh);
      if (lit && !broken){
        const g = ctx.createRadialGradient(x + ww / 2, y + hh / 2, 2, x + ww / 2, y + hh / 2, ww * 0.8);
        g.addColorStop(0, 'rgba(255,214,140,.7)');
        g.addColorStop(1, 'rgba(255,180,90,0)');
        ctx.fillStyle = g; ctx.fillRect(x - 4, y - 4, ww + 8, hh + 8);
        ectx.fillStyle = 'rgba(255,192,110,.95)';
        ectx.fillRect(x, y, ww, hh);
      }
      // frame
      ctx.strokeStyle = 'rgba(34,30,23,.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 1, y - 1, ww + 2, hh + 2);
      ctx.fillStyle = 'rgba(210,196,168,.20)';
      ctx.fillRect(x - 4, y + hh + 2, ww + 8, 2);
      // shutters / balcony
      if (rnd() < 0.18){
        ctx.fillStyle = 'rgba(22,26,24,.65)';
        ctx.fillRect(x - 3, y + hh * 0.1, 4, hh * 0.8);
        ctx.fillRect(x + ww - 1, y + hh * 0.1, 4, hh * 0.8);
      }
      // window cracks
      if (broken){
        ctx.strokeStyle = 'rgba(180,180,170,.3)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + ww * 0.2, y + hh * 0.1);
        ctx.lineTo(x + ww * 0.55, y + hh * 0.6);
        ctx.lineTo(x + ww * 0.4, y + hh * 0.95);
        ctx.stroke();
      }
    }
  }

  // balconies
  for (let i = 0; i < 5; i++){
    const y = 40 + rnd() * (H - 80);
    ctx.fillStyle = 'rgba(42,37,29,.55)';
    ctx.fillRect(0, y, W, 5);
    ctx.fillStyle = 'rgba(20,18,14,.35)';
    ctx.fillRect(0, y + 5, W, 3);
  }

  // bullet impacts & cracks
  for (let i = 0; i < 26; i++){
    const x = rnd() * W, y = rnd() * H, r = 1 + rnd() * 4;
    ctx.fillStyle = 'rgba(8,7,5,.65)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(120,100,76,.28)';
    ctx.beginPath(); ctx.arc(x - 1, y - 1, r * 1.8, 0, Math.PI * 2); ctx.fill();
  }
  // big cracks
  ctx.strokeStyle = 'rgba(18,15,11,.4)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++){
    let x = rnd() * W, y = rnd() * H;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++){ x += (rnd() - .5) * 22; y += rnd() * 26; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // scorched base
  const grd = ctx.createLinearGradient(0, H * 0.75, 0, H);
  grd.addColorStop(0, 'rgba(20,16,12,0)');
  grd.addColorStop(1, 'rgba(20,16,12,.55)');
  ctx.fillStyle = grd; ctx.fillRect(0, H * 0.75, W, H * 0.25);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const emissive = new THREE.CanvasTexture(ec);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = emissive.wrapT = THREE.RepeatWrapping;
  emissive.anisotropy = 4;
  return { map, emissive };
}

function makeGroundTexture(){
  const rnd = mulberry32(99);
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#a88054'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 14000; i++){
      const x = rnd() * w, y = rnd() * h, r = rnd() * 1.8 + .3;
      const v = rnd();
      ctx.fillStyle = v > .5 ? `rgba(210,180,136,${.06 + rnd() * .16})` : `rgba(64,44,28,${.05 + rnd() * .18})`;
      ctx.fillRect(x, y, r, r);
    }
    // pebbles / debris
    for (let i = 0; i < 420; i++){
      const x = rnd() * w, y = rnd() * h, r = rnd() * 2.6 + .6;
      ctx.fillStyle = `rgba(${70 + rnd() * 50 | 0},${58 + rnd() * 40 | 0},${44 + rnd() * 30 | 0},${.3 + rnd() * .4})`;
      ctx.beginPath(); ctx.ellipse(x, y, r, r * .7, rnd() * 3, 0, Math.PI * 2); ctx.fill();
    }
    // dry cracks
    ctx.strokeStyle = 'rgba(60,42,26,.24)'; ctx.lineWidth = 1;
    for (let i = 0; i < 26; i++){
      let x = rnd() * w, y = rnd() * h;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 7; k++){ x += (rnd() - .5) * 30; y += (rnd() - .5) * 30; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }, {repeat: true});
}

function makeAsphaltTexture(){
  const rnd = mulberry32(17);
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#3a3832'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++){
      const v = rnd();
      ctx.fillStyle = v > .6 ? `rgba(160,150,132,${rnd() * .16})` : `rgba(10,10,9,${rnd() * .28})`;
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    // patches and cracks
    for (let i = 0; i < 14; i++){
      ctx.fillStyle = `rgba(20,19,17,${.15 + rnd() * .2})`;
      ctx.beginPath();
      ctx.ellipse(rnd() * w, rnd() * h, 8 + rnd() * 30, 5 + rnd() * 18, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(12,12,10,.4)'; ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++){
      let x = rnd() * w, y = rnd() * h;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++){ x += (rnd() - .5) * 24; y += (rnd() - .5) * 24; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }, {repeat: true});
}

function makeSoftCircle(){
  return canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(.35, 'rgba(255,255,255,.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function makeSmokeTexture(){
  const rnd = mulberry32(3);
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 26; i++){
      const x = w / 2 + (rnd() - .5) * w * .55;
      const y = h / 2 + (rnd() - .5) * h * .55;
      const r = w * (.12 + rnd() * .25);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(190,180,164,${.11 + rnd() * .1})`);
      g.addColorStop(1, 'rgba(190,180,164,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  });
}

function makeSunTexture(){
  return canvasTex(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,252,230,1)');
    g.addColorStop(.12, 'rgba(255,230,170,.95)');
    g.addColorStop(.35, 'rgba(255,168,84,.35)');
    g.addColorStop(1, 'rgba(255,130,50,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function makeBloodTexture(){
  const rnd = mulberry32(11);
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w * .33);
    g.addColorStop(0, 'rgba(104,6,4,.9)');
    g.addColorStop(.55, 'rgba(92,5,3,.75)');
    g.addColorStop(1, 'rgba(70,3,2,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w / 2, h / 2, w * .34, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 34; i++){
      const a = rnd() * Math.PI * 2, d = w * (.28 + rnd() * .2);
      const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
      const r = 2 + rnd() * 9;
      ctx.fillStyle = `rgba(${70 + rnd() * 40 | 0},${3 + rnd() * 8 | 0},2,${.4 + rnd() * .5})`;
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (.5 + rnd()), rnd() * 3, 0, Math.PI * 2); ctx.fill();
    }
  });
}

function makeFlagTexture(){
  return canvasTex(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#a3261e'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e6d9bd'; ctx.fillRect(0, h * .22, w, h * .12);
    ctx.fillStyle = '#171a16'; ctx.fillRect(0, h * .34, w, h * .18);
    ctx.fillStyle = '#e6d9bd'; ctx.fillRect(0, h * .52, w, h * .1);
    ctx.fillStyle = '#171a16';
    ctx.beginPath();
    ctx.moveTo(w * .2, h * .2); ctx.lineTo(w * .27, h * .38); ctx.lineTo(w * .16, h * .38); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.arc(w * .5, h * .58, h * .11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a3261e';
    ctx.beginPath(); ctx.arc(w * .5, h * .58, h * .055, 0, Math.PI * 2); ctx.fill();
    // grime
    ctx.fillStyle = 'rgba(20,14,10,.25)';
    for (let i = 0; i < 20; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 20, 3);
  });
}

function makeBillboardTexture(){
  return canvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8d7d61'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(30,26,20,.7)';
    ctx.fillRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(210,196,168,.4)'; ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, w - 44, h - 44);
    ctx.fillStyle = '#d8c9a8';
    ctx.font = '700 46px monospace';
    ctx.fillText('AL-SAHRA', 40, 96);
    ctx.font = '700 30px monospace';
    ctx.fillStyle = '#c9663f';
    ctx.fillText('RESTRICTED ZONE', 40, 144);
    ctx.font = '500 19px monospace';
    ctx.fillStyle = 'rgba(216,201,168,.55)';
    ctx.fillText('AUTHORIZED PERSONNEL ONLY', 40, 190);
    ctx.fillStyle = 'rgba(20,16,12,.3)';
    for (let i = 0; i < 30; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 40, 2);
  });
}

export function createWorld(scene){
  const colliders = [];
  const updateList = [];
  const rnd = mulberry32(1337);

  // ---------- static geometry batching ----------
  // The city is built from many small meshes. Merging them by material keeps
  // the draw-call count low enough to stay smooth on integrated GPUs.
  const staticBuckets = new Map();
  const bagInstances = [];
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _v = new THREE.Vector3();
  const _sc = new THREE.Vector3();

  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10);
  const unitCone = new THREE.ConeGeometry(1, 1, 10);
  const unitDodeca = new THREE.DodecahedronGeometry(1, 0);

  function trs(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1){
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    return new THREE.Matrix4().compose(_v.set(x, y, z), _q, _sc.set(sx, sy, sz));
  }

  function addStatic(geo, mat, matrix){
    let arr = staticBuckets.get(mat);
    if (!arr){ arr = []; staticBuckets.set(mat, arr); }
    const g = geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    arr.push(g);
  }

  function mergeGeoms(geoms){
    const list = [];
    let total = 0;
    for (const g of geoms){
      const ng = g.index ? g.toNonIndexed() : g;
      list.push({ g: ng, temp: ng !== g });
      total += ng.attributes.position.count;
    }
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    let off = 0;
    for (const { g, temp } of list){
      pos.set(g.attributes.position.array, off * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, off * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, off * 2);
      off += g.attributes.position.count;
      if (temp) g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.computeBoundingSphere();
    return out;
  }

  function flushStatic(){
    for (const [mat, geoms] of staticBuckets){
      const mesh = new THREE.Mesh(mergeGeoms(geoms), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      for (const g of geoms) g.dispose();
    }
    staticBuckets.clear();
  }

  // ---------- sky ----------
  const sunDir = new THREE.Vector3(-0.52, 0.30, -0.80).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x18263f) },
      midColor: { value: new THREE.Color(0x5f718c) },
      bottomColor: { value: new THREE.Color(0xd98f56) },
      hazeColor: { value: new THREE.Color(0xe7ae74) },
      sunColor: { value: new THREE.Color(0xffd6a0) },
      sunDirection: { value: sunDir.clone() }
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 topColor, midColor, bottomColor, hazeColor, sunColor;
      uniform vec3 sunDirection;
      void main(){
        float h = clamp(vDir.y, -0.1, 1.0);
        vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.32, h));
        col = mix(col, topColor, smoothstep(0.24, 0.85, h));
        float horizon = exp(-max(h,0.0) * 10.0);
        col = mix(col, hazeColor, horizon * 0.42);
        float sun = max(dot(normalize(vDir), normalize(sunDirection)), 0.0);
        col += sunColor * pow(sun, 900.0) * 5.0;
        col += sunColor * pow(sun, 14.0) * 0.22;
        col += sunColor * pow(sun, 3.0) * 0.035;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(720, 40, 20), skyMat);
  sky.renderOrder = -20;
  sky.frustumCulled = false;
  scene.add(sky);

  // sun sprites
  const sunTex = makeSunTexture();
  const sunPos = sunDir.clone().multiplyScalar(560);
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, color: 0xffe0b0, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending }));
  sunSprite.position.copy(sunPos);
  sunSprite.scale.setScalar(62);
  scene.add(sunSprite);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, color: 0xff9c58, transparent: true, opacity: .18, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.copy(sunPos);
  glow.scale.setScalar(155);
  scene.add(glow);

  // clouds
  const cloudTex = canvasTex(512, 256, (ctx, w, h) => {
    const rr = mulberry32(71);
    for (let i = 0; i < 30; i++){
      const x = rr() * w, y = h * (.25 + rr() * .5), rx = 30 + rr() * 120, ry = 5 + rr() * 18;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
      g.addColorStop(0, `rgba(240,190,150,${.06 + rr() * .08})`);
      g.addColorStop(1, 'rgba(240,190,150,0)');
      ctx.fillStyle = g;
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  });
  const cloudMat = new THREE.SpriteMaterial({ map: cloudTex, color: 0xffc08a, transparent: true, opacity: .7, depthWrite: false });
  for (let i = 0; i < 5; i++){
    const s = new THREE.Sprite(cloudMat.clone());
    s.material.opacity = .35 + rnd() * .3;
    s.position.set(-220 + rnd() * 440, 90 + rnd() * 80, -300 - rnd() * 180);
    s.scale.set(220 + rnd() * 180, 46 + rnd() * 30, 1);
    scene.add(s);
  }

  // ---------- lighting ----------
  const hemi = new THREE.HemisphereLight(0xa8c6e2, 0x8a5c3a, 1.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffc38a, 2.5);
  sun.position.copy(sunDir.clone().multiplyScalar(240)).add(new THREE.Vector3(0, 0, -90));
  sun.target.position.set(0, 0, -90);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 520;
  sun.shadow.camera.left = -120;
  sun.shadow.camera.right = 120;
  sun.shadow.camera.top = 120;
  sun.shadow.camera.bottom = -120;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const fill = new THREE.DirectionalLight(0xaec7e6, 1.55);
  fill.position.set(90, 70, 150);
  fill.target.position.set(0, 0, -80);
  scene.add(fill, fill.target);

  const rim = new THREE.DirectionalLight(0xff9a5a, .55);
  rim.position.set(-80, 30, 60);
  rim.target.position.set(0, 0, -80);
  scene.add(rim, rim.target);

  scene.fog = new THREE.Fog(0xc99a70, 95, 560);

  // ---------- ground ----------
  const groundTex = makeGroundTexture();
  groundTex.repeat.set(34, 34);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(680, 680),
    new THREE.MeshStandardMaterial({ map: groundTex, color: 0xffffff, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -130;
  ground.receiveShadow = true;
  scene.add(ground);
  colliders.push(ground);

  const asphalt = makeAsphaltTexture();
  asphalt.repeat.set(7, 40);
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 340),
    new THREE.MeshStandardMaterial({ map: asphalt, color: 0xffffff, roughness: .98 })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, .012, -100);
  road.receiveShadow = true;
  scene.add(road);

  const crossTex = asphalt.clone();
  crossTex.needsUpdate = true;
  crossTex.repeat.set(20, 5);
  const crossRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(150, 16),
    new THREE.MeshStandardMaterial({ map: crossTex, color: 0xffffff, roughness: .98 })
  );
  crossRoad.rotation.x = -Math.PI / 2;
  crossRoad.position.set(0, .014, -104);
  crossRoad.receiveShadow = true;
  scene.add(crossRoad);

  // curbs
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x8e806a, roughness: 1 });
  for (const x of [-13.5, 13.5]){
    const curb = new THREE.Mesh(new THREE.BoxGeometry(.55, .28, 340), curbMat);
    curb.position.set(x, .14, -100);
    curb.receiveShadow = true; curb.castShadow = true;
    scene.add(curb);
  }

  // faded lane dashes
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xc9b98f, transparent: true, opacity: .18, depthWrite: false });
  for (let i = 0; i < 22; i++){
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(.3, 3.2), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(i % 2 ? -6.4 : 6.4, .026, 25 - i * 15);
    scene.add(dash);
  }

  // craters
  const craterMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1, transparent: true, opacity: .62, depthWrite: false });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9b7d59, roughness: 1, transparent: true, opacity: .38, depthWrite: false });
  for (let i = 0; i < 9; i++){
    const x = (rnd() - .5) * 120, z = -30 - rnd() * 160, r = 1.4 + rnd() * 3.6;
    const c = new THREE.Mesh(new THREE.CircleGeometry(r, 22), craterMat);
    c.rotation.x = -Math.PI / 2; c.position.set(x, .022, z); scene.add(c);
    const rim = new THREE.Mesh(new THREE.RingGeometry(r * .86, r * 1.12, 22), rimMat);
    rim.rotation.x = -Math.PI / 2; rim.position.set(x, .024, z); scene.add(rim);
  }

  // rubble field (instanced)
  const rubbleGeo = new THREE.DodecahedronGeometry(.22, 0);
  const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x8c775d, roughness: 1 });
  const rubble = new THREE.InstancedMesh(rubbleGeo, rubbleMat, 360);
  const dummy = new THREE.Object3D();
  const cRubble = new THREE.Color();
  for (let i = 0; i < 360; i++){
    dummy.position.set((rnd() - .5) * 150, .1 + rnd() * .25, -20 - rnd() * 190);
    dummy.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    const s = .35 + rnd() * 1.5;
    dummy.scale.set(s, s * (.5 + rnd()), s);
    dummy.updateMatrix();
    rubble.setMatrixAt(i, dummy.matrix);
    cRubble.setHSL(.09 + rnd() * .04, .18 + rnd() * .15, .28 + rnd() * .18);
    rubble.setColorAt(i, cRubble);
  }
  rubble.instanceMatrix.needsUpdate = true;
  if (rubble.instanceColor) rubble.instanceColor.needsUpdate = true;
  rubble.receiveShadow = true;
  scene.add(rubble);

  // ---------- buildings ----------
  const bases = ['#8d7b62', '#7e705b', '#9a8467', '#71644f', '#a08a6c', '#6d6250'];
  const facadeMats = bases.map((base, i) => {
    const f = makeFacade(base, 1301 + i * 977);
    f.map.repeat.set(2, 2);
    f.emissive.repeat.set(2, 2);
    return new THREE.MeshStandardMaterial({
      map: f.map, emissiveMap: f.emissive, emissive: 0xffb45e, emissiveIntensity: .55,
      roughness: .94, metalness: 0, side: THREE.DoubleSide, color: 0xffffff
    });
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x5c5347, roughness: 1 });
  const roofMatDark = new THREE.MeshStandardMaterial({ color: 0x453e34, roughness: 1 });
  const bldParapetMat = new THREE.MeshStandardMaterial({ color: 0x6b6050, roughness: 1 });
  const bldParapetRuinMat = new THREE.MeshStandardMaterial({ color: 0x50463a, roughness: 1 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x6b6153, roughness: .85, metalness: .2 });
  const dishMat = new THREE.MeshStandardMaterial({ color: 0xa49a84, roughness: .7, metalness: .25, side: THREE.DoubleSide });
  const dishGeo = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.4);
  const antennaGeo = new THREE.CylinderGeometry(.06, .09, 7, 5);
  const antennaMat = new THREE.MeshStandardMaterial({ color: 0x3b3830, metalness: .5, roughness: .6 });
  const ruinMat = new THREE.MeshStandardMaterial({ color: 0x6c5b48, roughness: 1 });

  function addBuilding(x, z, w, d, h, seed, ruin = false){
    const fmat = facadeMats[seed % facadeMats.length];

    // four facades
    addStatic(unitPlane, fmat, trs(x, h / 2, z + d / 2, 0, 0, 0, w, h, 1));
    addStatic(unitPlane, fmat, trs(x, h / 2, z - d / 2, 0, Math.PI, 0, w, h, 1));
    addStatic(unitPlane, fmat, trs(x - w / 2, h / 2, z, 0, -Math.PI / 2, 0, d, h, 1));
    addStatic(unitPlane, fmat, trs(x + w / 2, h / 2, z, 0, Math.PI / 2, 0, d, h, 1));

    addStatic(unitBox, ruin ? roofMatDark : roofMat, trs(x, h + .1, z, 0, 0, 0, w + .3, .7, d + .3));

    // parapet
    const pm = ruin ? bldParapetRuinMat : bldParapetMat;
    const pw = .45;
    for (const [px, pz, sx, sz] of [[0, d / 2, w, pw], [0, -d / 2, w, pw], [-w / 2, 0, pw, d], [w / 2, 0, pw, d]]){
      addStatic(unitBox, pm, trs(x + px, h + .9, z + pz, 0, 0, 0, sx, .9, sz));
    }

    // rooftop clutter
    const clutter = 1 + (seed % 3);
    for (let i = 0; i < clutter; i++){
      const bx = (rnd() - .5) * (w - 3), bz = (rnd() - .5) * (d - 3);
      const bw = 1 + rnd() * 2.4, bh = .8 + rnd() * 1.6, bd = 1 + rnd() * 2.2;
      addStatic(unitBox, roofMat, trs(x + bx, h + bh / 2 + .4, z + bz, 0, 0, 0, bw, bh, bd));
    }
    if (seed % 4 === 0){
      const tx = (rnd() - .5) * (w - 4), tz = (rnd() - .5) * (d - 4);
      addStatic(unitCyl, tankMat, trs(x + tx, h + 3.5, z + tz, 0, 0, 0, 1.25, 2.4, 1.25));
      addStatic(unitCone, roofMat, trs(x + tx, h + 5.1, z + tz, 0, 0, 0, 1.32, .8, 1.32));
      for (let i = 0; i < 4; i++){
        addStatic(unitBox, roofMat, trs(x + tx + Math.cos(i / 4 * Math.PI * 2) * .95, h + 2.6, z + tz + Math.sin(i / 4 * Math.PI * 2) * .95, 0, 0, 0, .12, 2.2, .12));
      }
    }
    if (seed % 3 === 1){
      const dx = (rnd() - .5) * (w - 5), dz = (rnd() - .5) * (d - 5);
      addStatic(dishGeo, dishMat, trs(x + dx, h + 1.9, z + dz, Math.PI * .55, .4, 0, 1.25, 1.25, 1.25));
      addStatic(unitCyl, roofMat, trs(x + dx, h + .8, z + dz, 0, 0, 0, .045, 2.6, .045));
    }
    if (seed % 5 === 0){
      addStatic(antennaGeo, antennaMat, trs(x + (rnd() - .5) * (w - 3), h + 3.9, z + (rnd() - .5) * (d - 3)));
    }

    // rubble / scorch at base
    if (ruin){
      for (let i = 0; i < 9; i++){
        const s = .5 + rnd() * 1.2;
        addStatic(unitDodeca, ruinMat, trs(x + (rnd() - .5) * (w + 3), .3, z + (rnd() - .5) * (d + 3), rnd() * 3, rnd() * 3, rnd() * 3, s, s, s));
      }
    }

    const col = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
    col.position.set(x, h / 2, z);
    scene.add(col);
    colliders.push(col);
  }

  // inner rows
  const innerZ = [-34, -60, -87, -116, -147, -180, -215];
  for (let i = 0; i < innerZ.length; i++){
    addBuilding(-42 - rnd() * 3, innerZ[i], 18 + rnd() * 8, 16 + rnd() * 7, 9 + rnd() * 13, 11 + i, i === 2 || i === 5);
    addBuilding(42 + rnd() * 3, innerZ[i] - 6, 18 + rnd() * 8, 16 + rnd() * 7, 10 + rnd() * 15, 23 + i, i === 1 || i === 4);
  }
  // outer rows
  const outerZ = [-24, -58, -94, -132, -174, -218, -260];
  for (let i = 0; i < outerZ.length; i++){
    addBuilding(-74 - rnd() * 8, outerZ[i], 20 + rnd() * 10, 18 + rnd() * 8, 15 + rnd() * 17, 41 + i, i === 3);
    addBuilding(76 + rnd() * 8, outerZ[i] - 10, 20 + rnd() * 10, 18 + rnd() * 8, 16 + rnd() * 19, 57 + i, i === 5);
  }
  // far background towers
  for (let i = 0; i < 10; i++){
    addBuilding((rnd() - .5) * 220, -300 - rnd() * 70, 18 + rnd() * 18, 18 + rnd() * 18, 22 + rnd() * 30, 90 + i, i % 3 === 0);
  }

  // ---------- minaret ----------
  const minaretMat = new THREE.MeshStandardMaterial({ color: 0x9b8a6e, roughness: 1 });
  const minaret = new THREE.Group();
  minaret.position.set(58, 0, -164);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.2, 32, 10), minaretMat);
  shaft.position.y = 16; shaft.castShadow = true; minaret.add(shaft);
  for (const yy of [13, 22, 30]){
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, .7, 10), minaretMat);
    ring.position.y = yy; ring.castShadow = true; minaret.add(ring);
  }
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.5, 4, 10), minaretMat);
  cap.position.y = 34; cap.castShadow = true; minaret.add(cap);
  const finial = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 2.6, 5), new THREE.MeshStandardMaterial({ color: 0x3a3730, metalness: .6, roughness: .5 }));
  finial.position.y = 37; minaret.add(finial);
  scene.add(minaret);

  // ---------- watchtower ----------
  const tower = new THREE.Group();
  tower.position.set(28, 0, -158);
  const steel = new THREE.MeshStandardMaterial({ color: 0x4d493f, roughness: .8, metalness: .35 });
  for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]){
    const leg = new THREE.Mesh(new THREE.BoxGeometry(.18, 8.4, .18), steel);
    leg.position.set(dx, 4.2, dz); leg.castShadow = true; tower.add(leg);
  }
  const platform = new THREE.Mesh(new THREE.BoxGeometry(4.2, .35, 4.2), new THREE.MeshStandardMaterial({ color: 0x6b5b46, roughness: 1 }));
  platform.position.y = 8.4; platform.castShadow = true; tower.add(platform);
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]){
    const post = new THREE.Mesh(new THREE.BoxGeometry(.14, 1.2, .14), steel);
    post.position.set(dx, 9.1, dz); tower.add(post);
  }
  const towerRoof = new THREE.Mesh(new THREE.BoxGeometry(5.2, .25, 5.2), new THREE.MeshStandardMaterial({ color: 0x5c4e3b, roughness: 1 }));
  towerRoof.position.y = 9.8; towerRoof.castShadow = true; tower.add(towerRoof);
  scene.add(tower);

  // ---------- billboard ----------
  const billboard = new THREE.Group();
  billboard.position.set(-27, 0, -62);
  billboard.rotation.y = .2;
  const bbPoleMat = new THREE.MeshStandardMaterial({ color: 0x4a4237, roughness: .9 });
  for (const dx of [-4.4, 4.4]){
    const pole = new THREE.Mesh(new THREE.BoxGeometry(.3, 9, .3), bbPoleMat);
    pole.position.set(dx, 4.5, 0); pole.castShadow = true; billboard.add(pole);
  }
  const board = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshStandardMaterial({ map: makeBillboardTexture(), roughness: .95, side: THREE.DoubleSide }));
  board.position.set(0, 7.2, .1); board.castShadow = true; billboard.add(board);
  scene.add(billboard);

  // ---------- flag ----------
  const flagMat = new THREE.MeshStandardMaterial({ map: makeFlagTexture(), side: THREE.DoubleSide, roughness: .9 });
  const flagGeo = new THREE.PlaneGeometry(4.4, 2.7, 14, 8);
  const flagBase = flagGeo.attributes.position.array.slice();
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(27.5, 8.2, -102);
  flag.castShadow = true;
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(.09, .12, 10, 6), new THREE.MeshStandardMaterial({ color: 0x4a4237, metalness: .4, roughness: .7 }));
  flagPole.position.set(25.3, 5, -102); flagPole.castShadow = true;
  scene.add(flagPole, flag);
  updateList.push((dt, t) => {
    const pos = flagGeo.attributes.position;
    for (let i = 0; i < pos.count; i++){
      const x = flagBase[i * 3], y = flagBase[i * 3 + 1];
      const k = (x + 2.2) / 4.4;
      pos.setZ(i, Math.sin(t * 3.2 + x * 1.7) * .38 * k + Math.sin(t * 1.3 + y * .8) * .08 * k);
    }
    pos.needsUpdate = true;
    flagGeo.computeVertexNormals();
  });

  // ---------- power lines ----------
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2b2924, transparent: true, opacity: .65 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4f4739, roughness: 1 });
  const wirePts = [];
  for (let i = 0; i < 5; i++){
    const z = -20 - i * 38, x = 25;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.13, .18, 8.2, 6), poleMat);
    pole.position.set(x, 4.1, z); pole.castShadow = true; scene.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, .12, .12), poleMat);
    arm.position.set(x, 7.4, z); scene.add(arm);
    wirePts.push(new THREE.Vector3(x, 7.4, z));
  }
  for (let i = 0; i < wirePts.length - 1; i++){
    const a = wirePts[i], b = wirePts[i + 1];
    const pts = [];
    for (let k = 0; k <= 12; k++){
      const t = k / 12;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * 1.15;
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    scene.add(new THREE.Line(geo, wireMat));
  }

  // ---------- cover objects ----------
  function addColliderBox(x, y, z, w, h, d, ry = 0){
    const c = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
    c.position.set(x, y, z); c.rotation.y = ry;
    scene.add(c); colliders.push(c);
    return c;
  }

  // sandbag walls (instanced)
  const bagColors = [0x8f7a54, 0x9b865d, 0x7e6b4a];
  const bagGeo = new THREE.CapsuleGeometry(.17, .52, 4, 7);
  function sandbagWall(x, z, len, ry = 0){
    const base = trs(x, 0, z, 0, ry, 0);
    const rows = 3, cols = Math.round(len / .62);
    for (let r = 0; r < rows; r++){
      for (let c = 0; c < cols; c++){
        const local = trs(
          (c - (cols - 1) / 2) * .6, .17 + r * .28, (r % 2) * .05,
          0, (rnd() - .5) * .15, Math.PI / 2,
          1, 1, .9
        );
        bagInstances.push(base.clone().multiply(local));
      }
    }
    addColliderBox(x, .5, z, len, 1, .8, ry);
  }
  sandbagWall(12.5, -72, 4.2, .08);
  sandbagWall(-13, -94, 3.6, -.12);
  sandbagWall(18, -124, 4.6, .05);
  sandbagWall(-20, -142, 4.2, .2);
  sandbagWall(6, -52, 2.8, 0);

  // crates
  const crateTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#7a5f3b'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(30,20,12,.55)'; ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(14, 14); ctx.lineTo(w - 14, h - 14); ctx.moveTo(w - 14, 14); ctx.lineTo(14, h - 14); ctx.stroke();
    ctx.fillStyle = 'rgba(240,210,160,.08)';
    for (let i = 0; i < 18; i++) ctx.fillRect(0, i * 15, w, 2);
  });
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: .95 });
  function crate(x, z, s = 1, ry = 0){
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.2 * s, 1.1 * s, 1.2 * s), crateMat);
    m.position.set(x, .55 * s, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    addColliderBox(x, .55 * s, z, 1.2 * s, 1.1 * s, 1.2 * s, ry);
  }
  crate(8.5, -82, 1.1, .2); crate(9.4, -81.2, .85, .8); crate(-7, -116, 1, -.3);
  crate(-7.8, -115.2, .8, .5); crate(22, -90, 1.2, .1); crate(-22, -74, .9, .4);

  // barrels
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x5a5f49, roughness: .8, metalness: .25 });
  const barrelMat2 = new THREE.MeshStandardMaterial({ color: 0x7c4a2c, roughness: .9, metalness: .15 });
  for (const [x, z, tip] of [[6, -88, 0], [6.9, -87.4, 0], [-10, -105, .35], [19, -112, 0], [19.7, -112.6, 0], [-18, -126, 0]]){
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, 1.05, 10), rnd() > .5 ? barrelMat : barrelMat2);
    b.position.set(x, .53, z); b.rotation.z = tip; b.castShadow = true; b.receiveShadow = true;
    scene.add(b);
    addColliderBox(x, .5, z, .75, 1.05, .75);
  }

  // burnt car
  function burntCar(x, z, ry){
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    const paint = new THREE.MeshStandardMaterial({ color: 0x4b4138, roughness: .95, metalness: .15 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x171a18, roughness: .3, metalness: .4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, .72, 4.4), paint);
    body.position.y = .72; body.castShadow = true; g.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, .7, 2.1), paint);
    cab.position.set(0, 1.3, -.2); cab.castShadow = true; g.add(cab);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(1.72, .42, .08), glass);
    wind.position.set(0, 1.36, .88); wind.rotation.x = -.18; g.add(wind);
    for (const [wx, wz] of [[-1, 1.35], [1, 1.35], [-1, -1.4], [1, -1.4]]){
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .25, 10), new THREE.MeshStandardMaterial({ color: 0x171614, roughness: 1 }));
      wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, .36, wz); g.add(wheel);
    }
    scene.add(g);
    addColliderBox(x, .8, z, 2.2, 1.6, 4.5, ry);
  }
  burntCar(9.5, -108, .35);
  burntCar(-17, -64, -.2);

  // concrete barriers
  const concMat = new THREE.MeshStandardMaterial({ color: 0x8e806c, roughness: 1 });
  for (const [x, z, ry] of [[-5, -120, .1], [16, -70, -.15], [-16, -112, .2], [23, -136, 0]]){
    const b = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, .8), concMat);
    b.position.set(x, .55, z); b.rotation.y = ry; b.castShadow = true; b.receiveShadow = true; scene.add(b);
    addColliderBox(x, .55, z, 3.2, 1.1, .8, ry);
  }

  // market stall
  const stall = new THREE.Group();
  stall.position.set(-9, 0, -78); stall.rotation.y = .1;
  const stallWood = new THREE.MeshStandardMaterial({ color: 0x6d5638, roughness: 1 });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.2, .08, 2.6), new THREE.MeshStandardMaterial({ color: 0x7c3c2c, roughness: 1, side: THREE.DoubleSide }));
  canopy.position.y = 2.5; canopy.rotation.z = .06; canopy.castShadow = true; stall.add(canopy);
  for (const [dx, dz] of [[-1.9, -1.1], [1.9, -1.1], [-1.9, 1.1], [1.9, 1.1]]){
    const p = new THREE.Mesh(new THREE.BoxGeometry(.1, 2.5, .1), stallWood);
    p.position.set(dx, 1.25, dz); stall.add(p);
  }
  const table = new THREE.Mesh(new THREE.BoxGeometry(3.6, .12, 1.4), stallWood);
  table.position.y = 1.05; stall.add(table);
  scene.add(stall);
  addColliderBox(-9, .7, -78, 4, 1.2, 2.4, .1);

  // ---------- wrecked bus ----------
  const busMat = new THREE.MeshStandardMaterial({ color: 0x6d4b32, roughness: .95, metalness: .15 });
  const busGlass = new THREE.MeshStandardMaterial({ color: 0x1b211f, roughness: .35, metalness: .3 });
  const bus = new THREE.Group();
  bus.position.set(10, 0, -119); bus.rotation.y = -.13;
  const busBody = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.5, 9.2), busMat);
  busBody.position.y = 1.65; busBody.castShadow = true; busBody.receiveShadow = true; bus.add(busBody);
  const busTop = new THREE.Mesh(new THREE.BoxGeometry(2.55, .35, 8.9), new THREE.MeshStandardMaterial({ color: 0x4b3a2c, roughness: .95 }));
  busTop.position.y = 3.0; busTop.castShadow = true; bus.add(busTop);
  for (const sx of [-1, 1]){
    const windows = new THREE.Mesh(new THREE.BoxGeometry(.06, .75, 7.4), busGlass);
    windows.position.set(sx * 1.37, 2.05, -.2); bus.add(windows);
  }
  const front = new THREE.Mesh(new THREE.BoxGeometry(2.4, .9, .08), busGlass);
  front.position.set(0, 1.95, 4.58); bus.add(front);
  for (const [wx, wz] of [[-1.15, 3.1], [1.15, 3.1], [-1.15, -3.0], [1.15, -3.0]]){
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.45, .45, .3, 10), new THREE.MeshStandardMaterial({ color: 0x161513, roughness: 1 }));
    wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, .45, wz); bus.add(wheel);
  }
  scene.add(bus);
  addColliderBox(10, 1.6, -119, 2.9, 3.2, 9.4, -.13);

  // ---------- dry fountain ----------
  const fountain = new THREE.Group();
  fountain.position.set(-20, 0, -104);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d7d63, roughness: 1 });
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, .55, 18), stoneMat);
  basin.position.y = .27; basin.castShadow = true; basin.receiveShadow = true; fountain.add(basin);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.85, .3, 18), new THREE.MeshStandardMaterial({ color: 0x54483a, roughness: 1 }));
  inner.position.y = .5; fountain.add(inner);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(.6, .85, 1.5, 10), stoneMat);
  pedestal.position.y = 1.25; pedestal.castShadow = true; fountain.add(pedestal);
  const brokenCol = new THREE.Mesh(new THREE.CylinderGeometry(.34, .44, 1.4, 8), stoneMat);
  brokenCol.position.y = 2.5; brokenCol.rotation.z = .08; brokenCol.castShadow = true; fountain.add(brokenCol);
  const statue = new THREE.Mesh(new THREE.DodecahedronGeometry(.45, 0), stoneMat);
  statue.position.set(.2, 3.25, .1); statue.rotation.set(.4, .6, .2); statue.castShadow = true; fountain.add(statue);
  scene.add(fountain);
  addColliderBox(-20, .4, -104, 6.6, .8, 6.6, 0);

  // ---------- checkpoint ----------
  const check = new THREE.Group();
  check.position.set(-12, 0, -84); check.rotation.y = .08;
  const checkBase = new THREE.Mesh(new THREE.BoxGeometry(6.2, .55, 1.2), concMat);
  checkBase.position.y = .28; checkBase.castShadow = true; checkBase.receiveShadow = true; check.add(checkBase);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x474337, metalness: .4, roughness: .7 });
  for (const sx of [-2.8, 2.8]){
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.1, .13, 2.4, 6), postMat);
    post.position.set(sx, 1.25, 0); post.castShadow = true; check.add(post);
  }
  const boom = new THREE.Mesh(new THREE.BoxGeometry(5.4, .16, .16), new THREE.MeshStandardMaterial({ color: 0xb8a68a, roughness: .8 }));
  boom.position.set(0, 2.2, 0); check.add(boom);
  const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .8), new THREE.MeshStandardMaterial({ map: makeBillboardTexture(), side: THREE.DoubleSide, roughness: .9 }));
  signBoard.position.set(2.1, 2.75, .1); check.add(signBoard);
  scene.add(check);
  addColliderBox(-12, .3, -84, 6.2, .6, 1.2, .08);

  // ---------- palms ----------
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6c563b, roughness: 1 });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x4f5a34, roughness: 1, side: THREE.DoubleSide });
  const frondGeo = new THREE.PlaneGeometry(3.4, .55, 6, 1);
  function palm(x, z, sc){
    let py = 0;
    for (let i = 0; i < 5; i++){
      const rr = .16 - i * .018;
      addStatic(unitCyl, trunkMat, trs(
        x + Math.sin(i * .6) * .1 * sc, (py + .75) * sc, z + Math.cos(i * .5) * .08 * sc,
        0, 0, -.05, rr * sc, 1.5 * sc, rr * sc
      ));
      py += 1.42;
    }
    for (let i = 0; i < 8; i++){
      const a = i / 8 * Math.PI * 2;
      addStatic(frondGeo, frondMat, trs(
        x + Math.sin(a) * 1.55 * sc, (py + .2) * sc, z + Math.cos(a) * 1.55 * sc,
        -.25 - (i % 2) * .12, a, Math.sin(a) * .12,
        sc, sc, sc
      ));
    }
  }
  palm(-23, -72, .95);
  palm(22, -148, 1.15);
  palm(-30, -128, .8);

  // ---------- market stalls ----------
  function marketStall(x, z, ry, color){
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    const wood = new THREE.MeshStandardMaterial({ color: 0x68543a, roughness: 1 });
    const cloth = new THREE.MeshStandardMaterial({ color, roughness: .95, side: THREE.DoubleSide });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.4, .07, 2.8), cloth);
    canopy.position.y = 2.55; canopy.rotation.z = .05; canopy.castShadow = true; g.add(canopy);
    for (const [dx, dz] of [[-2, -1.2], [2, -1.2], [-2, 1.2], [2, 1.2]]){
      const p = new THREE.Mesh(new THREE.BoxGeometry(.1, 2.5, .1), wood);
      p.position.set(dx, 1.25, dz); p.castShadow = true; g.add(p);
    }
    const table = new THREE.Mesh(new THREE.BoxGeometry(3.7, .13, 1.5), wood);
    table.position.y = 1.0; table.castShadow = true; g.add(table);
    for (let i = 0; i < 4; i++){
      const box = new THREE.Mesh(new THREE.BoxGeometry(.45, .35, .5), new THREE.MeshStandardMaterial({ color: 0x7d6240, roughness: 1 }));
      box.position.set(-1.2 + i * .8, 1.24, (i % 2) * .35 - .15); box.rotation.y = rnd(); g.add(box);
    }
    scene.add(g);
    addColliderBox(x, .6, z, 4.4, 1.2, 2.8, ry);
  }
  marketStall(18, -94, -.1, 0x6e3a2d);
  marketStall(-24, -78, .16, 0x4c5945);

  // ---------- laundry lines ----------
  const laundryMat = [
    new THREE.MeshStandardMaterial({ color: 0xa89578, roughness: 1, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x7a4634, roughness: 1, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x5b6656, roughness: 1, side: THREE.DoubleSide })
  ];
  for (const [x1, z1, x2, z2, y] of [[-31, -62, -31, -74, 7.5], [31, -132, 31, -146, 8.2]]){
    const pts = [];
    for (let i = 0; i <= 12; i++){
      const t = i / 12;
      const p = new THREE.Vector3(x1 + (x2 - x1) * t, y - Math.sin(t * Math.PI) * .55, z1 + (z2 - z1) * t);
      pts.push(p);
    }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
    for (let i = 0; i < 5; i++){
      const t = .16 + i * .16;
      const px = x1 + (x2 - x1) * t, pz = z1 + (z2 - z1) * t;
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(.7, 1.1), laundryMat[i % 3]);
      cloth.position.set(px, y - Math.sin(t * Math.PI) * .55 - .55, pz);
      cloth.rotation.y = Math.PI / 2 + (rnd() - .5) * .2;
      cloth.castShadow = true;
      scene.add(cloth);
    }
  }

  // ---------- more cover / debris ----------
  sandbagWall(-7, -132, 3.4, .1);
  sandbagWall(24, -106, 3.2, -.15);
  crate(-19, -96, 1.05, .35);
  crate(-18.2, -95.1, .8, -.4);
  for (const [x, z, ry] of [[-2, -142, .2], [21, -150, -.3], [-24, -112, .15]]){
    const b = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, .8), concMat);
    b.position.set(x, .55, z); b.rotation.y = ry; b.castShadow = true; b.receiveShadow = true; scene.add(b);
    addColliderBox(x, .55, z, 3.2, 1.1, .8, ry);
  }

  // ---------- sniper nest foreground ----------
  const rooftop = new THREE.Group();
  rooftop.position.set(0, 0, 24);
  const roofConcrete = new THREE.MeshStandardMaterial({ color: 0x6f6352, roughness: 1 });
  const buildingBody = new THREE.Mesh(new THREE.BoxGeometry(17, 7.8, 14), new THREE.MeshStandardMaterial({ color: 0x6a5d4b, roughness: 1 }));
  buildingBody.position.set(0, 3.9, 0);
  buildingBody.castShadow = true; buildingBody.receiveShadow = true;
  rooftop.add(buildingBody);
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(18, .45, 15), roofConcrete);
  roofSlab.position.set(0, 7.95, 0);
  roofSlab.castShadow = true; roofSlab.receiveShadow = true;
  rooftop.add(roofSlab);
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0x74644f, roughness: 1 });
  const parapetFront = new THREE.Mesh(new THREE.BoxGeometry(18, 1.1, .55), parapetMat);
  parapetFront.position.set(0, 8.55, -5.8);
  parapetFront.castShadow = true; rooftop.add(parapetFront);
  for (const sx of [-1, 1]){
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(.55, 1.1, 15), parapetMat);
    sideWall.position.set(sx * 8.7, 8.55, 0);
    sideWall.castShadow = true; rooftop.add(sideWall);
  }
  // sandbags along the firing edge
  for (let i = 0; i < 14; i++){
    bagInstances.push(trs(-5.4 + i * .82, 8.8, 24 - 5.55, 0, 0, Math.PI / 2, .9, .9, .8));
  }
  // ammo crate / kit
  const kitCrate = new THREE.Mesh(new THREE.BoxGeometry(1.4, .55, .8), new THREE.MeshStandardMaterial({ color: 0x4f4a3b, roughness: .9 }));
  kitCrate.position.set(2.7, 8.45, -5.1); kitCrate.rotation.y = .18; kitCrate.castShadow = true; rooftop.add(kitCrate);
  const kitLid = new THREE.Mesh(new THREE.BoxGeometry(1.35, .12, .75), new THREE.MeshStandardMaterial({ color: 0x5e5946, roughness: .9 }));
  kitLid.position.set(2.7, 8.78, -5.1); kitLid.rotation.y = .18; rooftop.add(kitLid);
  scene.add(rooftop);

  // ---------- smoke columns ----------
  const smokeTex = makeSmokeTexture();
  const smokes = [];
  for (const [x, z, h] of [[-48, -145, 22], [38, -195, 30], [-95, -240, 36], [74, -130, 18]]){
    for (let i = 0; i < 6; i++){
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0x9a8d7c, transparent: true, opacity: .16, depthWrite: false }));
      s.position.set(x + (rnd() - .5) * 6, h + i * 6, z + (rnd() - .5) * 6);
      s.scale.setScalar(12 + i * 5);
      s.userData.baseY = s.position.y;
      s.userData.speed = 1.1 + rnd() * .7;
      s.userData.phase = rnd() * 6;
      scene.add(s); smokes.push(s);
    }
  }
  updateList.push((dt, t) => {
    for (const s of smokes){
      s.position.y += s.userData.speed * dt;
      if (s.position.y > s.userData.baseY + 44) s.position.y = s.userData.baseY;
      s.material.opacity = .05 + .14 * (1 - (s.position.y - s.userData.baseY) / 44);
      s.position.x += Math.sin(t * .3 + s.userData.phase) * dt * .3;
    }
  });

  // ---------- dust motes ----------
  const dustTex = makeSoftCircle();
  const dustCount = 650;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++){
    dustPos[i * 3] = (rnd() - .5) * 180;
    dustPos[i * 3 + 1] = rnd() * 38;
    dustPos[i * 3 + 2] = -10 - rnd() * 220;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    map: dustTex, color: 0xe4bb88, size: .22, sizeAttenuation: true,
    transparent: true, opacity: .32, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  scene.add(dust);
  updateList.push((dt, t) => {
    dust.position.x = Math.sin(t * .05) * 2.4;
    dust.position.y = Math.sin(t * .18) * .35;
  });

  // ---------- birds ----------
  const birds = [];
  for (let i = 0; i < 4; i++){
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-.6, 0, 0), new THREE.Vector3(0, .22, 0), new THREE.Vector3(.6, 0, 0)
    ]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x1b1712, transparent: true, opacity: .7 }));
    line.userData.phase = rnd() * 6;
    line.userData.radius = 18 + rnd() * 22;
    line.userData.speed = .08 + rnd() * .06;
    line.userData.y = 34 + rnd() * 18;
    scene.add(line); birds.push(line);
  }
  updateList.push((dt, t) => {
    for (const b of birds){
      const a = t * b.userData.speed + b.userData.phase;
      const r = b.userData.radius;
      b.position.set(Math.cos(a) * r - 20, b.userData.y + Math.sin(t * .7 + b.userData.phase) * 2, -120 + Math.sin(a) * r);
      b.rotation.y = -a;
      b.rotation.z = Math.sin(t * 2 + b.userData.phase) * .15;
    }
  });

  // ---------- mountains ----------
  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x7a6255, roughness: 1, flatShading: true });
  for (let i = 0; i < 15; i++){
    const m = new THREE.Mesh(new THREE.ConeGeometry(50 + rnd() * 70, 40 + rnd() * 85, 5), mountainMat);
    m.position.set((rnd() - .5) * 700, -8, -420 - rnd() * 120);
    m.rotation.y = rnd() * 3;
    m.scale.z = .6 + rnd();
    scene.add(m);
  }

  // ---------- commit batched geometry ----------
  flushStatic();

  if (bagInstances.length){
    const bagMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    const bags = new THREE.InstancedMesh(bagGeo, bagMat, bagInstances.length);
    const c = new THREE.Color();
    for (let i = 0; i < bagInstances.length; i++){
      bags.setMatrixAt(i, bagInstances[i]);
      c.setHex(bagColors[i % bagColors.length]);
      bags.setColorAt(i, c);
    }
    bags.instanceMatrix.needsUpdate = true;
    if (bags.instanceColor) bags.instanceColor.needsUpdate = true;
    bags.castShadow = true;
    bags.receiveShadow = true;
    scene.add(bags);
  }

  const clock = { t: 0 };
  function update(dt){
    clock.t += dt;
    for (const fn of updateList) fn(dt, clock.t);
  }

  return { colliders, update, sun, sunDir, flag };
}

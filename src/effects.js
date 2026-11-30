import * as THREE from '../vendor/three.module.js';

const MAX_PARTICLES = 520;
const MAX_CHUNKS = 180;

function canvasTex(size, draw){
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSoft(){
  return canvasTex(128, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(.4, 'rgba(255,255,255,.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
  });
}

function makeBloodDecal(){
  const rnd = (() => { let s = 21; return () => (s = s * 16807 % 2147483647) / 2147483647; })();
  return canvasTex(256, (ctx, w) => {
    ctx.clearRect(0, 0, w, w);
    const g = ctx.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w * .31);
    g.addColorStop(0, 'rgba(82,4,3,.92)');
    g.addColorStop(.5, 'rgba(96,6,4,.75)');
    g.addColorStop(1, 'rgba(60,2,1,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w / 2, w / 2, w * .32, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 30; i++){
      const a = rnd() * Math.PI * 2, d = w * (.24 + rnd() * .24);
      const x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d;
      const r = 1.5 + rnd() * 9;
      ctx.fillStyle = `rgba(${66 + rnd() * 30 | 0},${3 + rnd() * 7 | 0},2,${.35 + rnd() * .55})`;
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (.45 + rnd() * .7), rnd() * 3, 0, Math.PI * 2); ctx.fill();
    }
  });
}

function rand(a, b){ return a + Math.random() * (b - a); }

export class Effects {
  constructor(scene){
    this.scene = scene;
    this.soft = makeSoft();
    this.bloodDecalTex = makeBloodDecal();
    this.debris = [];
    this.decals = [];
    this.mists = [];
    this.emitters = [];

    const pGeo = new THREE.SphereGeometry(1, 5, 4);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .96, depthWrite: false });
    this.pMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pMesh.frustumCulled = false;
    this.pMesh.renderOrder = 8;
    this.scene.add(this.pMesh);
    this.particles = [];
    this.pDummy = new THREE.Object3D();
    this.pColor = new THREE.Color();
    for (let i = 0; i < MAX_PARTICLES; i++){
      this.particles.push({ life: 0, maxLife: 1, pos: new THREE.Vector3(), vel: new THREE.Vector3(), size: .05, gravity: 1, bounce: .2, drag: .4 });
      this.pDummy.scale.setScalar(0);
      this.pDummy.updateMatrix();
      this.pMesh.setMatrixAt(i, this.pDummy.matrix);
      this.pMesh.setColorAt(i, this.pColor.setRGB(1, 1, 1));
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;

    const cGeo = new THREE.BoxGeometry(1, 1, 1);
    const cMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, metalness: 0 });
    this.cMesh = new THREE.InstancedMesh(cGeo, cMat, MAX_CHUNKS);
    this.cMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cMesh.castShadow = true;
    this.cMesh.receiveShadow = true;
    this.cMesh.frustumCulled = false;
    this.scene.add(this.cMesh);
    this.chunks = [];
    this.cDummy = new THREE.Object3D();
    for (let i = 0; i < MAX_CHUNKS; i++){
      this.chunks.push({ life: 0, maxLife: 1, pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), spin: new THREE.Vector3(), size: new THREE.Vector3(1, 1, 1), gravity: 1, bounce: .25 });
      this.cDummy.scale.setScalar(0);
      this.cDummy.updateMatrix();
      this.cMesh.setMatrixAt(i, this.cDummy.matrix);
      this.cMesh.setColorAt(i, this.pColor.setRGB(1, 1, 1));
    }
    this.cMesh.instanceMatrix.needsUpdate = true;
    if (this.cMesh.instanceColor) this.cMesh.instanceColor.needsUpdate = true;
  }

  spawnParticle(pos, vel, color, size, life, gravity = 1, bounce = .2, drag = .35){
    let idx = -1;
    for (let i = 0; i < MAX_PARTICLES; i++){
      if (this.particles[i].life <= 0){ idx = i; break; }
    }
    if (idx < 0) return;
    const p = this.particles[idx];
    p.pos.copy(pos); p.vel.copy(vel);
    p.size = size; p.life = life; p.maxLife = life;
    p.gravity = gravity; p.bounce = bounce; p.drag = drag;
    this.pMesh.setColorAt(idx, this.pColor.set(color));
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;
  }

  spawnChunk(pos, vel, color, size, life, gravity = 1, bounce = .25){
    let idx = -1;
    for (let i = 0; i < MAX_CHUNKS; i++){
      if (this.chunks[i].life <= 0){ idx = i; break; }
    }
    if (idx < 0) return;
    const c = this.chunks[idx];
    c.pos.copy(pos); c.vel.copy(vel);
    c.size.copy(size); c.life = life; c.maxLife = life;
    c.gravity = gravity; c.bounce = bounce;
    c.quat.setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)));
    c.spin.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
    this.cMesh.setColorAt(idx, this.pColor.set(color));
    if (this.cMesh.instanceColor) this.cMesh.instanceColor.needsUpdate = true;
  }

  addDebris(entry){
    if (!entry || !entry.mesh) return;
    this.debris.push(entry);
  }

  bloodBurst(pos, dir, intensity = 1, part = 'torso'){
    const d = dir.clone().normalize();
    const side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const count = Math.round((part === 'head' ? 58 : 42) * intensity);
    for (let i = 0; i < count; i++){
      const v = d.clone().multiplyScalar(rand(.5, 3.6))
        .addScaledVector(side, rand(-2.4, 2.4))
        .addScaledVector(up, rand(.4, 3.4));
      const color = new THREE.Color().setHSL(.0, rand(.65, 1), rand(.08, .28));
      this.spawnParticle(
        pos.clone().add(new THREE.Vector3(rand(-.08, .08), rand(-.08, .08), rand(-.08, .08))),
        v, color, rand(.018, .07), rand(1.4, 3.4), 1.15, .18, .25
      );
    }
    // mist
    const mist = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.soft, color: part === 'head' ? 0x5c0704 : 0x4d0603,
      transparent: true, opacity: .75, depthWrite: false
    }));
    mist.position.copy(pos);
    mist.scale.setScalar(part === 'head' ? .7 : .55);
    this.scene.add(mist);
    this.mists.push({ sprite: mist, life: 0, maxLife: 1.25, start: part === 'head' ? .7 : .55, grow: part === 'head' ? 3.4 : 2.6 });

    // bone + tissue chunks
    const chunkCount = part === 'head' ? 12 : 9;
    for (let i = 0; i < chunkCount; i++){
      const isBone = Math.random() < (part === 'head' ? .4 : .25);
      const color = isBone ? 0xd3c6a9 : new THREE.Color().setHSL(0, .8, rand(.08, .2));
      const v = d.clone().multiplyScalar(rand(.4, 3)).addScaledVector(side, rand(-2, 2)).addScaledVector(up, rand(.6, 3.2));
      const s = rand(.035, .12);
      this.spawnChunk(pos, v, color, new THREE.Vector3(s, s * rand(.4, 1.4), s * rand(.5, 1.2)), rand(3, 7), 1.1, .25);
    }

    // ground splatter
    if (pos.y < 5){
      for (let i = 0; i < 2; i++){
        this.spawnDecal(new THREE.Vector3(pos.x + rand(-1.2, 1.2), .03, pos.z + rand(-1.2, 1.2)), rand(.9, 2.2));
      }
    }
  }

  bloodFountain(pos, dir, duration = 1.1){
    this.emitters.push({
      pos: pos.clone(), dir: dir.clone().normalize(), t: 0, life: duration,
      acc: 0, rate: 280, color: 0x6b0805
    });
  }

  impactDust(pos, normal){
    const n = normal ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 18; i++){
      const v = n.clone().multiplyScalar(rand(.6, 2.4))
        .add(new THREE.Vector3(rand(-1, 1), rand(.2, 1.4), rand(-1, 1)));
      this.spawnParticle(pos, v, 0xb79a70, rand(.025, .09), rand(.5, 1.3), .3, .1, .7);
    }
    const mist = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.soft, color: 0xc9ae86, transparent: true, opacity: .55, depthWrite: false
    }));
    mist.position.copy(pos);
    mist.scale.setScalar(.5);
    this.scene.add(mist);
    this.mists.push({ sprite: mist, life: 0, maxLife: .85, start: .5, grow: 2.4 });
  }

  spawnDecal(pos, scale){
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.bloodDecalTex, transparent: true, opacity: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rand(0, Math.PI * 2);
    m.position.copy(pos);
    m.scale.setScalar(scale);
    m.renderOrder = 2;
    this.scene.add(m);
    this.decals.push({ mesh: m, life: 0, maxLife: 26 });
    while (this.decals.length > 26){
      const old = this.decals.shift();
      this.scene.remove(old.mesh);
      old.mesh.geometry.dispose();
      old.mesh.material.dispose();
    }
  }

  clear(){
    for (const d of this.debris) this.scene.remove(d.mesh);
    this.debris.length = 0;
    for (const d of this.decals){ this.scene.remove(d.mesh); d.mesh.geometry.dispose(); d.mesh.material.dispose(); }
    this.decals.length = 0;
    for (const m of this.mists) this.scene.remove(m.sprite);
    this.mists.length = 0;
    this.emitters.length = 0;
    for (const p of this.particles) p.life = 0;
    for (const c of this.chunks) c.life = 0;
    for (let i = 0; i < MAX_PARTICLES; i++){
      this.pDummy.scale.setScalar(0); this.pDummy.updateMatrix();
      this.pMesh.setMatrixAt(i, this.pDummy.matrix);
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAX_CHUNKS; i++){
      this.cDummy.scale.setScalar(0); this.cDummy.updateMatrix();
      this.cMesh.setMatrixAt(i, this.cDummy.matrix);
    }
    this.cMesh.instanceMatrix.needsUpdate = true;
  }

  update(dt){
    // particles
    for (let i = 0; i < MAX_PARTICLES; i++){
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0){
        this.pDummy.scale.setScalar(0);
      } else {
        p.vel.y -= 9.8 * p.gravity * dt;
        p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < .04){
          p.pos.y = .04;
          if (p.vel.y < 0) p.vel.y *= -p.bounce;
          p.vel.x *= .55; p.vel.z *= .55;
        }
        const k = Math.max(0, Math.min(1, p.life / p.maxLife));
        this.pDummy.position.copy(p.pos);
        this.pDummy.rotation.set(0, 0, 0);
        this.pDummy.scale.setScalar(p.size * Math.pow(k, .35));
      }
      this.pDummy.updateMatrix();
      this.pMesh.setMatrixAt(i, this.pDummy.matrix);
    }
    this.pMesh.instanceMatrix.needsUpdate = true;

    // chunks
    for (let i = 0; i < MAX_CHUNKS; i++){
      const c = this.chunks[i];
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0){
        this.cDummy.scale.setScalar(0);
      } else {
        c.vel.y -= 9.8 * c.gravity * dt;
        c.pos.addScaledVector(c.vel, dt);
        if (c.pos.y < .05){
          c.pos.y = .05;
          if (c.vel.y < 0) c.vel.y *= -c.bounce;
          c.vel.x *= .62; c.vel.z *= .62;
          c.spin.multiplyScalar(.7);
        }
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt));
        c.quat.multiply(q);
        this.cDummy.position.copy(c.pos);
        this.cDummy.quaternion.copy(c.quat);
        const k = Math.max(0, Math.min(1, c.life / c.maxLife));
        this.cDummy.scale.copy(c.size).multiplyScalar(Math.min(1, k * 4));
      }
      this.cDummy.updateMatrix();
      this.cMesh.setMatrixAt(i, this.cDummy.matrix);
    }
    this.cMesh.instanceMatrix.needsUpdate = true;

    // body part debris
    for (let i = this.debris.length - 1; i >= 0; i--){
      const d = this.debris[i];
      d.life -= dt;
      const m = d.mesh;
      if (d.life <= 0){
        this.scene.remove(m);
        this.debris.splice(i, 1);
        continue;
      }
      d.vel.y -= 15 * dt;
      m.position.addScaledVector(d.vel, dt);
      m.rotation.x += d.spin.x * dt;
      m.rotation.y += d.spin.y * dt;
      m.rotation.z += d.spin.z * dt;
      if (m.position.y < .16){
        m.position.y = .16;
        if (d.vel.y < 0) d.vel.y *= -.28;
        d.vel.x *= .58; d.vel.z *= .58;
        d.spin.multiplyScalar(.72);
      }
    }

    // mists
    for (let i = this.mists.length - 1; i >= 0; i--){
      const m = this.mists[i];
      m.life += dt;
      const k = m.life / m.maxLife;
      if (k >= 1){
        this.scene.remove(m.sprite);
        m.sprite.material.dispose();
        this.mists.splice(i, 1);
        continue;
      }
      m.sprite.scale.setScalar(m.start + m.grow * k);
      m.sprite.material.opacity = (1 - k) * .7;
      m.sprite.position.y += dt * .25;
    }

    // emitters
    for (let i = this.emitters.length - 1; i >= 0; i--){
      const e = this.emitters[i];
      e.t += dt;
      if (e.t > e.life){ this.emitters.splice(i, 1); continue; }
      e.acc += dt * e.rate;
      while (e.acc >= 1){
        e.acc -= 1;
        const side = new THREE.Vector3().crossVectors(e.dir, new THREE.Vector3(0, 1, 0)).normalize();
        const v = e.dir.clone().multiplyScalar(rand(.4, 2.2))
          .addScaledVector(side, rand(-.8, .8))
          .add(new THREE.Vector3(0, rand(1.6, 4.2), 0));
        this.spawnParticle(
          e.pos.clone().add(new THREE.Vector3(rand(-.06, .06), 0, rand(-.06, .06))),
          v, new THREE.Color().setHSL(0, .9, rand(.08, .24)),
          rand(.02, .065), rand(1.2, 2.8), 1.1, .15, .2
        );
      }
    }

    // decals
    for (let i = this.decals.length - 1; i >= 0; i--){
      const d = this.decals[i];
      d.life += dt;
      if (d.life > d.maxLife){
        this.scene.remove(d.mesh);
        d.mesh.geometry.dispose();
        d.mesh.material.dispose();
        this.decals.splice(i, 1);
      } else if (d.life > d.maxLife - 4){
        d.mesh.material.opacity = (d.maxLife - d.life) / 4 * .8;
      }
    }
  }
}

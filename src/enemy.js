import * as THREE from '../vendor/three.module.js';

const UP = new THREE.Vector3(0, 1, 0);

function rand(a, b){ return a + Math.random() * (b - a); }

function makeMaterials(){
  return {
    cloth: [
      new THREE.MeshStandardMaterial({ color: 0x7f7453, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x8c7d5b, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x6e6448, roughness: 1 })
    ],
    vest: new THREE.MeshStandardMaterial({ color: 0x3b4030, roughness: .92 }),
    vest2: new THREE.MeshStandardMaterial({ color: 0x2c3126, roughness: .92 }),
    skin: new THREE.MeshStandardMaterial({ color: 0x8e6143, roughness: .9 }),
    helmet: new THREE.MeshStandardMaterial({ color: 0x45463a, roughness: .75, metalness: .15 }),
    boot: new THREE.MeshStandardMaterial({ color: 0x25231e, roughness: .95 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x25261f, roughness: .55, metalness: .55 }),
    red: new THREE.MeshStandardMaterial({ color: 0x9e271c, roughness: .85, emissive: 0x2a0503, emissiveIntensity: .7 }),
    bone: new THREE.MeshBasicMaterial({ color: 0xd8fff2, transparent: true, opacity: 0, depthTest: false, blending: THREE.AdditiveBlending })
  };
}
const MATS = makeMaterials();

const BONE_MAT = new THREE.MeshBasicMaterial({
  color: 0xcffff0, transparent: true, opacity: 0,
  depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending
});

function capsule(r, len, mat){
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function box(w, h, d, mat){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function boneBetween(a, b, r, parent){
  const dir = b.clone().sub(a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r, r * .85, len, 5);
  const m = new THREE.Mesh(geo, BONE_MAT);
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  parent.add(m);
  return m;
}

export class Enemy {
  constructor(scene, { path, speed = 1.2, id = 0 }){
    this.scene = scene;
    this.id = id;
    this.path = path.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.speed = speed;
    this.wp = 1;
    this.wait = rand(.2, 1.2);
    this.phase = Math.random() * Math.PI * 2;
    this.dead = false;
    this.deathT = 0;
    this.alert = 0;
    this.root = new THREE.Group();
    this.root.position.copy(this.path[0]);
    this.root.rotation.y = Math.atan2(this.path[1].x - this.path[0].x, this.path[1].z - this.path[0].z);
    this.baseQuat = this.root.quaternion.clone();
    this.fallAxis = new THREE.Vector3(1, 0, 0);
    this.fallQuat = new THREE.Quaternion();
    this.hitboxes = [];
    this.parts = {};
    this.build();
    scene.add(this.root);
    this.updateMatrix();
  }

  updateMatrix(){
    this.root.updateMatrixWorld(true);
  }

  build(){
    const uniform = MATS.cloth[this.id % MATS.cloth.length];
    const torso = new THREE.Group();
    torso.position.y = 1.0;
    this.root.add(torso);
    this.torso = torso;

    // chest / abdomen
    const chest = capsule(.225, .42, uniform);
    chest.position.y = .30;
    chest.scale.z = .78;
    torso.add(chest);
    this.parts.chest = chest;

    const abdomen = capsule(.19, .18, uniform);
    abdomen.position.y = .02;
    abdomen.scale.z = .8;
    torso.add(abdomen);

    // plate carrier
    const vest = box(.5, .52, .34, MATS.vest);
    vest.position.set(0, .34, .015);
    torso.add(vest);
    this.parts.vest = vest;
    const pouch1 = box(.14, .17, .09, MATS.vest2);
    pouch1.position.set(-.13, .25, .19); torso.add(pouch1);
    const pouch2 = box(.14, .17, .09, MATS.vest2);
    pouch2.position.set(.03, .25, .19); torso.add(pouch2);
    const pouch3 = box(.11, .13, .08, MATS.vest2);
    pouch3.position.set(.16, .42, .19); torso.add(pouch3);
    const shoulderPad = box(.16, .1, .24, MATS.vest2);
    shoulderPad.position.set(-.26, .62, 0); torso.add(shoulderPad);
    const shoulderPad2 = shoulderPad.clone(); shoulderPad2.position.x = .26; torso.add(shoulderPad2);

    // backpack
    const pack = box(.32, .38, .17, MATS.vest2);
    pack.position.set(0, .33, -.24);
    torso.add(pack);
    const packTop = box(.24, .1, .14, MATS.vest2);
    packTop.position.set(0, .55, -.25); torso.add(packTop);

    // neck & head
    const neck = capsule(.075, .06, MATS.skin);
    neck.position.set(0, .68, 0); torso.add(neck);
    const head = new THREE.Group();
    head.position.set(0, .78, .01);
    torso.add(head);
    this.head = head;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(.145, 12, 10), MATS.skin);
    skull.castShadow = true; skull.scale.z = .92;
    head.add(skull);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(.175, 12, 8, 0, Math.PI * 2, 0, Math.PI * .58), MATS.helmet);
    helmet.position.y = .055; helmet.castShadow = true;
    head.add(helmet);
    const brim = box(.28, .035, .34, MATS.helmet);
    brim.position.set(0, .045, .06); head.add(brim);
    const strap = box(.02, .13, .02, MATS.vest2);
    strap.position.set(.12, -.02, .04); head.add(strap);
    const eye = box(.09, .022, .02, MATS.vest2);
    eye.position.set(0, .015, .136); head.add(eye);

    // arms
    const mkArm = (side) => {
      const upper = new THREE.Group();
      upper.position.set(.27 * side, .60, 0);
      torso.add(upper);
      const ua = capsule(.072, .23, uniform);
      ua.position.y = -.155;
      upper.add(ua);
      const elbow = new THREE.Group();
      elbow.position.y = -.31;
      upper.add(elbow);
      const fa = capsule(.062, .22, uniform);
      fa.position.y = -.13;
      elbow.add(fa);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), MATS.skin);
      hand.position.y = -.28; hand.castShadow = true;
      elbow.add(hand);
      return { upper, elbow, hand };
    };
    const armL = mkArm(-1);
    const armR = mkArm(1);
    this.armL = armL.upper;
    this.armR = armR.upper;
    this.armLElbow = armL.elbow;
    this.armRElbow = armR.elbow;
    // red squad patch on left shoulder
    const patch = box(.055, .1, .02, MATS.red);
    patch.position.set(-.30, .58, .12);
    torso.add(patch);

    // rifle held across chest
    const rifle = new THREE.Group();
    rifle.position.set(.12, .38, .20);
    rifle.rotation.set(.1, .02, -.16);
    torso.add(rifle);
    this.parts.rifle = rifle;
    const receiver = box(.075, .1, .46, MATS.metal);
    receiver.position.z = .12; rifle.add(receiver);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .68, 7), MATS.metal);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, .025, .62); barrel.castShadow = true; rifle.add(barrel);
    const stock = box(.06, .11, .3, MATS.vest2);
    stock.position.set(0, -.015, -.24); rifle.add(stock);
    const mag = box(.05, .16, .1, MATS.metal);
    mag.position.set(0, -.12, .12); mag.rotation.x = .2; rifle.add(mag);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(.032, .032, .18, 7), MATS.metal);
    scope.rotation.x = Math.PI / 2; scope.position.set(0, .09, .12); rifle.add(scope);
    const grip = box(.04, .12, .05, MATS.metal);
    grip.position.set(0, -.1, -.02); grip.rotation.x = -.2; rifle.add(grip);

    // right hand near grip, left hand near barrel
    armR.upper.rotation.x = -.72;
    armR.elbow.rotation.x = -.85;
    armL.upper.rotation.x = -.9;
    armL.elbow.rotation.x = -1.02;
    armL.upper.rotation.z = -.15;
    armR.upper.rotation.z = .1;

    // legs
    const mkLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(.13 * side, .95, 0);
      this.root.add(hip);
      const thigh = capsule(.092, .3, uniform);
      thigh.position.y = -.19;
      hip.add(thigh);
      const knee = new THREE.Group();
      knee.position.y = -.40;
      hip.add(knee);
      const shin = capsule(.075, .28, uniform);
      shin.position.y = -.16;
      knee.add(shin);
      const boot = box(.145, .13, .29, MATS.boot);
      boot.position.set(0, -.39, .05);
      knee.add(boot);
      return { hip, knee, boot };
    };
    const legL = mkLeg(-1);
    const legR = mkLeg(1);
    this.legL = legL.hip;
    this.legR = legR.hip;
    this.kneeL = legL.knee;
    this.kneeR = legR.knee;

    // hitboxes (invisible but raycastable)
    const addHitbox = (geo, part, parent, pos, scale) => {
      const hb = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ visible: false }));
      hb.position.copy(pos);
      if (scale) hb.scale.copy(scale);
      hb.visible = false;
      hb.userData = { enemy: this, part };
      parent.add(hb);
      this.hitboxes.push(hb);
      return hb;
    };
    addHitbox(new THREE.SphereGeometry(.225, 8, 6), 'head', head, new THREE.Vector3(0, 0, 0));
    addHitbox(new THREE.BoxGeometry(.62, .72, .46), 'torso', torso, new THREE.Vector3(0, .31, 0));
    addHitbox(new THREE.BoxGeometry(.46, .9, .4), 'legs', this.root, new THREE.Vector3(0, .5, 0));

    // neck stump (hidden until decapitation)
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(.105, .085, .09, 9), new THREE.MeshStandardMaterial({ color: 0x6d0d07, roughness: .55, emissive: 0x1a0201, emissiveIntensity: .5 }));
    stump.position.set(0, .685, 0);
    stump.visible = false;
    torso.add(stump);
    this.neckStump = stump;

    // x-ray skeleton
    const skel = new THREE.Group();
    this.skeleton = skel;
    const xSkull = new THREE.Mesh(new THREE.SphereGeometry(.115, 10, 8), BONE_MAT);
    xSkull.position.set(0, 1.70, .01); skel.add(xSkull);
    const jaw = box(.13, .05, .1, BONE_MAT);
    jaw.position.set(0, 1.60, .03); skel.add(jaw);
    for (let i = 0; i < 4; i++){
      const rib = new THREE.Mesh(new THREE.TorusGeometry(.16 - i * .012, .012, 4, 10, Math.PI * 1.35), BONE_MAT);
      rib.rotation.x = Math.PI / 2;
      rib.rotation.z = Math.PI * .18;
      rib.position.set(0, 1.20 + i * .09, 0);
      skel.add(rib);
    }
    const spinePts = [new THREE.Vector3(0, .96, -.02), new THREE.Vector3(0, 1.16, -.02), new THREE.Vector3(0, 1.44, -.01), new THREE.Vector3(0, 1.6, 0)];
    for (let i = 0; i < spinePts.length - 1; i++) boneBetween(spinePts[i], spinePts[i + 1], .022, skel);
    boneBetween(new THREE.Vector3(-.22, 1.52, 0), new THREE.Vector3(-.30, 1.18, .02), .018, skel);
    boneBetween(new THREE.Vector3(-.30, 1.18, .02), new THREE.Vector3(-.25, .92, .05), .016, skel);
    boneBetween(new THREE.Vector3(.22, 1.52, 0), new THREE.Vector3(.30, 1.18, .02), .018, skel);
    boneBetween(new THREE.Vector3(.30, 1.18, .02), new THREE.Vector3(.25, .92, .05), .016, skel);
    boneBetween(new THREE.Vector3(-.12, .94, 0), new THREE.Vector3(-.13, .54, 0), .02, skel);
    boneBetween(new THREE.Vector3(-.13, .54, 0), new THREE.Vector3(-.13, .13, .04), .018, skel);
    boneBetween(new THREE.Vector3(.12, .94, 0), new THREE.Vector3(.13, .54, 0), .02, skel);
    boneBetween(new THREE.Vector3(.13, .54, 0), new THREE.Vector3(.13, .13, .04), .018, skel);
    const pelvis = box(.26, .11, .17, BONE_MAT);
    pelvis.position.y = .94; skel.add(pelvis);
    const ribCage = new THREE.Mesh(new THREE.SphereGeometry(.2, 8, 6), BONE_MAT);
    ribCage.scale.set(1, 1.2, .7); ribCage.position.set(0, 1.34, 0); skel.add(ribCage);
    skel.visible = false;
    skel.renderOrder = 60;
    this.root.add(skel);

    this.hitboxes.forEach(hb => { hb.layers.set(0); });
  }

  setSkeletonOpacity(v){
    this.skeleton.visible = v > 0.01;
    BONE_MAT.opacity = v;
  }

  setAlert(v){ this.alert = Math.max(this.alert, v); }

  update(dt, time){
    if (this.dead){
      this.deathT += dt;
      const p = Math.min(1, this.deathT / .95);
      const e = 1 - Math.pow(1 - p, 3);
      this.fallQuat.setFromAxisAngle(this.fallAxis, e * Math.PI * .5);
      this.root.quaternion.copy(this.baseQuat).multiply(this.fallQuat);
      this.root.position.y = -e * .05;
      return;
    }
    this.alert = Math.max(0, this.alert - dt);

    if (this.wait > 0){
      this.wait -= dt;
      this.phase += dt * .6;
      this.root.position.y = Math.sin(time * 1.5 + this.phase) * .006;
      this.head.rotation.y = Math.sin(time * .75 + this.phase) * .34;
      this.torso.rotation.y = Math.sin(time * .5 + this.phase) * .06;
      this.legL.rotation.x *= .9;
      this.legR.rotation.x *= .9;
      this.armL.rotation.x = THREE.MathUtils.lerp(this.armL.rotation.x, -.9, .05);
      if (this.wait <= 0){
        this.wp = (this.wp + 1) % this.path.length;
      }
      return;
    }

    const target = this.path[this.wp];
    const dx = target.x - this.root.position.x;
    const dz = target.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < .55){
      this.wait = rand(1.1, 2.8) * (this.alert > 0 ? .35 : 1);
      return;
    }
    const dirx = dx / dist, dirz = dz / dist;
    const spd = this.speed * (this.alert > 0 ? 2.35 : 1);
    this.root.position.x += dirx * spd * dt;
    this.root.position.z += dirz * spd * dt;
    this.root.position.y = Math.abs(Math.sin(this.phase)) * .035;
    const desired = Math.atan2(dirx, dirz);
    let diff = desired - this.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.root.rotation.y += diff * Math.min(1, dt * 6);
    this.baseQuat.copy(this.root.quaternion);

    this.phase += spd * dt * 4.4;
    const swing = Math.sin(this.phase) * (this.alert > 0 ? .75 : .52);
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.kneeL.rotation.x = Math.max(0, -Math.sin(this.phase)) * .6;
    this.kneeR.rotation.x = Math.max(0, Math.sin(this.phase)) * .6;
    this.armL.rotation.x = -.9 + Math.sin(this.phase + Math.PI) * .22;
    this.armL.rotation.z = -.15;
    this.armR.rotation.x = -.72 + Math.sin(this.phase) * .08;
    this.head.rotation.y = Math.sin(time * .8 + this.phase) * .12;
    this.torso.rotation.x = this.alert > 0 ? -.16 : -.04;
  }

  getWorldHead(){
    const v = new THREE.Vector3();
    this.head.getWorldPosition(v);
    return v;
  }

  getWorldChest(){
    const v = new THREE.Vector3();
    this.torso.getWorldPosition(v);
    v.y += .28;
    return v;
  }

  die(part, impactPoint, dir){
    if (this.dead) return null;
    this.dead = true;
    this.deathT = 0;
    this.root.position.y = 0;
    this.hitboxes.forEach(hb => { hb.visible = false; });

    const debris = [];
    const forward = dir.clone(); forward.y = 0; forward.normalize();
    const localDir = forward.clone().applyAxisAngle(UP, -this.root.rotation.y);
    this.fallAxis.copy(UP).cross(localDir).normalize();
    if (this.fallAxis.lengthSq() < .01) this.fallAxis.set(1, 0, 0);
    this.baseQuat.copy(this.root.quaternion);

    const detach = (obj, vel, spin) => {
      this.root.updateMatrixWorld(true);
      this.scene.attach(obj);
      obj.castShadow = true;
      obj.traverse(o => { if (o.isMesh) o.castShadow = true; });
      debris.push({ mesh: obj, vel, spin, life: 18 });
    };
    const side = new THREE.Vector3().crossVectors(forward, UP).normalize();
    const rndSide = rand(-1, 1);
    const up = new THREE.Vector3(0, 1, 0);

    if (part === 'head'){
      this.neckStump.visible = true;
      detach(this.head,
        forward.clone().multiplyScalar(rand(1.8, 3.2)).addScaledVector(UP, rand(2.6, 4.6)).addScaledVector(side, rndSide * 1.6),
        new THREE.Vector3(rand(-9, 9), rand(-6, 6), rand(-9, 9)));
      // arms fly loose
      detach(this.armL,
        forward.clone().multiplyScalar(rand(.5, 1.4)).addScaledVector(UP, rand(1.2, 2.4)).addScaledVector(side, rand(-1.4, -.3)),
        new THREE.Vector3(rand(-7, 7), rand(-5, 5), rand(-7, 7)));
      detach(this.armR,
        forward.clone().multiplyScalar(rand(.2, 1.1)).addScaledVector(UP, rand(1.1, 2.2)).addScaledVector(side, rand(.3, 1.4)),
        new THREE.Vector3(rand(-7, 7), rand(-5, 5), rand(-7, 7)));
      this.parts.rifle.visible = false;
    } else if (part === 'torso'){
      detach(this.head,
        forward.clone().multiplyScalar(rand(.6, 1.6)).addScaledVector(UP, rand(1.2, 2.6)).addScaledVector(side, rndSide * 1.1),
        new THREE.Vector3(rand(-7, 7), rand(-5, 5), rand(-7, 7)));
      detach(this.armL,
        forward.clone().multiplyScalar(rand(.4, 1.2)).addScaledVector(UP, rand(.8, 2)).addScaledVector(side, rand(-1.2, -.2)),
        new THREE.Vector3(rand(-8, 8), rand(-5, 5), rand(-8, 8)));
      detach(this.armR,
        forward.clone().multiplyScalar(rand(.3, 1.1)).addScaledVector(UP, rand(.8, 2)).addScaledVector(side, rand(.2, 1.2)),
        new THREE.Vector3(rand(-8, 8), rand(-5, 5), rand(-8, 8)));
      this.parts.rifle.visible = false;
    } else {
      // legs: blow one leg off and let the body drop
      const leg = Math.random() < .5 ? this.legL : this.legR;
      detach(leg,
        forward.clone().multiplyScalar(rand(.5, 1.6)).addScaledVector(UP, rand(.6, 1.8)).addScaledVector(side, rand(-1.3, 1.3)),
        new THREE.Vector3(rand(-8, 8), rand(-5, 5), rand(-8, 8)));
      detach(this.head,
        forward.clone().multiplyScalar(rand(.2, 1)).addScaledVector(UP, rand(.8, 1.8)).addScaledVector(side, rndSide * .8),
        new THREE.Vector3(rand(-6, 6), rand(-4, 4), rand(-6, 6)));
    }

    this.setSkeletonOpacity(0);
    return {
      debris,
      part,
      impact: impactPoint.clone(),
      neck: this.getNeckWorld(),
      chest: this.getWorldChest(),
      head: this.getWorldHead()
    };
  }

  getNeckWorld(){
    const v = new THREE.Vector3(0, .70, 0);
    this.torso.localToWorld(v);
    return v;
  }
}

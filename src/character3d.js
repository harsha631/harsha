// A rigged, procedurally animated 3D character, rendered with three.js.
//
// The body is a joint hierarchy (hips → spine → neck → head, shoulders → elbows → wrists →
// fingers/thumb, hips → knees → ankles). Each action is a function that writes target joint
// angles into a pose object every frame; the rig eases toward that pose, so switching between
// actions blends smoothly. The face has its own small expression system (brows, eyes, mouth,
// blinking, gaze).
import * as THREE from './vendor/three/three.module.js';
import { RoomEnvironment } from './vendor/three/addons/RoomEnvironment.js';

const TAU = Math.PI * 2;
const { sin, cos, abs, max, min } = Math;

// ---------------------------------------------------------------------------
// Materials & textures
// ---------------------------------------------------------------------------

function plaidTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#19203f';
  g.fillRect(0, 0, 128, 128);
  const band = (pos, w, color, alpha) => {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.fillRect(0, pos, 128, w);
    g.fillRect(pos, 0, w, 128);
  };
  band(14, 12, '#e6e8f1', 0.8);
  band(28, 3, '#9a9db5', 0.9);
  band(62, 5, '#6f7392', 0.8);
  band(86, 12, '#e6e8f1', 0.8);
  band(112, 2, '#c8233a', 1);
  band(48, 1.5, '#c8233a', 0.85);
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeMaterials() {
  const plaid = plaidTexture();
  const plaidMat = (rx, ry) => {
    const t = plaid.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide });
  };
  return {
    skin: new THREE.MeshStandardMaterial({ color: 0xd6945f, roughness: 0.55 }),
    hair: new THREE.MeshStandardMaterial({ color: 0x1a1412, roughness: 0.48 }),
    hairFade: new THREE.MeshStandardMaterial({ color: 0x2d2420, roughness: 0.95 }),
    beard: new THREE.MeshStandardMaterial({ color: 0x2a1e18, roughness: 1 }),
    tee: new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.9 }),
    jeans: new THREE.MeshStandardMaterial({ color: 0x3a3d44, roughness: 0.95 }),
    shoe: new THREE.MeshStandardMaterial({ color: 0xf7f7f7, roughness: 0.45 }),
    sole: new THREE.MeshStandardMaterial({ color: 0xd6d6d6, roughness: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xd2d6dc, metalness: 0.85, roughness: 0.28 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x24262b, metalness: 0.6, roughness: 0.35 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xdff3ee, transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.1 }),
    beads: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.4 }),
    eyeWhite: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }),
    iris: new THREE.MeshStandardMaterial({ color: 0x2a170e, roughness: 0.3 }),
    glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    lips: new THREE.MeshStandardMaterial({ color: 0x7a3a30, roughness: 0.6 }),
    mouthDark: new THREE.MeshStandardMaterial({ color: 0x3a0d0a, roughness: 0.8, side: THREE.DoubleSide }),
    teeth: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, side: THREE.DoubleSide }),
    bottle: new THREE.MeshStandardMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.6, roughness: 0.08, metalness: 0.1 }),
    water: new THREE.MeshStandardMaterial({ color: 0x2f97e8, transparent: true, opacity: 0.85, roughness: 0.1 }),
    cap: new THREE.MeshStandardMaterial({ color: 0x2f3a46, roughness: 0.5 }),
    shirtBody: plaidMat(7, 3.2),
    shirtSleeve: plaidMat(2.2, 1.6),
    shirtSmall: plaidMat(1, 1),
    shadow: new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  };
}

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function add(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  parent.add(m);
  return m;
}

function group(parent, pos = [0, 0, 0]) {
  const g = new THREE.Group();
  g.position.set(...pos);
  parent.add(g);
  return g;
}

function roundedRectCurve(cx, cy, z, w, h, r) {
  const pts = [];
  const corners = [
    [cx + w / 2 - r, cy + h / 2 - r, 0],
    [cx - w / 2 + r, cy + h / 2 - r, Math.PI / 2],
    [cx - w / 2 + r, cy - h / 2 + r, Math.PI],
    [cx + w / 2 - r, cy - h / 2 + r, (3 * Math.PI) / 2],
  ];
  for (const [x, y, a0] of corners) {
    for (let i = 0; i <= 4; i++) {
      const a = a0 + (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector3(x + r * cos(a), y + r * sin(a), z));
    }
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

function buildModel(M) {
  const root = new THREE.Group();
  const J = {}; // joints
  const F = {}; // face parts

  // ---- hips & legs ----
  J.hips = group(root, [0, 0.93, 0]);
  add(J.hips, new THREE.SphereGeometry(0.15, 24, 16), M.jeans, [0, -0.02, 0], [0, 0, 0], [1, 0.72, 0.72]);

  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    const hip = (J[side + 'hip'] = group(J.hips, [s * 0.085, -0.04, 0]));
    add(hip, new THREE.CapsuleGeometry(0.074, 0.3, 6, 14), M.jeans, [0, -0.2, 0]);
    const knee = (J[side + 'knee'] = group(hip, [0, -0.42, 0]));
    add(knee, new THREE.SphereGeometry(0.068, 14, 10), M.jeans);
    add(knee, new THREE.CapsuleGeometry(0.064, 0.3, 6, 14), M.jeans, [0, -0.2, 0]);
    add(knee, new THREE.CylinderGeometry(0.07, 0.074, 0.06, 14), M.jeans, [0, -0.39, 0]);
    const ankle = (J[side + 'ankle'] = group(knee, [0, -0.44, 0]));
    add(ankle, new THREE.CapsuleGeometry(0.057, 0.14, 6, 14), M.shoe, [0, 0.012, 0.05], [Math.PI / 2, 0, 0], [1.08, 1, 0.78]);
    add(ankle, new THREE.BoxGeometry(0.124, 0.022, 0.285), M.sole, [0, -0.026, 0.05]);
  }

  // ---- torso ----
  J.spine = group(J.hips, [0, 0.06, 0]);
  add(J.spine, new THREE.CapsuleGeometry(0.155, 0.28, 8, 20), M.tee, [0, 0.23, 0], [0, 0, 0], [1, 1, 0.66]);
  // Open plaid shirt: a cylinder with a gap at the front, plus a shoulder dome with the same gap.
  const gap = 0.45;
  add(J.spine, new THREE.CylinderGeometry(0.168, 0.162, 0.46, 28, 1, true, gap, TAU - 2 * gap), M.shirtBody, [0, 0.16, 0], [0, 0, 0], [1, 1, 0.7]);
  add(J.spine, new THREE.SphereGeometry(0.168, 28, 10, Math.PI / 2 + gap, TAU - 2 * gap, 0, Math.PI / 2), M.shirtBody, [0, 0.39, 0], [0, 0, 0], [1, 0.72, 0.7]);
  for (const s of [1, -1]) {
    add(J.spine, new THREE.BoxGeometry(0.075, 0.04, 0.014), M.shirtSmall, [s * 0.055, 0.47, 0.085], [0.3, s * 0.45, -s * 0.75]);
  }
  for (let i = 0; i < 4; i++) {
    add(J.spine, new THREE.SphereGeometry(0.009, 8, 6), M.tee, [0.076, 0.33 - i * 0.1, 0.106]);
  }

  // ---- arms ----
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    const sh = (J[side + 'sh'] = group(J.spine, [s * 0.2, 0.43, 0]));
    add(sh, new THREE.SphereGeometry(0.064, 16, 12), M.shirtSleeve);
    add(sh, new THREE.CapsuleGeometry(0.054, 0.2, 6, 14), M.shirtSleeve, [0, -0.13, 0]);
    const el = (J[side + 'el'] = group(sh, [0, -0.27, 0]));
    add(el, new THREE.SphereGeometry(0.052, 14, 10), M.shirtSleeve);
    add(el, new THREE.CapsuleGeometry(0.054, 0.05, 6, 14), M.shirtSleeve, [0, -0.06, 0]); // rolled cuff
    add(el, new THREE.CapsuleGeometry(0.041, 0.16, 6, 12), M.skin, [0, -0.13, 0]);
    if (side === 'L') {
      add(el, new THREE.TorusGeometry(0.043, 0.012, 8, 20), M.metal, [0, -0.205, 0], [Math.PI / 2, 0, 0]);
      add(el, new THREE.CylinderGeometry(0.02, 0.02, 0.012, 16), M.metal, [0, -0.205, 0.05], [Math.PI / 2, 0, 0]);
    } else {
      add(el, new THREE.TorusGeometry(0.044, 0.008, 6, 24), M.beads, [0, -0.2, 0], [Math.PI / 2, 0, 0]);
    }
    const wr = (J[side + 'wr'] = group(el, [0, -0.25, 0]));
    const hand = group(wr);
    add(hand, new THREE.CapsuleGeometry(0.032, 0.03, 6, 12), M.skin, [0, -0.035, 0], [0, 0, 0], [1, 1, 0.55]);
    const fingers = (J[side + 'fingers'] = group(hand, [0, -0.06, 0.004]));
    add(fingers, new THREE.CapsuleGeometry(0.028, 0.035, 6, 12), M.skin, [0, -0.03, 0], [0, 0, 0], [1, 1, 0.52]);
    const thumb = (J[side + 'thumb'] = group(hand, [s * 0.026, -0.025, 0.012]));
    add(thumb, new THREE.CapsuleGeometry(0.012, 0.03, 4, 8), M.skin, [0, -0.025, 0]);
    J[side + 'hand'] = hand;
  }

  // Water bottle, held in the right fist.
  const bottle = (J.bottle = group(J.Rhand, [0, -0.055, 0.02]));
  add(bottle, new THREE.CylinderGeometry(0.04, 0.04, 0.24, 20), M.bottle);
  add(bottle, new THREE.CylinderGeometry(0.035, 0.035, 0.15, 20), M.water, [0, 0.04, 0]);
  add(bottle, new THREE.CylinderGeometry(0.027, 0.027, 0.04, 14), M.cap, [0, -0.14, 0]);
  bottle.visible = false;

  // ---- neck & head ----
  J.neck = group(J.spine, [0, 0.5, 0]);
  add(J.neck, new THREE.CylinderGeometry(0.056, 0.062, 0.14, 14), M.skin, [0, 0.02, 0]);
  J.head = group(J.neck, [0, 0.08, 0]);
  J.head.scale.setScalar(1.16); // slightly big head, like a stylised 3D figure
  const R = 0.135;
  const HC = 0.11; // head centre (y)
  const SX = 0.9, SY = 1.04, SZ = 0.95;
  const skull = add(J.head, new THREE.SphereGeometry(R, 32, 24), M.skin, [0, HC, 0], [0, 0, 0], [SX, SY, SZ]);
  const surf = (x, y) => SZ * R * Math.sqrt(max(0, 1 - (x / (SX * R)) ** 2 - ((y - HC) / (SY * R)) ** 2));

  for (const s of [1, -1]) add(J.head, new THREE.SphereGeometry(0.03, 12, 10), M.skin, [s * 0.121, HC, -0.005], [0, 0, 0], [0.5, 1, 0.8]);

  // Beard: a short, groomed beard along the jaw and chin (cheeks stay clear), plus a full moustache.
  add(skull, new THREE.SphereGeometry(R * 1.022, 40, 20, Math.PI / 2 - 1.5, 3.0, Math.PI * 0.6, Math.PI * 0.36), M.beard);
  add(J.head, new THREE.SphereGeometry(0.06, 20, 14), M.beard, [0, 0.008, 0.06], [0, 0, 0], [0.95, 0.5, 0.7]);
  for (const s of [1, -1]) {
    add(J.head, new THREE.CapsuleGeometry(0.013, 0.03, 4, 8), M.beard, [s * 0.019, HC - 0.044, surf(0.019, HC - 0.044) + 0.007], [0, 0, Math.PI / 2 - s * 0.28]);
    add(J.head, new THREE.CapsuleGeometry(0.008, 0.022, 4, 8), M.beard, [s * 0.034, HC - 0.066, surf(0.034, HC - 0.066) + 0.004], [0, 0, s * 0.15]);
  }

  // Hair: short faded sides, and a tall, textured top swept up and over to his right.
  add(skull, new THREE.SphereGeometry(R * 1.014, 32, 16, Math.PI / 2 + 1.45, TAU - 2.9, 0, Math.PI * 0.5), M.hairFade);
  // the back of the head, down to the nape
  add(skull, new THREE.SphereGeometry(R * 1.014, 24, 10, Math.PI / 2 + 2.0, TAU - 4.0, Math.PI * 0.45, Math.PI * 0.25), M.hairFade);
  for (const s of [1, -1]) {
    add(skull, new THREE.SphereGeometry(R * 1.018, 8, 10, Math.PI / 2 + s * 1.42 - 0.1, 0.2, Math.PI * 0.36, Math.PI * 0.28), M.beard);
  }
  add(skull, new THREE.SphereGeometry(R * 1.06, 32, 16, 0, TAU, 0, Math.PI * 0.3), M.hair);
  // a solid quiff underneath the tufts so there are no gaps
  add(skull, new THREE.SphereGeometry(1, 24, 16), M.hair, [-R * 0.1, R * 0.9, R * 0.18], [0.3, 0, 0.18], [R * 0.92, R * 0.58, R * 0.78]);
  const rand = rng(11);
  const clump = new THREE.SphereGeometry(1, 12, 8);
  const placeClump = (theta, phi, sweep, w, len, th, lift = 1.07) => {
    const d = new THREE.Vector3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));
    const zAxis = d.clone();
    const yAxis = sweep.clone().sub(d.clone().multiplyScalar(sweep.dot(d))).normalize();
    const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
    const m = new THREE.Mesh(clump, M.hair);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    m.position.copy(d.multiplyScalar(R * lift));
    m.scale.set(w, len, th);
    skull.add(m);
  };
  for (let i = 0; i < 110; i++) {
    const phi = rand() * TAU;
    const front = sin(phi) > 0.2;
    const theta = rand() * (front ? 0.3 : 0.36) * Math.PI;
    const top = 1 - theta / (0.36 * Math.PI); // taller towards the crown and front
    const sweep = new THREE.Vector3(-0.55 + (rand() - 0.5) * 0.5, 0.75, 0.4 + (rand() - 0.5) * 0.4).normalize();
    placeClump(theta, phi, sweep,
      0.03 + rand() * 0.015 + top * 0.008,
      0.055 + rand() * 0.025 + top * 0.02,
      0.022 + rand() * 0.008,
      1.04 + rand() * 0.06 + top * 0.24 + (front ? 0.04 : 0));
  }
  // a few loose strands falling across the forehead to his right
  const sweepFringe = new THREE.Vector3(-0.85, -0.35, 0.4).normalize();
  for (let i = 0; i < 6; i++) {
    placeClump(Math.PI * (0.22 + rand() * 0.04), Math.PI / 2 - 0.5 + i * 0.12, sweepFringe, 0.028, 0.055 + rand() * 0.02, 0.018, 1.08);
  }

  // Eyes, brows, glasses, nose, mouth.
  F.eyes = [];
  F.pupils = [];
  F.brows = [];
  for (const s of [1, -1]) {
    const x = s * 0.042, y = HC + 0.012;
    const eye = group(J.head, [x, y, surf(x, y) - 0.006]);
    add(eye, new THREE.SphereGeometry(0.02, 16, 12), M.eyeWhite, [0, 0, 0], [0, 0, 0], [1.05, 1, 0.6]);
    const pupil = group(eye, [0, 0, 0.0095]);
    add(pupil, new THREE.SphereGeometry(0.0115, 14, 10), M.iris, [0, 0, 0], [0, 0, 0], [1, 1, 0.45]);
    add(pupil, new THREE.SphereGeometry(0.0032, 8, 6), M.glint, [0.004, 0.005, 0.005]);
    F.eyes.push(eye);
    F.pupils.push(pupil);

    const by = HC + 0.047;
    const brow = add(J.head, new THREE.CapsuleGeometry(0.0072, 0.036, 4, 8), M.hair, [s * 0.043, by, surf(s * 0.043, by) + 0.003], [0, 0, Math.PI / 2 - s * 0.08]);
    brow.userData.baseY = by;
    brow.userData.side = s;
    F.brows.push(brow);

    // Glasses: rounded-rectangle frames, a lens and a temple arm.
    const fz = surf(x, y) + 0.016;
    add(J.head, new THREE.TubeGeometry(roundedRectCurve(x, y + 0.002, fz, 0.064, 0.052, 0.016), 48, 0.0034, 6, true), M.frame);
    add(J.head, new THREE.PlaneGeometry(0.058, 0.046), M.lens, [x, y + 0.002, fz]);
    const tx = s * 0.074, ex = s * 0.118;
    add(J.head, new THREE.CylinderGeometry(0.003, 0.003, 0.13, 6), M.frame, [(tx + ex) / 2, y + 0.008, fz / 2 - 0.004], [Math.PI / 2, 0, s * 0.33]);
  }
  const bz = surf(0, HC + 0.02) + 0.018;
  add(J.head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.011, HC + 0.018, bz), new THREE.Vector3(0, HC + 0.024, bz + 0.004), new THREE.Vector3(0.011, HC + 0.018, bz),
  ]), 8, 0.003, 6), M.frame);

  add(J.head, new THREE.SphereGeometry(0.022, 14, 10), M.skin, [0, HC - 0.022, surf(0, HC - 0.022) - 0.001], [0, 0, 0], [0.85, 1, 1]);
  add(J.head, new THREE.CapsuleGeometry(0.009, 0.03, 4, 8), M.skin, [0, HC - 0.0, surf(0, HC) + 0.001], [-0.25, 0, 0]);

  const mouth = (F.mouth = group(J.head, [0, HC - 0.06, surf(0, HC - 0.06) + 0.009]));
  mouth.rotation.x = -0.35;
  F.mouths = {
    smile: add(mouth, new THREE.TorusGeometry(0.019, 0.0045, 8, 20, Math.PI), M.lips, [0, 0.006, 0], [0, 0, Math.PI]),
    grin: (() => {
      const g = group(mouth);
      add(g, new THREE.CircleGeometry(0.025, 20, Math.PI, Math.PI), M.mouthDark, [0, 0.004, -0.001]);
      add(g, new THREE.CircleGeometry(0.021, 20, Math.PI, Math.PI), M.teeth, [0, 0.004, 0], [0, 0, 0], [1, 0.55, 1]);
      return g;
    })(),
    open: add(mouth, new THREE.CircleGeometry(0.013, 16), M.mouthDark, [0, -0.002, 0], [0, 0, 0], [1, 1.35, 1]),
    neutral: add(mouth, new THREE.CapsuleGeometry(0.004, 0.024, 4, 8), M.lips, [0, 0, 0], [0, 0, Math.PI / 2]),
  };

  // Soft contact shadow on the ground.
  const shadow = add(root, new THREE.PlaneGeometry(0.75, 0.38), M.shadow, [0, 0.002, 0.02], [-Math.PI / 2, 0, 0]);

  return { root, J, F, shadow };
}

// ---------------------------------------------------------------------------
// Poses
// ---------------------------------------------------------------------------

const SIDES = ['L', 'R'];

// Two-bone arm IK in spine space. Returns the shoulder orientation and elbow bend that put the
// palm at `target`, with the elbow pointing toward `pole`.
// The rig currently being animated (built-in figure or an auto-rigged model). Each controller
// sets it before evaluating poses, so several characters can share this module.
const BUILTIN_RIG = {
  upper: 0.27, lower: 0.31, // shoulder→elbow, elbow→palm
  shoulder: { L: [0.2, 0.43, 0], R: [-0.2, 0.43, 0] }, // in spine space
  hips: [0, 0.93, 0],
  wristTwist: true,
  minShZ: 0,
  bottle: { hold: [0, -0.055, 0.02], drink: [0, -0.15, 0.02] },
  // Hand targets in spine space (the head is scaled on top of the neck).
  spots: {
    mouth: [0, 0.63, 0.25],
    brow: [-0.02, 0.79, 0.2],
    backOfHead: [-0.06, 0.86, -0.02],
    watchView: [0.03, 0.36, 0.3],
    bottleUp: [-0.27, 0.66, 0.14],
  },
};
let RIG = BUILTIN_RIG;
const _v = { d: new THREE.Vector3(), p: new THREE.Vector3(), u: new THREE.Vector3(), f: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3() };
const _m = new THREE.Matrix4();
function solveArm(shoulder, target, pole, outQuat) {
  const { d, p, u, f, x, y, z } = _v;
  d.subVectors(target, shoulder);
  const dist = Math.min(Math.max(d.length(), 0.08), RIG.upper + RIG.lower - 0.002);
  d.normalize();
  p.copy(pole).addScaledVector(d, -pole.dot(d));
  if (p.lengthSq() < 1e-6) p.set(0, -1, 0).addScaledVector(d, d.y);
  p.normalize();
  const alpha = Math.acos(Math.min(1, Math.max(-1, (RIG.upper * RIG.upper + dist * dist - RIG.lower * RIG.lower) / (2 * RIG.upper * dist))));
  u.copy(d).multiplyScalar(cos(alpha)).addScaledVector(p, sin(alpha)).normalize();
  // forearm direction: from elbow to the (reachable) target
  f.copy(d).multiplyScalar(dist).addScaledVector(u, -RIG.upper).normalize();
  y.copy(u).negate();
  z.copy(f).addScaledVector(u, -f.dot(u));
  if (z.lengthSq() < 1e-6) z.copy(p);
  z.normalize();
  x.crossVectors(y, z);
  outQuat.setFromRotationMatrix(_m.makeBasis(x, y, z));
  const inner = Math.acos(Math.min(1, Math.max(-1, (RIG.upper * RIG.upper + RIG.lower * RIG.lower - dist * dist) / (2 * RIG.upper * RIG.lower))));
  return Math.PI - inner;
}

// A named hand target of the active rig, optionally nudged.
const spot = (name, dx = 0, dy = 0, dz = 0) => {
  const [x, y, z] = RIG.spots[name];
  return [x + dx, y + dy, z + dz];
};
function reach(P, side, target, pole, weight = 1) {
  const [x, y, z] = typeof target === 'string' ? spot(target) : target;
  Object.assign(P, {
    [side + 'ik']: weight, [side + 'tx']: x, [side + 'ty']: y, [side + 'tz']: z,
    [side + 'px']: pole[0], [side + 'py']: pole[1], [side + 'pz']: pole[2],
  });
}

// Every pose channel, with its rest value. Arm/leg channels are mirrored per side,
// so a positive shZ always lifts the arm outward, whichever side it is on.
function restPose() {
  const P = {
    bob: 0, sway: 0, jump: 0, breath: 0,
    hipsX: 0, hipsY: 0, hipsZ: 0,
    chestX: 0, chestY: 0, chestZ: 0,
    neckX: 0, neckY: 0, neckZ: 0,
  };
  for (const s of SIDES) {
    Object.assign(P, {
      [s + 'shX']: 0.02, [s + 'shY']: 0, [s + 'shZ']: 0.12,
      [s + 'elbow']: 0.15, [s + 'foreZ']: 0,
      [s + 'wristX']: 0, [s + 'wristY']: 0, [s + 'wristZ']: 0,
      [s + 'curl']: 0.45, [s + 'thumb']: 0.15,
      [s + 'legX']: 0, [s + 'legZ']: 0.03, [s + 'knee']: 0.04, [s + 'ankle']: -0.03,
      // IK: weight, target and elbow pole (spine space). Weight 0 = pure joint angles.
      [s + 'ik']: 0, [s + 'tx']: s === 'L' ? 0.25 : -0.25, [s + 'ty']: 0, [s + 'tz']: 0.1,
      [s + 'px']: s === 'L' ? 1 : -1, [s + 'py']: -1, [s + 'pz']: 0,
    });
  }
  return P;
}

const EXPRESSIONS = {
  neutral: { mouth: 'smile', brow: 0, tilt: 0, eyes: 1 },
  happy: { mouth: 'grin', brow: 0.45, tilt: 0, eyes: 0.72 },
  proud: { mouth: 'smile', brow: 0.3, tilt: 0, eyes: 0.85 },
  surprised: { mouth: 'open', brow: 1, tilt: 0, eyes: 1.18 },
  focused: { mouth: 'neutral', brow: -0.35, tilt: -0.4, eyes: 0.6 },
  yawn: { mouth: 'open', brow: 0.4, tilt: 0.3, eyes: 0.12 },
  drinking: { mouth: 'neutral', brow: 0.25, tilt: 0, eyes: 0.05 },
  puzzled: { mouth: 'neutral', brow: 0.2, tilt: 0.5, eyes: 0.9 },
};

// Each action writes its target pose (on top of the rest pose) and returns an expression.
// t = seconds since the action started, g = global clock, c = controller state.
const ACTIONS = {
  idle(P, t, g, c) {
    P.breath = sin(g * 1.8) * 0.012;
    P.sway = sin(g * 0.55) * 0.012;
    P.hipsZ = sin(g * 0.55) * 0.025;
    P.chestZ = -P.hipsZ * 0.6;
    P.LlegZ = 0.05 + P.hipsZ;
    P.RlegZ = 0.05 - P.hipsZ;
    P.Lknee = 0.05 + max(0, P.hipsZ) * 2;
    P.Rknee = 0.05 + max(0, -P.hipsZ) * 2;
    P.LshX = P.RshX = sin(g * 1.8 + 1) * 0.02;
    P.neckY = c.look.x * 0.55;
    P.neckX = -c.look.y * 0.25;
    return 'neutral';
  },

  lookWatch(P, t, g) {
    ACTIONS.idle(P, t, g, { look: { x: 0, y: 0 } });
    reach(P, 'L', 'watchView', [1, -1, -0.2]);
    Object.assign(P, { LwristY: -1.3, Lcurl: 0.7, neckX: 0.45, neckY: 0.3, chestY: 0.1 });
    return 'focused';
  },

  scratchHead(P, t, g) {
    ACTIONS.idle(P, t, g, { look: { x: 0, y: 0 } });
    reach(P, 'R', spot('backOfHead', 0, sin(g * 14) * 0.012), [-1, 0.5, 0.3]);
    Object.assign(P, { Rcurl: 0.35, RwristX: sin(g * 14) * 0.25, neckZ: 0.14, neckX: 0.08 });
    return 'puzzled';
  },

  walk(P, t, g, c) {
    const s = sin(c.phase), k = cos(c.phase);
    P.LlegX = -s * 0.5;
    P.RlegX = s * 0.5;
    P.Lknee = 0.1 + max(0, k) * 0.85;
    P.Rknee = 0.1 + max(0, -k) * 0.85;
    P.Lankle = -(P.LlegX + P.Lknee) * 0.45;
    P.Rankle = -(P.RlegX + P.Rknee) * 0.45;
    P.LlegZ = P.RlegZ = 0.02;
    P.LshX = s * 0.45;
    P.RshX = -s * 0.45;
    P.Lelbow = 0.35 + max(0, -P.LshX) * 0.6;
    P.Relbow = 0.35 + max(0, -P.RshX) * 0.6;
    P.LshZ = P.RshZ = 0.1;
    P.bob = (abs(k) - 0.6) * 0.035;
    P.hipsY = s * 0.12;
    P.chestY = -s * 0.16;
    P.hipsZ = k * 0.025;
    P.chestX = 0.06;
    P.neckX = -0.05;
    P.neckY = s * 0.05;
    return 'neutral';
  },

  run(P, t, g, c) {
    const s = sin(c.phase), k = cos(c.phase);
    P.LlegX = -s * 0.85 - 0.15;
    P.RlegX = s * 0.85 - 0.15;
    P.Lknee = 0.35 + max(0, k) * 1.5 + max(0, -s) * 0.5;
    P.Rknee = 0.35 + max(0, -k) * 1.5 + max(0, s) * 0.5;
    P.Lankle = -P.LlegX * 0.4;
    P.Rankle = -P.RlegX * 0.4;
    P.LshX = s * 0.95;
    P.RshX = -s * 0.95;
    P.Lelbow = P.Relbow = 1.45;
    P.LshZ = P.RshZ = 0.15;
    P.Lcurl = P.Rcurl = 1;
    P.chestX = 0.3;
    P.hipsX = 0.08;
    P.neckX = -0.25;
    P.hipsY = s * 0.16;
    P.chestY = -s * 0.22;
    P.bob = abs(s) * 0.05 - 0.035;
    P.jump = max(0, abs(k) - 0.5) * 0.09;
    return 'happy';
  },

  wave(P, t, g, c) {
    ACTIONS.idle(P, t, g, c);
    Object.assign(P, { RshZ: 2.7, RshX: -0.2, Relbow: 0.45, RforeZ: sin(g * 9) * 0.38, Rcurl: 0, Rthumb: 0.7, RwristY: 0.4, neckZ: -0.08, neckY: 0 });
    return 'happy';
  },

  thumbsUp(P, t, g, c) {
    ACTIONS.idle(P, t, g, c);
    const pump = sin(min(t, 1.2) * 9) * 0.08 * max(0, 1 - t / 1.2);
    Object.assign(P, {
      RshX: -1.15 + pump, RshZ: 0.15, Relbow: 0.6, RwristY: 0, Rcurl: 1, Rthumb: 1,
      LshX: 0.12, LshZ: 0.05, Lelbow: 0.55, Lcurl: 0.85, // other hand in the pocket
      neckZ: 0.12, neckX: 0.04, neckY: 0.05, chestY: -0.08,
    });
    return 'proud';
  },

  holdBottle(P, t, g, c) {
    ACTIONS.idle(P, t, g, c);
    reach(P, 'R', spot('bottleUp', 0, sin(g * 2.2) * 0.02), [-1, -1, -0.2]);
    Object.assign(P, { RwristY: 0.25, Rcurl: 0.95, Rthumb: 0.2, neckZ: -0.1, neckY: -0.12, chestZ: 0.04 });
    return 'happy';
  },

  drink(P, t, g) {
    reach(P, 'R', 'mouth', [-1, -1, -0.1]);
    Object.assign(P, {
      RwristX: 0.4, RwristY: 0.3, Rcurl: 0.95,
      neckX: -0.32 + sin(g * 7) * 0.04, chestX: -0.06, breath: sin(g * 7) * 0.006,
    });
    return 'drinking';
  },

  stretch(P, t, g) {
    const lean = sin(g * 1.4) * 0.17;
    Object.assign(P, {
      LshZ: 2.95, RshZ: 2.95, LshX: -0.1, RshX: -0.1, Lelbow: 0.25, Relbow: 0.25, Lcurl: 0.2, Rcurl: 0.2,
      chestZ: lean, hipsZ: -lean * 0.3, neckZ: lean * 0.6, neckX: -0.15,
      Lankle: 0.35, Rankle: 0.35, bob: 0.03, LlegZ: 0.04, RlegZ: 0.04,
    });
    return 'yawn';
  },

  lookFar(P, t, g, c) {
    ACTIONS.idle(P, t, g, c);
    const scan = sin(g * 0.6) * 0.5;
    reach(P, 'R', 'brow', [-1, -0.15, 0.3]);
    Object.assign(P, { RwristX: 0.35, RwristY: 0.4, Rcurl: 0.05, Rthumb: 0.3, neckY: scan * 0.5, neckX: -0.06, chestY: scan * 0.4 });
    c.look.x = scan;
    return 'focused';
  },

  cheer(P, t, g) {
    const hop = max(0, sin(t * TAU * 1.3));
    Object.assign(P, {
      jump: hop * 0.22, LshZ: 2.55, RshZ: 2.55, LshX: -0.3, RshX: -0.3, Lelbow: 0.6, Relbow: 0.6, Lcurl: 1, Rcurl: 1,
      Lknee: 0.45 * (1 - hop), Rknee: 0.45 * (1 - hop), LlegX: -0.2 * (1 - hop), RlegX: -0.2 * (1 - hop), Lankle: hop * 0.4, Rankle: hop * 0.4,
      neckX: -0.1,
    });
    return 'happy';
  },

  dangle(P, t, g) {
    const kick = sin(g * 11);
    Object.assign(P, {
      LshZ: 2.9, RshZ: 2.9, Lelbow: 0.15, Relbow: 0.15, Lcurl: 0.9, Rcurl: 0.9,
      LlegX: kick * 0.4 - 0.1, RlegX: -kick * 0.4 - 0.1, Lknee: 0.5 + kick * 0.3, Rknee: 0.5 - kick * 0.3,
      Lankle: 0.4, Rankle: 0.4, chestX: -0.05, neckX: 0.1,
    });
    return 'surprised';
  },

  fall(P, t, g) {
    const flail = sin(g * 14);
    Object.assign(P, {
      LshZ: 1.6 + flail * 0.3, RshZ: 1.6 - flail * 0.3, Lelbow: 0.4, Relbow: 0.4, Lcurl: 0, Rcurl: 0,
      LlegZ: 0.25, RlegZ: 0.25, Lknee: 0.4, Rknee: 0.4, neckX: -0.15,
    });
    return 'surprised';
  },

  land(P) {
    Object.assign(P, {
      bob: -0.08, LlegX: -0.35, RlegX: -0.35, Lknee: 0.75, Rknee: 0.75, Lankle: -0.35, Rankle: -0.35,
      chestX: 0.2, LshZ: 0.6, RshZ: 0.6,
    });
    return 'surprised';
  },
};

const FIDGETS = ['lookWatch', 'scratchHead', 'stretch'];

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

// Builds the joint map for a model auto-rigged with the companion skeleton (bones named c_*).
function rigFromModel(rigScene, info, M) {
  const root = new THREE.Group();
  root.add(rigScene);
  const bone = (n) => rigScene.getObjectByName('c_' + n);
  const J = { hips: bone('hips'), spine: bone('spine'), neck: bone('neck'), head: bone('head') };
  for (const side of SIDES) {
    for (const n of ['sh', 'el', 'wr', 'hip', 'knee', 'ankle']) J[side + n] = bone(side + n);
    J[side + 'hand'] = J[side + 'wr'];
    // the mesh has no separate fingers; these just absorb the finger channels
    J[side + 'fingers'] = new THREE.Object3D();
    J[side + 'thumb'] = new THREE.Object3D();
  }
  rigScene.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      if (o.material) o.material.envMapIntensity = 0.8;
    }
  });

  // water bottle in the right hand
  const bottle = new THREE.Group();
  for (const [geo, mat, y] of [
    [new THREE.CylinderGeometry(0.04, 0.04, 0.24, 20), M.bottle, 0],
    [new THREE.CylinderGeometry(0.035, 0.035, 0.15, 20), M.water, 0.04],
    [new THREE.CylinderGeometry(0.027, 0.027, 0.04, 14), M.cap, -0.14],
  ]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    bottle.add(m);
  }
  bottle.visible = false;
  J.Rwr.add(bottle);
  J.bottle = bottle;

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.38), M.shadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.002, 0.02);
  root.add(shadow);

  const v = (o) => o.position.toArray();
  const rig = {
    upper: J.Lel.position.length(),
    lower: J.Lwr.position.length() + (info.handLen || 0.17) * 0.45,
    shoulder: { L: v(J.Lsh), R: v(J.Rsh) },
    hips: info.hips,
    wristTwist: false,
    minShZ: 0.1,
    bottle: { hold: [0, -0.08, 0.01], drink: [0, -0.19, 0.01] },
    spots: info.spots,
  };
  return { root, J, F: { eyes: [], pupils: [], brows: [], mouths: {} }, shadow, rig };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ preview?: boolean, rig?: { scene: THREE.Object3D, info: object } }} opts
 *   rig: an auto-rigged model to animate instead of the built-in figure.
 */
export function createCharacter3D(canvas, { preview = false, rig: model = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 1.2, 5);
  camera.lookAt(0, 1.2, 0);

  scene.add(new THREE.HemisphereLight(0xe2ebff, 0x3a302c, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(2.5, 4, 4);
  const rim = new THREE.DirectionalLight(0x9fc2ff, 1.4);
  rim.position.set(-3, 2.5, -3);
  const fill = new THREE.DirectionalLight(0xffe2c8, 0.55);
  fill.position.set(-3, 1, 3);
  scene.add(key, rim, fill);

  const M = makeMaterials();
  const built = model ? rigFromModel(model.scene, model.info, M) : buildModel(M);
  const { root, J, F, shadow } = built;
  const rig = built.rig || BUILTIN_RIG;
  scene.add(root);
  if (model) {
    // image-based lighting suits the photoreal textures of an imported model
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  }

  // ---- state ----
  const c = {
    base: 'idle', action: 'idle', actionStart: 0, onceTimer: null,
    phase: 0, look: { x: 0, y: 0 }, lookTarget: { x: 0, y: 0 }, nextLook: 0,
    facing: 0, facingTarget: 0, nextFidget: 8, fidget: null, fidgetEnd: 0,
    nextBlink: 1, blinkUntil: 0, demoIndex: 0, nextDemo: 0,
  };
  const P = restPose();
  const expr = { brow: 0, tilt: 0, eyes: 1, mouth: 'smile' };
  let clock = 0;
  let last = performance.now();
  let raf = 0;
  let width = 0, height = 0;

  function startAction(name) {
    c.action = name;
    c.actionStart = clock;
    J.bottle.visible = name === 'holdBottle' || name === 'drink';
    // When drinking, the bottle is gripped near the base and tipped cap-first into the mouth.
    J.bottle.rotation.z = name === 'drink' ? Math.PI : 0;
    J.bottle.position.fromArray(name === 'drink' ? rig.bottle.drink : rig.bottle.hold);
    if (name === 'idle') {
      c.nextFidget = clock + 7 + Math.random() * 8;
      c.fidget = null;
    }
  }

  function setAction(name) {
    if (!ACTIONS[name]) return;
    clearTimeout(c.onceTimer);
    c.base = name;
    if (c.action !== name) startAction(name);
  }

  // One-shot action that returns to the base action afterwards.
  function play(name, ms = 1800) {
    if (!ACTIONS[name]) return;
    clearTimeout(c.onceTimer);
    startAction(name);
    c.onceTimer = setTimeout(() => startAction(c.base), ms);
  }

  function setFacing(dir) {
    c.facingTarget = dir === 'right' ? 1.2 : dir === 'left' ? -1.2 : 0;
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const ikShoulder = new THREE.Vector3(), ikTarget = new THREE.Vector3(), ikPole = new THREE.Vector3(), ikQuat = new THREE.Quaternion();

  function applyPose() {
    J.hips.position.set(rig.hips[0] + P.sway, rig.hips[1] + P.bob, rig.hips[2]);
    J.hips.rotation.set(P.hipsX, P.hipsY, P.hipsZ);
    J.spine.rotation.set(P.chestX, P.chestY, P.chestZ);
    J.spine.scale.set(1 + P.breath * 0.6, 1 + P.breath * 0.4, 1 + P.breath);
    J.neck.rotation.set(P.neckX, P.neckY, P.neckZ);
    root.position.y = P.jump;
    for (const side of SIDES) {
      const s = side === 'L' ? 1 : -1;
      J[side + 'sh'].rotation.set(P[side + 'shX'], P[side + 'shY'] * s, max(rig.minShZ, P[side + 'shZ']) * s);
      J[side + 'el'].rotation.set(-P[side + 'elbow'], 0, P[side + 'foreZ'] * s);
      const w = P[side + 'ik'];
      if (w > 0.001) {
        ikShoulder.fromArray(rig.shoulder[side]);
        ikTarget.set(P[side + 'tx'], P[side + 'ty'], P[side + 'tz']);
        ikPole.set(P[side + 'px'], P[side + 'py'], P[side + 'pz']);
        const bend = solveArm(ikShoulder, ikTarget, ikPole, ikQuat);
        J[side + 'sh'].quaternion.slerp(ikQuat, min(1, w));
        J[side + 'el'].rotation.x += (-bend - J[side + 'el'].rotation.x) * min(1, w);
        J[side + 'el'].rotation.z *= 1 - min(1, w);
      }
      J[side + 'wr'].rotation.set(P[side + 'wristX'], (rig.wristTwist ? -s * Math.PI / 2 : 0) + P[side + 'wristY'] * s, P[side + 'wristZ'] * s);
      J[side + 'fingers'].rotation.x = -P[side + 'curl'] * 1.6;
      J[side + 'thumb'].rotation.z = s * P[side + 'thumb'] * 1.5;
      J[side + 'hip'].rotation.set(P[side + 'legX'], 0, P[side + 'legZ'] * s);
      J[side + 'knee'].rotation.x = P[side + 'knee'];
      J[side + 'ankle'].rotation.x = P[side + 'ankle'];
    }
    // The shadow stays on the ground and fades as he leaves it.
    shadow.position.y = 0.002 - P.jump;
    shadow.position.x = P.sway;
    shadow.material.opacity = max(0.25, 1 - P.jump * 3);
  }

  function applyFace(target, dt, wink) {
    const k = 1 - Math.exp(-dt * 12);
    expr.brow += (target.brow - expr.brow) * k;
    expr.tilt += (target.tilt - expr.tilt) * k;
    expr.eyes += (target.eyes - expr.eyes) * k;
    for (const [name, mesh] of Object.entries(F.mouths)) mesh.visible = name === target.mouth;

    for (const brow of F.brows) {
      brow.position.y = brow.userData.baseY + expr.brow * 0.011;
      brow.rotation.z = Math.PI / 2 - brow.userData.side * (0.08 + expr.tilt * 0.28);
    }
    const blinking = clock < c.blinkUntil;
    if (clock > c.nextBlink) {
      c.blinkUntil = clock + 0.13;
      c.nextBlink = clock + 2 + Math.random() * 4;
    }
    F.eyes.forEach((eye, i) => {
      const open = blinking || (wink && i === 0) ? 0.08 : expr.eyes;
      eye.scale.y = max(0.08, open);
    });
    for (const p of F.pupils) p.position.set(c.look.x * 0.006, c.look.y * 0.005, 0.0095);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    resize();
    if (!width) return;

    // Preview mode (Settings) cycles through a demo of what he can do.
    if (preview && clock > c.nextDemo) {
      const demo = [['wave', 0], ['thumbsUp', 0], ['walk', 1], ['run', -1], ['holdBottle', 0], ['drink', 0], ['cheer', 0], ['stretch', 0], ['idle', 0]];
      const [name, face] = demo[c.demoIndex++ % demo.length];
      setAction(name);
      c.facingTarget = face * 1.2;
      c.nextDemo = clock + (name === 'idle' ? 3 : 2.6);
    }

    // Idle life: wandering gaze and the occasional fidget.
    if (clock > c.nextLook) {
      c.lookTarget = { x: (Math.random() - 0.5) * 1.2, y: (Math.random() - 0.5) * 0.6 };
      if (Math.random() < 0.4) c.lookTarget = { x: 0, y: 0 };
      c.nextLook = clock + 1.5 + Math.random() * 3;
    }
    c.look.x += (c.lookTarget.x - c.look.x) * (1 - Math.exp(-dt * 6));
    c.look.y += (c.lookTarget.y - c.look.y) * (1 - Math.exp(-dt * 6));
    if (c.action === 'idle' && !preview && clock > c.nextFidget) {
      c.fidget = FIDGETS[Math.floor(Math.random() * FIDGETS.length)];
      c.fidgetEnd = clock + 2.6;
      c.nextFidget = clock + 10 + Math.random() * 12;
    }
    if (c.fidget && clock > c.fidgetEnd) c.fidget = null;

    const speed = c.action === 'run' ? 2.9 : 1.9;
    c.phase += dt * speed * TAU;

    RIG = rig;
    const target = restPose();
    const name = c.action === 'idle' && c.fidget ? c.fidget : c.action;
    const t = clock - c.actionStart;
    const exprName = ACTIONS[name](target, t, clock, c) || 'neutral';

    // Ease every channel toward its target; cyclic actions ease faster so they keep their snap.
    const rate = c.action === 'run' || c.action === 'walk' ? 18 : 10;
    const k = 1 - Math.exp(-dt * rate);
    for (const key in target) P[key] += (target[key] - P[key]) * k;
    applyPose();

    c.facing += (c.facingTarget - c.facing) * (1 - Math.exp(-dt * 8));
    root.rotation.y = c.facing;

    applyFace(EXPRESSIONS[exprName], dt, c.action === 'thumbsUp' && t > 0.35 && t < 0.7);
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  // Imported models: test the ray against a capsule around each bone (robust for skinned meshes).
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  const along = (bone, x, y, z) => bone.localToWorld(_b.set(x, y, z));
  function hitCapsules(ray) {
    const caps = [
      [J.hips, () => J.spine.getWorldPosition(_b), 0.17],
      [J.spine, () => J.neck.getWorldPosition(_b), 0.18],
      [J.neck, () => along(J.head, 0, 0.3, 0.02), 0.15],
    ];
    for (const side of SIDES) {
      caps.push(
        [J[side + 'sh'], () => J[side + 'el'].getWorldPosition(_b), 0.075],
        [J[side + 'el'], () => J[side + 'wr'].getWorldPosition(_b), 0.065],
        [J[side + 'wr'], () => along(J[side + 'wr'], 0, -0.17, 0), 0.065],
        [J[side + 'hip'], () => J[side + 'knee'].getWorldPosition(_b), 0.1],
        [J[side + 'knee'], () => J[side + 'ankle'].getWorldPosition(_b), 0.08],
        [J[side + 'ankle'], () => along(J[side + 'ankle'], 0, -0.06, 0.16), 0.07],
      );
    }
    return caps.some(([bone, end, radius]) => {
      bone.getWorldPosition(_a);
      return ray.distanceSqToSegment(_a, end()) < radius * radius;
    });
  }

  let hitCache = { t: 0, x: 0, y: 0, hit: false };
  function hitTest(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return false;
    const now = performance.now();
    if (now - hitCache.t < 100 && Math.abs(clientX - hitCache.x) < 5 && Math.abs(clientY - hitCache.y) < 5) return hitCache.hit;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = model ? hitCapsules(raycaster.ray) : raycaster.intersectObject(root, true).some((h) => h.object !== shadow && h.object.parent !== J.bottle);
    hitCache = { t: now, x: clientX, y: clientY, hit };
    return hit;
  }

  // Stops drawing while the character is off-screen (saves CPU / GPU / battery).
  let halted = false;
  function setPaused(p) {
    if (p === halted) return;
    halted = p;
    cancelAnimationFrame(raf);
    if (!halted) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function dispose() {
    cancelAnimationFrame(raf);
    clearTimeout(c.onceTimer);
    renderer.dispose();
  }

  return { setAction, play, setFacing, hitTest, dispose, setPaused, actions: Object.keys(ACTIONS) };
}

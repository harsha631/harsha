// Plays a rigged, animated 3D model (.glb / .gltf / .fbx) as the companion — for example one made from
// a photo with an image-to-3D tool (Meshy, Tripo, …) and animated with its animation library or
// with Mixamo (whose FBX downloads are named after the animation: "Walking.fbx", "Waving.fbx", …).
//
// Any number of files can be supplied: the one with meshes is the character, and every animation
// clip found in any file is matched to an app action by its clip name or file name (walk.glb,
// "Waving", "Thumbs Up", …). Actions without a clip fall back to a similar one, and ultimately idle.
// The controller exposes the same API as character3d.js.
//
// A model auto-rigged with the companion skeleton (bones named c_*, see the README) and no clips is
// animated by character3d.js instead, which gives it every action procedurally.
import * as THREE from './vendor/three/three.module.js';
import { GLTFLoader } from './vendor/three/addons/GLTFLoader.js';
import { FBXLoader } from './vendor/three/addons/FBXLoader.js';
import { RoomEnvironment } from './vendor/three/addons/RoomEnvironment.js';
import { createCharacter3D } from './character3d.js';

// Checked in this order, so more specific actions win (e.g. "thumbs up" before "up").
const KEYWORDS = [
  ['thumbsUp', ['thumb', 'like', 'approv', 'agree', 'nod']],
  ['drink', ['drink', 'sip']],
  ['holdBottle', ['bottle', 'hold', 'offer']],
  ['lookWatch', ['watch', 'check time']],
  ['scratchHead', ['scratch', 'thinking', 'think']],
  ['stretch', ['stretch', 'yawn']],
  ['wave', ['wave', 'waving', 'hello', 'greet']],
  ['cheer', ['cheer', 'celebrat', 'victory', 'jump', 'dance', 'happy']],
  ['dangle', ['dangle', 'hang']],
  ['fall', ['fall']],
  ['land', ['land']],
  ['lookFar', ['look', 'search', 'scan']],
  ['run', ['run', 'jog', 'sprint']],
  ['walk', ['walk']],
  ['idle', ['idle', 'breath']],
];

const FALLBACK = {
  walk: 'idle', run: 'walk', wave: 'idle', thumbsUp: 'wave', holdBottle: 'idle', drink: 'holdBottle',
  stretch: 'idle', lookFar: 'idle', cheer: 'thumbsUp', dangle: 'fall', fall: 'idle', land: 'idle',
  lookWatch: 'idle', scratchHead: 'idle',
};

const ONE_SHOT = new Set(['land']);
const BOTTLE_ACTIONS = new Set(['holdBottle', 'drink']);
const TARGET_HEIGHT = 1.78;

function matchAction(label) {
  const l = label.toLowerCase();
  for (const [action, words] of KEYWORDS) if (words.some((w) => l.includes(w))) return action;
  return null;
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

function makeBottle() {
  const g = new THREE.Group();
  const mat = (o) => new THREE.MeshStandardMaterial(o);
  const add = (geo, m, y) => { const mesh = new THREE.Mesh(geo, m); mesh.position.y = y; g.add(mesh); return mesh; };
  // A sports bottle that reads clearly on screen: tinted plastic, bright water, a label and a dark cap.
  add(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 24), mat({ color: 0x9fd6ff, transparent: true, opacity: 0.85, roughness: 0.15 }), 0);
  add(new THREE.CylinderGeometry(0.034, 0.034, 0.15, 24), mat({ color: 0x1e88e5, roughness: 0.2 }), -0.03);
  add(new THREE.CylinderGeometry(0.0395, 0.0395, 0.06, 24), mat({ color: 0xffffff, roughness: 0.6 }), 0.0);
  add(new THREE.CylinderGeometry(0.0398, 0.0398, 0.012, 24), mat({ color: 0x1565c0, roughness: 0.5 }), 0.0);
  add(new THREE.CylinderGeometry(0.03, 0.036, 0.025, 20), mat({ color: 0x9fd6ff, transparent: true, opacity: 0.85, roughness: 0.15 }), 0.122);
  add(new THREE.CylinderGeometry(0.026, 0.026, 0.035, 18), mat({ color: 0x263238, roughness: 0.5 }), 0.15);
  g.visible = false;
  return g;
}

// Keep clips "in place": the app moves the character itself, so drop any horizontal drift of the
// root / hips bones (vertical bob is kept).
function stripRootMotion(clip, rootNames) {
  for (const track of clip.tracks) {
    const [node, prop] = track.name.split('.');
    if (prop !== 'position' || !rootNames.has(node)) continue;
    const v = track.values;
    const x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) {
      v[i] = x0;
      v[i + 2] = z0;
    }
  }
}

async function parseFiles(files) {
  const gltfLoader = new GLTFLoader();
  const fbxLoader = new FBXLoader();
  const parsed = [];
  for (const f of files) {
    if (/\.fbx$/i.test(f.name)) {
      const group = fbxLoader.parse(f.data, '');
      parsed.push({ name: f.name, gltf: { scene: group, animations: group.animations } });
    } else {
      parsed.push({ name: f.name, gltf: await gltfLoader.parseAsync(f.data, '') });
    }
  }
  return parsed;
}

// A model rigged with the companion skeleton and without animation clips.
function findCompanionRig(parsed) {
  if (parsed.some((p) => p.gltf.animations.length)) return null;
  for (const { gltf } of parsed) {
    if (!gltf.scene.getObjectByName('c_hips')) continue;
    let info = null;
    gltf.scene.traverse((o) => { if (!info && o.userData && o.userData.companionRig) info = o.userData.companionRig; });
    if (info) return { scene: gltf.scene, info };
  }
  return null;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ files: { name: string, data: ArrayBuffer }[], preview?: boolean, onError?: (e: Error) => void }} opts
 */
export function createModelCharacter(canvas, { files, preview = false, onError } = {}) {
  // Loading is async, so hand back a controller that forwards once the right player exists.
  let inner = null;
  let disposed = false;
  const pending = { base: 'idle', facing: 'front' };
  parseFiles(files)
    .then((parsed) => {
      if (disposed) return;
      const rig = findCompanionRig(parsed);
      inner = rig ? createCharacter3D(canvas, { preview, rig }) : createClipPlayer(canvas, { parsed, preview, onError });
      inner.setAction(pending.base);
      inner.setFacing(pending.facing);
      if (pending.speed) inner.setSpeedFactor?.(pending.speed);
      if (pending.paused) inner.setPaused?.(true);
    })
    .catch((e) => {
      console.error('3D model failed to load:', e);
      onError?.(e);
    });
  return {
    setAction(name) { pending.base = name; inner?.setAction(name); },
    play(name, ms) { inner?.play(name, ms); },
    setFacing(dir) { pending.facing = dir; inner?.setFacing(dir); },
    hitTest(x, y) { return inner ? inner.hitTest(x, y) : false; },
    setPaused(p) { pending.paused = p; inner?.setPaused?.(p); },
    groundSpeed(name) { return inner && inner.groundSpeed ? inner.groundSpeed(name) : 0; },
    setSpeedFactor(f) { pending.speed = f; inner?.setSpeedFactor?.(f); },
    blink(seconds) { inner?.blink?.(seconds); },
    dispose() { disposed = true; inner?.dispose(); },
    get actions() { return inner ? inner.actions : []; },
  };
}

// ---------------------------------------------------------------------------
// Hand placement on top of the clips (for actions the model has no clip for)
// ---------------------------------------------------------------------------

// For each action: which clip plays underneath, and where the hands go. Targets are named spots
// worked out from the character's own bones every frame (see spots() below).
const OVERLAYS = {
  wave: { head: 'nod' },
  // the walk clip, with the head hanging and the shoulders slumped
  sadWalk: { clip: 'walk', head: 'down', body: 'slump' },
  holdBottle: { R: 'bottleUp', head: 'tiltToBottle' },
  drink: { R: 'mouth', head: 'tiltBack' },
  lookFar: { R: 'brow', head: 'scan' },
  stretch: { L: 'overheadL', R: 'overheadR', body: 'sway' },
  dangle: { L: 'tL', R: 'tR', legs: 'kick', body: 'swing' },
  fall: { L: 'outL', R: 'outR' },
  lookWatch: { L: 'watch', head: 'lookDown' },
  scratchHead: { R: 'backOfHead', head: 'tilt' },
};

// Wrist twist (radians, around the forearm) that turns the right hand thumb-up for holding.
const HOLD_TWIST = 1.54;
// Bottle position relative to the hand: how far along wrist→fingers, and how far behind the palm.
const HOLD_ALONG = 1.0, HOLD_BACK = 0, HOLD_SIDE = 0.05;
// Extra turn of the hand around the vertical axis (negative = towards the viewer's left).
const HOLD_YAW = 0;

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const ID = new THREE.Quaternion();

// Rotates a bone in world space by `q` (blended by weight w), keeping its parent untouched.
function rotateBoneWorld(bone, q, w = 1) {
  const delta = w >= 1 ? q : _q3.copy(ID).slerp(q, w);
  bone.getWorldQuaternion(_q1);
  bone.parent.getWorldQuaternion(_q2);
  bone.quaternion.copy(_q2.invert().multiply(delta.clone().multiply(_q1)));
  bone.updateMatrixWorld(true);
}

// Turns `bone` so that its child (currently at childPos) points at `target`.
function aimBone(bone, childPos, target, w) {
  const origin = bone.getWorldPosition(_v1);
  const from = _v2.subVectors(childPos, origin).normalize();
  const to = _v3.subVectors(target, origin).normalize();
  rotateBoneWorld(bone, new THREE.Quaternion().setFromUnitVectors(from, to), w);
}

// Two-bone IK in world space: shoulder→elbow→hand reaches `target`, elbow bends toward `pole`.
function reachWorld(arm, target, pole, w) {
  const { upper, lower, hand } = arm;
  const a = upper.getWorldPosition(new THREE.Vector3());
  const b = lower.getWorldPosition(new THREE.Vector3());
  const c = hand.getWorldPosition(new THREE.Vector3());
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  const d = target.clone().sub(a);
  const dist = Math.min(Math.max(d.length(), 0.02), l1 + l2 - 1e-3);
  const dir = d.normalize();
  const cosA = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = a.clone().addScaledVector(dir, cosA * l1).addScaledVector(p, sinA * l1);
  aimBone(upper, b, elbow, w);
  aimBone(lower, hand.getWorldPosition(new THREE.Vector3()), a.addScaledVector(dir, dist), w);
}

// ---------------------------------------------------------------------------
// Clip player
// ---------------------------------------------------------------------------

// Plays the animation clips that came with the model.
function createClipPlayer(canvas, { parsed, preview = false, onError } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral tone mapping keeps the texture's colours (ACES washes out navy and skin tones).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.72;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xfff3e6, 1.1);
  key.position.set(2.5, 4, 4);
  const rim = new THREE.DirectionalLight(0x9fc2ff, 0.5);
  rim.position.set(-3, 2.5, -3);
  scene.add(key, rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 1.2, 5);
  camera.lookAt(0, 1.2, 0);

  const root = new THREE.Group(); // turned for facing
  scene.add(root);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 0.38),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  scene.add(shadow);

  const bottle = makeBottle();
  const c = {
    ready: false, base: 'idle', action: null, clip: null, onceTimer: null,
    facing: 0, facingTarget: 0, demo: [], demoIndex: 0, nextDemo: 0,
    overlay: null, overlayName: null, overlayW: 0, actionStart: 0,
    look: { x: 0, y: 0 }, lookTarget: { x: 0, y: 0 }, nextLook: 0,
  };
  let mixer = null;
  const clips = {}; // action -> AnimationAction
  let syntheticIdle = false;
  let model = null;
  let B = null; // named bones
  const speeds = {}; // action -> ground speed in world units (metres) per second
  const pingPong = new Set(); // actions whose clip plays back and forth
  let blink = null; // { materials, open, closed } once the eyelid texture is ready
  let nextBlink = 3, blinkUntil = 0;
  let speedFactor = 1;
  const allBones = [];
  let capsules = [];
  let raf = 0;
  let width = 0, height = 0;
  let last = performance.now();
  let clock = 0;

  function hasArms() {
    return !!(B && B.head && B.L.upper && B.L.lower && B.L.hand && B.R.upper && B.R.lower && B.R.hand);
  }

  // ---- loading ----
  (async () => {
    // The character is the file with the most mesh vertices.
    const vertexCount = (obj) => {
      let n = 0;
      obj.traverse((o) => { if (o.isMesh) n += o.geometry.attributes.position.count; });
      return n;
    };
    parsed.sort((a, b) => vertexCount(b.gltf.scene) - vertexCount(a.gltf.scene));
    const main = parsed[0];
    if (!main || !vertexCount(main.gltf.scene)) throw new Error('No 3D model (meshes) found in the files.');
    model = main.gltf.scene;

    const fixed = new Set();
    model.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false; // skinned bounds don't follow the animation
        for (const m of [].concat(o.material)) if (fixMaterial(m)) fixed.add(m);
      }
    });
    // Those exports also tend to have pale, greyish textures: give them back some colour.
    for (const m of fixed) gradeTexture(m);

    // Bones that can carry root motion: the top-level bone(s) and their first children.
    const rootNames = new Set();
    model.traverse((o) => {
      if (o.isBone && !(o.parent && o.parent.isBone)) {
        rootNames.add(o.name);
        o.children.forEach((ch) => ch.isBone && rootNames.add(ch.name));
      }
    });

    // Scale to a standard height, feet on the ground, centred.
    const holder = new THREE.Group();
    holder.add(model);
    root.add(holder);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const s = TARGET_HEIGHT / (size.y || 1);
    holder.scale.setScalar(s);
    const center = box.getCenter(new THREE.Vector3());
    holder.position.set(-center.x * s, -box.min.y * s, -center.z * s);

    // Match every clip in every file to an action.
    mixer = new THREE.AnimationMixer(model);
    let restClip = null;
    const unmatched = [];
    for (const { name, gltf } of parsed) {
      for (const clip of gltf.animations) {
        stripRootMotion(clip, rootNames);
        // A single-frame clip is a rest pose (Meshy exports one as "…|baselayer").
        if (clip.duration < 0.1) { restClip = restClip || clip; continue; }
        if (SKIP_CLIP.test(clip.name)) continue;
        const fileLabel = name.replace(/\.(glb|gltf|fbx)$/i, '');
        const action = matchAction(clip.name) || matchAction(fileLabel);
        if (action && !clips[action]) clips[action] = mixer.clipAction(clip);
        else if (!action) unmatched.push(clip);
      }
    }
    // No idle clip: stand in the rest pose and add breathing / glances ourselves.
    if (!clips.idle && restClip) {
      clips.idle = mixer.clipAction(restClip);
      syntheticIdle = true;
    } else if (!clips.idle && unmatched.length) {
      clips.idle = mixer.clipAction(unmatched[0]);
    }

    B = findBones(model);
    model.traverse((o) => { if (o.isBone) allBones.push(o); });

    // How fast the feet push the ground in the walk/run clips, so the app can move the character
    // across the screen at exactly that speed (no sliding feet).
    for (const name of ['walk', 'run']) if (clips[name]) speeds[name] = measureGroundSpeed(model, clips[name].getClip(), B);
    setSpeedFactor(speedFactor);

    // No raised-hand wave: greet with a nod instead (the agree gesture stays).
    delete clips.wave;

    // Water bottle: placed in world space every frame (see placeBottle).
    if (B.R.hand && B.R.lower) scene.add(bottle);

    capsules = buildCapsules(model);

    // Blinking: paint closed eyelids onto a copy of the texture (done once, in the idle pose).
    if (clips.idle && B.head) {
      clips.idle.reset().play();
      mixer.update(0);
      root.updateMatrixWorld(true);
      try { blink = buildBlink(model, B, s); } catch (e) { console.warn('blink setup skipped:', e); }
      clips.idle.stop();
    }

    c.ready = true;
    c.demo = [...new Set([...Object.keys(clips), ...Object.keys(OVERLAYS).filter((a) => !clips[a] && hasArms())])]
      .filter((a) => !['fall', 'dangle'].includes(a));
    startAction(c.base, true);
  })().catch((e) => {
    console.error('3D model failed to load:', e);
    onError?.(e);
  });

  // ---- actions ----
  function resolve(name) {
    let n = name;
    for (let i = 0; i < 6 && n && !clips[n]; i++) n = FALLBACK[n];
    return clips[n] ? n : clips.idle ? 'idle' : Object.keys(clips)[0];
  }

  function startAction(name, instant = false) {
    if (!c.ready) return;
    // An action without its own clip can still be posed by placing the hands over idle.
    const overlay = !clips[name] && OVERLAYS[name] && hasArms() ? OVERLAYS[name] : null;
    if (overlay) { c.overlay = overlay; c.overlayName = name; c.actionStart = clock; } else { c.overlay = null; }
    const target = overlay ? resolve(overlay.clip || 'idle') : resolve(name);
    bottle.visible = BOTTLE_ACTIONS.has(name) && !!bottle.parent;
    c.action = name;
    if (clips.walk) clips.walk.timeScale = speedFactor * (name === 'sadWalk' ? SAD_SLOWDOWN : 1);
    if (!target || target === c.clip) return;
    const next = clips[target];
    const prev = c.clip && clips[c.clip];
    next.reset();
    next.setLoop(ONE_SHOT.has(target) ? THREE.LoopOnce : pingPong.has(target) ? THREE.LoopPingPong : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = true;
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (prev && !instant) prev.crossFadeTo(next, 0.35, false);
    else if (prev) prev.stop();
    c.clip = target;
  }

  function setAction(name) {
    clearTimeout(c.onceTimer);
    c.base = name;
    startAction(name);
  }

  function play(name, ms = 1800) {
    clearTimeout(c.onceTimer);
    startAction(name);
    c.onceTimer = setTimeout(() => startAction(c.base), ms);
  }

  function setFacing(dir) {
    c.facingTarget = dir === 'right' ? SIDE_ON : dir === 'left' ? -SIDE_ON : 0;
  }

  // Ground speed of a walk/run in screen pixels per second (0 if unknown).
  function groundSpeed(name) {
    const v = speeds[name === 'sadWalk' ? 'walk' : name];
    if (!v || !height) return 0;
    const visible = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const slow = name === 'run' ? RUN_SLOWDOWN : name === 'sadWalk' ? SAD_SLOWDOWN : 1;
    return (speeds[name === 'sadWalk' ? 'walk' : name] || 0) * speedFactor * slow * (height / visible);
  }

  // Closes the eyes now, for `seconds` (a normal blink by default).
  function blinkNow(seconds = 0.13) {
    blinkUntil = clock + seconds;
  }

  // Plays walk/run faster or slower (the ground speed follows).
  function setSpeedFactor(f) {
    speedFactor = Math.min(1.8, Math.max(0.5, f || 1));
    if (clips.walk) clips.walk.timeScale = speedFactor * (c.action === 'sadWalk' ? SAD_SLOWDOWN : 1);
    if (clips.run) clips.run.timeScale = speedFactor * RUN_SLOWDOWN;
  }

  // ---- procedural layer: idle life, hand placement, head motion ----
  const up = new THREE.Vector3(0, 1, 0);
  function frameAxes() {
    const yaw = root.rotation.y;
    return {
      fwd: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)),
      left: new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), // the character's left
    };
  }

  function spots() {
    const { fwd, left } = frameAxes();
    const H = B.head.getWorldPosition(new THREE.Vector3());
    const sL = B.L.upper.getWorldPosition(new THREE.Vector3());
    const sR = B.R.upper.getWorldPosition(new THREE.Vector3());
    const chest = (B.chest || B.neck || B.head).getWorldPosition(new THREE.Vector3());
    const at = (p, u, f, l) => p.clone().addScaledVector(up, u).addScaledVector(fwd, f).addScaledVector(left, l);
    return {
      mouth: at(H, 0.05, 0.17, -0.01),
      brow: at(H, 0.15, 0.16, -0.01),
      backOfHead: at(H, 0.17, -0.03, -0.07),
      bottleUp: at(sR, -0.12, 0.3, -0.12),
      overheadL: at(sL, 0.42, 0.1, 0.0),
      overheadR: at(sR, 0.42, 0.1, 0.0),
      // arms straight out to the sides (T-pose): past arm's reach so they stay straight
      tL: at(sL, 0.02, 0, 0.9),
      tR: at(sR, 0.02, 0, -0.9),
      outL: at(sL, 0.08, 0.05, 0.55),
      outR: at(sR, 0.08, 0.05, -0.55),
      watch: at(chest, -0.12, 0.33, 0.06),
      fwd, left,
    };
  }

  function applyProcedural(dt) {
    if (!B) return;
    // Wandering gaze, shared by idle life and the overlays.
    if (clock > c.nextLook) {
      c.lookTarget = Math.random() < 0.4 ? { x: 0, y: 0 } : { x: (Math.random() - 0.5) * 1.2, y: (Math.random() - 0.5) * 0.5 };
      c.nextLook = clock + 1.5 + Math.random() * 3;
    }
    const kl = 1 - Math.exp(-dt * 5);
    c.look.x += (c.lookTarget.x - c.look.x) * kl;
    c.look.y += (c.lookTarget.y - c.look.y) * kl;

    const { fwd, left } = frameAxes();

    // Idle life when the model has no idle clip of its own.
    if (syntheticIdle && c.clip === 'idle') {
      if (B.chest) rotateBoneWorld(B.chest, new THREE.Quaternion().setFromAxisAngle(left, Math.sin(clock * 1.8) * 0.025));
      if (B.hips) rotateBoneWorld(B.hips, new THREE.Quaternion().setFromAxisAngle(fwd, Math.sin(clock * 0.55) * 0.02));
      if (!c.overlay && B.head) {
        rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(up, c.look.x * 0.45));
        rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(left, -c.look.y * 0.2));
      }
    }

    // Hand placement, faded in and out.
    const target = c.overlay ? 1 : 0;
    c.overlayW += (target - c.overlayW) * (1 - Math.exp(-dt * (target ? 8 : 11)));
    const ov = c.overlay || (c.overlayW > 0.01 ? OVERLAYS[c.overlayName] : null);
    if (!ov || c.overlayW < 0.01) return;
    const w = c.overlayW;
    const S = spots();
    const t = clock - c.actionStart;
    const down = up.clone().negate();
    c.cup = null;
    if (ov === OVERLAYS.drink && B.head) {
      // same tilt the head gets below, so the lips are where the head will be
      const tilt = new THREE.Quaternion().setFromAxisAngle(S.left, -0.3 + Math.sin(clock * 7) * 0.04);
      const lips = B.head.getWorldPosition(new THREE.Vector3())
        .add(up.clone().multiplyScalar(0.005).addScaledVector(S.fwd, 0.15).applyQuaternion(tilt));
      // tipped up and out to his right, so the face stays visible from the front
      const away = S.fwd.clone().multiplyScalar(0.55).addScaledVector(up, 0.55).addScaledVector(S.left, -0.62).normalize();
      c.cup = { center: lips.addScaledVector(away, 0.16), capDir: away.clone().negate(), w };
      // he grips the far half of the bottle; the wrist sits below and outside the grip
      S.mouth = c.cup.center.clone().addScaledVector(away, 0.03).addScaledVector(S.left, -0.06).addScaledVector(up, -0.06);
    }
    const poleFor = (side) => S.left.clone().multiplyScalar(side === 'L' ? 1 : -1).add(down).addScaledVector(S.fwd, -0.3);
    for (const side of ['L', 'R']) {
      const spot = ov[side];
      if (!spot) continue;
      const p = S[spot].clone();
      if (ov.body === 'sway') p.addScaledVector(S.left, Math.sin(clock * 1.4) * 0.12);
      if (spot === 'backOfHead') p.addScaledVector(up, Math.sin(clock * 14) * 0.012);
      if (spot === 'bottleUp') p.addScaledVector(up, Math.sin(clock * 2.2) * 0.012);
      // swing mostly outwards (towards his right) so the hand never crosses over the head
      if (spot.startsWith('out')) p.addScaledVector(up, Math.sin(clock * 14 + (side === 'L' ? 0 : 1.5)) * 0.08);
      const sideOut = S.left.clone().multiplyScalar(side === 'L' ? 1 : -1);
      // arms overhead: elbows point outwards and a little back, so they bend naturally
      const pole = spot.startsWith('overhead') ? sideOut.addScaledVector(S.fwd, -0.4)
        : spot.startsWith('out') || spot === 'tL' || spot === 'tR' ? S.fwd.clone().multiplyScalar(-1).addScaledVector(down, 0.3)
        : poleFor(side);
      reachWorld(B[side], p, pole, w);
      // holding the bottle: turn the hand thumb-up so the palm faces the bottle
      if (spot === 'bottleUp' && B[side].hand) {
        const fore = B[side].hand.getWorldPosition(new THREE.Vector3()).sub(B[side].lower.getWorldPosition(new THREE.Vector3())).normalize();
        rotateBoneWorld(B[side].hand, new THREE.Quaternion().setFromAxisAngle(fore, HOLD_TWIST), w);
        // turned outwards (towards the viewer's left)
        rotateBoneWorld(B[side].hand, new THREE.Quaternion().setFromAxisAngle(up, HOLD_YAW), w);
      }
      // T-pose: keep the wrists straight so the hands line up with the arms
      if ((spot === 'tL' || spot === 'tR') && B[side].hand) {
        B[side].hand.quaternion.slerp(new THREE.Quaternion(), w);
        B[side].hand.updateMatrixWorld(true);
      }
    }
    if (B.head) {
      if (ov.head === 'tiltBack') rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(S.left, -0.3 + Math.sin(clock * 7) * 0.04), w);
      if (ov.head === 'scan') rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(up, Math.sin(t * 0.6) * 0.5), w);
      if (ov.head === 'lookDown') rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(S.left, 0.35).multiply(new THREE.Quaternion().setFromAxisAngle(up, 0.3)), w);
      if (ov.head === 'tiltToBottle') rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(S.fwd, 0.1), w);
      if (ov.head === 'down') rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(S.left, 0.42), w);
      if (ov.head === 'nod') rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(S.left, 0.04 + Math.sin(t * 7) * 0.12), w);
      if (ov.head === 'tilt') rotateBoneWorld(B.head, new THREE.Quaternion().setFromAxisAngle(S.fwd, 0.14), w);
    }
    if (ov.body === 'slump' && B.chest) rotateBoneWorld(B.chest, new THREE.Quaternion().setFromAxisAngle(S.left, 0.2), w);
    if (ov.body === 'sway' && B.chest) rotateBoneWorld(B.chest, new THREE.Quaternion().setFromAxisAngle(S.fwd, -Math.sin(clock * 1.4) * 0.12), w);
    // lifted up: the body swings a little and the legs dangle and kick
    if (ov.body === 'swing' && B.hips) rotateBoneWorld(B.hips, new THREE.Quaternion().setFromAxisAngle(S.fwd, Math.sin(clock * 2.4) * 0.12), w);
    if (ov.legs === 'kick') {
      for (const [side, phase] of [['L', 0], ['R', Math.PI]]) {
        const leg = B[side];
        const s = side === 'L' ? 1 : -1;
        const swing = Math.sin(clock * 6 + phase);
        // thighs pedal forward/back and scissor a little sideways; knees bend a lot
        if (leg.upLeg) {
          rotateBoneWorld(leg.upLeg, new THREE.Quaternion().setFromAxisAngle(S.left, -0.35 - swing * 0.35), w);
          rotateBoneWorld(leg.upLeg, new THREE.Quaternion().setFromAxisAngle(S.fwd, s * (0.06 + swing * 0.1)), w);
        }
        if (leg.leg) rotateBoneWorld(leg.leg, new THREE.Quaternion().setFromAxisAngle(S.left, 0.75 + swing * 0.45), w);
      }
    }
  }

  // Puts the bottle in the right hand: upright when holding, cap-to-lips when drinking.
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  function placeBottle() {
    if (!bottle.visible || !B) return;
    const wrist = B.R.hand.getWorldPosition(new THREE.Vector3());
    const elbow = B.R.lower.getWorldPosition(new THREE.Vector3());
    const grip = wrist.clone().addScaledVector(wrist.clone().sub(elbow).normalize(), 0.07);
    if (c.action === 'drink' && c.cup) {
      bottle.position.copy(grip).lerp(c.cup.center, c.cup.w);
      bottle.quaternion.setFromUnitVectors(Y_AXIS, c.cup.capDir);
    } else {
      // seen from the front the hand covers the middle of the bottle, which sits right behind the palm
      const { fwd, left } = frameAxes();
      const back = HOLD_BACK;
      bottle.position.copy(wrist).lerp(grip, HOLD_ALONG).addScaledVector(Y_AXIS, -0.005).addScaledVector(fwd, -back)
        .addScaledVector(left, HOLD_SIDE);
      bottle.quaternion.identity();
    }
  }

  // ---- render loop ----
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

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    resize();
    if (!width) return;

    if (preview && c.ready && clock > c.nextDemo && c.demo.length) {
      const name = c.demo[c.demoIndex++ % c.demo.length];
      setAction(name);
      c.facingTarget = name === 'walk' ? SIDE_ON : name === 'run' ? -SIDE_ON : 0;
      c.nextDemo = clock + 2.8;
    }

    c.facing += (c.facingTarget - c.facing) * (1 - Math.exp(-dt * 8));
    root.rotation.y = c.facing;
    // no ground shadow while he's up in the air
    const airborne = c.action === 'dangle' || c.action === 'fall';
    shadow.material.opacity += ((airborne ? 0 : 1) - shadow.material.opacity) * (1 - Math.exp(-dt * 10));
    let saved = null;
    if (mixer) {
      mixer.update(dt);
      root.updateMatrixWorld(true);
      // The mixer only rewrites bones whose animated value changed, so procedural tweaks must be
      // undone after drawing or they would pile up frame after frame.
      saved = allBones.map((b) => b.quaternion.clone());
      applyProcedural(dt);
      placeBottle();
    }
    if (blink) {
      if (clock > nextBlink) {
        blinkUntil = clock + 0.13;
        // now and then a quick double blink
        nextBlink = clock + (Math.random() < 0.15 ? 0.35 : 2.5 + Math.random() * 3.5);
      }
      const closed = clock < blinkUntil || c.action === 'drink';
      for (const m of blink.materials) {
        const want = closed ? blink.closed : blink.open.get(m);
        if (m.map !== want.map) {
          m.map = want.map;
          if (m.emissiveMap) m.emissiveMap = want.emissiveMap;
          m.needsUpdate = true;
        }
      }
    }
    renderer.render(scene, camera);
    if (saved) allBones.forEach((b, i) => b.quaternion.copy(saved[i]));
  }
  raf = requestAnimationFrame(frame);

  // ---- hit testing: a capsule around each bone (follows any pose, cheap) ----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  let cache = { t: 0, x: 0, y: 0, hit: false };
  function hitTest(clientX, clientY) {
    if (!model || !capsules.length) return false;
    const r = canvas.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return false;
    const now = performance.now();
    if (now - cache.t < 100 && Math.abs(clientX - cache.x) < 5 && Math.abs(clientY - cache.y) < 5) return cache.hit;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = capsules.some(({ a, b, end, radius }) => {
      a.getWorldPosition(pa);
      if (b) b.getWorldPosition(pb);
      else pb.copy(pa).add(end());
      return raycaster.ray.distanceSqToSegment(pa, pb) < radius * radius;
    });
    cache = { t: now, x: clientX, y: clientY, hit };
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
    pmrem.dispose();
  }

  return {
    setAction, play, setFacing, hitTest, dispose, groundSpeed, setSpeedFactor, blink: blinkNow, setPaused,
    get actions() { return [...new Set([...Object.keys(clips), ...(hasArms() ? Object.keys(OVERLAYS) : [])])]; },
  };
}

// Turn for walking/running: almost a full profile, with a hint of the face.
const SIDE_ON = 1.42;
// Library runs are sprints; a desktop buddy reads better jogging (the ground speed follows).
const RUN_SLOWDOWN = 0.75;
// Walking away sadly is a slow shuffle.
const SAD_SLOWDOWN = 0.7;

// Average speed at which a planted foot slides backwards in an in-place walk/run clip, i.e. the
// speed the character would move over the ground. Uses a scratch mixer; world units per second.
function measureGroundSpeed(model, clip, B) {
  const feet = [B.L.foot, B.R.foot].filter(Boolean);
  if (!feet.length) return 0;
  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(clip);
  action.play();
  const N = 120, dt = clip.duration / N;
  const samples = feet.map(() => []);
  const p = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    mixer.setTime(i * dt);
    model.updateMatrixWorld(true);
    feet.forEach((f, k) => { f.getWorldPosition(p); samples[k].push([p.y, p.z]); });
  }
  const speeds = [];
  for (const s of samples) {
    const minY = Math.min(...s.map((q) => q[0]));
    for (let i = 1; i < s.length; i++) {
      // planted: close to its lowest point, and moving backwards (towards -z)
      if (s[i][0] < minY + 0.03 && s[i - 1][0] < minY + 0.03 && s[i][1] < s[i - 1][1]) speeds.push((s[i - 1][1] - s[i][1]) / dt);
    }
  }
  action.stop();
  mixer.uncacheRoot(model);
  if (!speeds.length) return 0;
  speeds.sort((a, b) => a - b);
  return speeds[Math.floor(speeds.length / 2)];
}

// Image-to-3D exports often come out washed out: fully metallic, glowing with the colour texture
// and with doubled specular shine. Turn that into a matte, mostly self-coloured material that keeps
// the texture's own colours and still takes some light.
function fixMaterial(m) {
  if (!m) return false;
  const washedOut = (m.metalness > 0.5 && !m.metalnessMap) || (m.emissiveMap && m.emissive && m.emissive.r > 0.5);
  if (m.metalness > 0.5 && !m.metalnessMap) m.metalness = 0;
  if (m.roughness !== undefined && !m.roughnessMap) m.roughness = Math.max(m.roughness, 0.85);
  if (m.emissiveMap && m.emissive && m.emissive.r > 0.5) m.emissiveIntensity = 0.25;
  if (m.specularColor && m.specularColor.r > 1) m.specularColor.setScalar(0.25);
  if ('specularIntensity' in m) m.specularIntensity = Math.min(m.specularIntensity, 0.5);
  m.envMapIntensity = 0.3;
  m.needsUpdate = true;
  return washedOut;
}

// Boosts saturation and warmth of a material's colour texture (used for washed-out exports).
function gradeTexture(m) {
  const src = m.map;
  const image = src && src.image;
  if (!image || !image.width) return;
  const cv = document.createElement('canvas');
  cv.width = image.width;
  cv.height = image.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const data = g.getImageData(0, 0, cv.width, cv.height);
  const d = data.data;
  const SAT = 1.35, WARM_R = 1.04, WARM_B = 0.93;
  const SKIN_TONE = 0.94; // skin a little deeper than the export
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gr = d[i + 1], b = d[i + 2];
    const l = 0.299 * r + 0.587 * gr + 0.114 * b;
    // skin: warm, light, orange-ish pixels (not the red plaid lines, white cloth or dark hair)
    const skin = r > 90 && r > gr && gr > b && r - b > 30 && gr / r > 0.55 && gr / r < 0.92;
    const k = skin ? SKIN_TONE : 1;
    d[i] = Math.min(255, Math.max(0, (l + (r - l) * SAT) * WARM_R * k));
    d[i + 1] = Math.min(255, Math.max(0, (l + (gr - l) * SAT) * k * (skin ? 0.97 : 1)));
    d[i + 2] = Math.min(255, Math.max(0, (l + (b - l) * SAT) * WARM_B * k * (skin ? 0.93 : 1)));
  }
  g.putImageData(data, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  for (const k of ['flipY', 'colorSpace', 'wrapS', 'wrapT', 'channel', 'anisotropy', 'minFilter', 'magFilter']) tex[k] = src[k];
  m.map = tex;
  if (m.emissiveMap) m.emissiveMap = tex;
  m.needsUpdate = true;
}

// Eye centres relative to the head bone (metres, rest pose, character facing +z), measured on a
// Meshy humanoid: x is the character's left, y is up. Ellipse radii describe the eye opening.
const EYES = [
  { x: 0.034, y: 0.075 },
  { x: -0.036, y: 0.08 },
];
const EYE_RX = 0.017, EYE_RY = 0.008;

// Paints closed eyelids into a copy of the colour texture where the eyes are, and returns both
// texture sets so the player can swap them for a blink.
function buildBlink(model, B, scale) {
  let mesh = null;
  model.traverse((o) => { if (!mesh && o.isMesh && o.material && o.material.map) mesh = o; });
  if (!mesh) return null;
  const mat = mesh.material;
  const image = mat.map.image;
  const W = image.width, H = image.height;
  if (!W || !H) return null;

  // A static copy of the triangles around the face, in the current pose (cheap to raycast).
  const head = B.head.getWorldPosition(new THREE.Vector3());
  const geo = mesh.geometry;
  const idx = geo.index ? geo.index.array : null;
  const triCount = idx ? idx.length / 3 : geo.attributes.position.count / 3;
  const uvAttr = geo.attributes.uv;
  const vtx = (i, out) => mesh.localToWorld(mesh.getVertexPosition(i, out));
  const P = [], U = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const near = (v) => Math.abs(v.x - head.x) < 0.12 * scale && v.y > head.y - 0.02 * scale && v.y < head.y + 0.16 * scale && v.z > head.z;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
    vtx(i0, a); if (!near(a)) continue;
    vtx(i1, b); vtx(i2, c);
    P.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    U.push(uvAttr.getX(i0), uvAttr.getY(i0), uvAttr.getX(i1), uvAttr.getY(i1), uvAttr.getX(i2), uvAttr.getY(i2));
  }
  if (!P.length) return null;
  const faceGeo = new THREE.BufferGeometry();
  faceGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  faceGeo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  const face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const pixels = g.getImageData(0, 0, W, H).data;
  const flipY = mat.map.flipY;
  const texel = (uv) => [Math.min(W - 1, Math.max(0, Math.floor(uv.x * W))), Math.min(H - 1, Math.max(0, Math.floor((flipY ? 1 - uv.y : uv.y) * H)))];
  const colorAt = ([x, y]) => { const k = (y * W + x) * 4; return [pixels[k], pixels[k + 1], pixels[k + 2]]; };

  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3(0, 0, -1);
  const hitUV = (x, y) => {
    ray.set(new THREE.Vector3(head.x + x * scale, head.y + y * scale, head.z + 0.5), dir);
    const h = ray.intersectObject(face, false)[0];
    return h && h.uv ? h.uv : null;
  };

  const rx = EYE_RX, ry = EYE_RY;
  const step = 0.0006;
  for (const eye of EYES) {
    // skin tone: the light pixels in a ring just around the eye
    const ring = [];
    for (let k = 0; k < 48; k++) {
      const ang = (k / 48) * Math.PI * 2;
      for (const f of [1.25, 1.45]) {
        const uv = hitUV(eye.x + Math.cos(ang) * rx * f, eye.y + Math.sin(ang) * ry * f * 1.6);
        if (!uv) continue;
        const col = colorAt(texel(uv));
        const lum = 0.3 * col[0] + 0.59 * col[1] + 0.11 * col[2];
        if (lum > 90 && col[0] > col[2]) ring.push(col);
      }
    }
    if (ring.length < 6) continue;
    ring.sort((p1, p2) => (p1[0] + p1[1] + p1[2]) - (p2[0] + p2[1] + p2[2]));
    const mid = ring.slice(Math.floor(ring.length * 0.25), Math.ceil(ring.length * 0.85));
    const skin = [0, 1, 2].map((ch) => mid.reduce((acc, col) => acc + col[ch], 0) / mid.length);

    // paint the closed lid, sampling the eye densely so every texel under it is covered
    let prev = null;
    for (let y = -ry * 1.15; y <= ry * 1.15; y += step) {
      for (let x = -rx * 1.15; x <= rx * 1.15; x += step) {
        const u = x / rx, v = y / ry;
        const d = u * u + v * v;
        if (d > 1.3) continue;
        const uv = hitUV(eye.x + x, eye.y + y);
        if (!uv) continue;
        const [tx, ty] = texel(uv);
        // brush covers the gap to the neighbouring sample
        const size = prev ? Math.max(3, Math.min(14, Math.ceil(Math.hypot(tx - prev[0], ty - prev[1]) * 1.6))) : 6;
        prev = [tx, ty];
        let col;
        const lash = Math.abs(v + 0.15 - u * u * 0.25) < 0.16 && Math.abs(u) < 0.95;
        if (lash) col = [42, 30, 26];
        else {
          // lid: skin, a touch darker towards the lash line, feathered at the edge
          const shade = v < 0 ? 0.9 + 0.1 * (1 + v) : 0.97;
          col = skin.map((ch) => ch * shade);
        }
        const alpha = d > 1 ? Math.max(0, (1.3 - d) / 0.3) : 1;
        g.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${alpha.toFixed(2)})`;
        g.fillRect(tx - size / 2, ty - size / 2, size, size);
      }
    }
  }
  faceGeo.dispose();

  const closedTex = new THREE.CanvasTexture(cv);
  closedTex.flipY = mat.map.flipY;
  closedTex.colorSpace = mat.map.colorSpace;
  closedTex.wrapS = mat.map.wrapS;
  closedTex.wrapT = mat.map.wrapT;
  closedTex.channel = mat.map.channel;
  closedTex.anisotropy = mat.map.anisotropy;
  const materials = [].concat(mesh.material);
  const open = new Map(materials.map((m) => [m, { map: m.map, emissiveMap: m.emissiveMap }]));
  return { materials, open, closed: { map: closedTex, emissiveMap: closedTex } };
}

// Clips that would look wrong on a desktop pet (turning on the spot, falling over, getting up…).
const SKIP_CLIP = /turn|stand.?up|behit|fly.?up|stomp|carry|death|die/i;

// Finds the main bones of a humanoid rig by name (Mixamo, Meshy, Tripo, …).
function findBones(model) {
  const bones = [];
  model.traverse((o) => { if (o.isBone) bones.push(o); });
  const clean = (b) => b.name.toLowerCase().replace(/^mixamorig[:_]?/, '').replace(/[^a-z0-9]/g, '');
  const find = (re, not) => bones.find((b) => re.test(clean(b)) && !(not && not.test(clean(b))));
  const side = (s) => {
    const p = s === 'L' ? '(left|l)' : '(right|r)';
    return {
      upper: find(new RegExp(`^${p}(up(per)?arm|arm)$|^(up(per)?arm|arm)${p}$`)),
      lower: find(new RegExp(`^${p}(fore|low(er)?)arm$|^(fore|low(er)?)arm${p}$`)),
      hand: find(new RegExp(`^${p}hand$|^hand${p}$`)),
      foot: find(new RegExp(`^${p}foot$|^foot${p}$`)),
      upLeg: find(new RegExp(`^${p}(up(per)?leg|thigh)$|^(up(per)?leg|thigh)${p}$`)),
      leg: find(new RegExp(`^${p}(leg|lowerleg|calf|shin)$|^(leg|lowerleg|calf|shin)${p}$`)),
    };
  };
  const spines = bones.filter((b) => /^spine\d*$|^chest$|^upperchest$/.test(clean(b)));
  return {
    hips: find(/^(hips|pelvis)$/),
    chest: spines[spines.length - 1] || null,
    neck: find(/^neck\d*$/),
    head: find(/^head$/),
    L: side('L'),
    R: side('R'),
  };
}

// A capsule around each bone segment, sized by body part, for click detection.
function buildCapsules(model) {
  const caps = [];
  const radiusFor = (name) => {
    const n = name.toLowerCase();
    if (/hips|pelvis|spine|chest/.test(n)) return 0.16;
    if (/neck/.test(n)) return 0.08;
    if (/head/.test(n)) return 0.14;
    if (/upleg|thigh|upperleg/.test(n)) return 0.1;
    if (/leg|calf|shin|knee/.test(n)) return 0.08;
    if (/foot|toe|ankle/.test(n)) return 0.065;
    if (/hand|finger|thumb/.test(n)) return 0.06;
    return 0.07;
  };
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!o.isBone || !o.parent || !o.parent.isBone) return;
    caps.push({ a: o.parent, b: o, radius: radiusFor(o.parent.name) });
  });
  // the skull above the head bone, and the hands past the wrist
  model.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name.toLowerCase();
    if (/head$/.test(n) && !/top|end|front/.test(n)) caps.push({ a: o, end: () => new THREE.Vector3(0, 0.24, 0), radius: 0.14 });
  });
  return caps;
}

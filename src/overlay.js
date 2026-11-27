const pet = document.getElementById('pet');
const sprite = document.getElementById('sprite');
const bubble = document.getElementById('bubble');

let cfg = { character: 'sakura', name: 'Friend', scale: 1, walkSpeed: 70, avatar: null, stats: {} };

// Position: x = left edge in px, y = height above the ground (bottom of the screen).
const S = { mode: 'wait', x: -400, y: 0, vy: 0, targetX: 200, idleUntil: 0, facing: 'right' };

// "Only show up for reminders": he waits off-screen, walks in for a reminder and leaves afterwards.
const visitOnly = () => cfg.onlyReminders !== false;

const W = () => window.innerWidth;
const petW = () => pet.offsetWidth;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------------------------------------------------------------------------
// Pose / class helpers
// ---------------------------------------------------------------------------

// Images for the current character, when it is drawn from pictures instead of SVG.
let art = null;
// Controller for the animated 3D character (character3d.js), when that one is selected.
let char3d = null;
// Controller for a video character (videochar.js), when one is selected.
let vid = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const POSES = ['idle', 'walk', 'remind', 'hold', 'stretch', 'wave', 'celebrate', 'dragging', 'left', 'right'];

function setPose(...poses) {
  POSES.forEach((p) => pet.classList.toggle(p, poses.includes(p)));
  if (char3d) {
    const has = (p) => poses.includes(p);
    char3d.setAction(
      has('dragging') ? 'dangle'
        : has('celebrate') ? (has('hold') ? 'drink' : 'cheer')
        : has('hold') ? 'holdBottle'
        : has('stretch') ? 'stretch'
        : has('walk') ? (S.running ? 'run' : S.sad && char3d.actions?.includes('sadWalk') ? 'sadWalk' : 'walk')
        : 'idle'
    );
    char3d.setFacing(has('walk') ? S.facing : 'front');
  }
  if (art) {
    const img = sprite.querySelector('img');
    const src = poses.includes('hold') && art.hold ? art.hold
      : poses.includes('celebrate') && art.celebrate ? art.celebrate
      : poses.includes('walk') && art.walk ? art.walk
      : art.idle;
    if (img && img.getAttribute('src') !== src) img.setAttribute('src', src);
  }
}

function flash(pose, ms) {
  if (char3d && pose === 'wave') char3d.play('wave', ms + 800);
  pet.classList.add(pose);
  setTimeout(() => pet.classList.remove(pose), ms);
}

// ---------------------------------------------------------------------------
// Speech bubble
// ---------------------------------------------------------------------------

let bubbleTimer;

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function say(lines, { buttons = [], ms = 0, burst = false } = {}) {
  clearTimeout(bubbleTimer);
  bubble.innerHTML = `<div class="say${burst ? ' burst' : ''}">${[].concat(lines).map(esc).join('<br>')}</div>`;
  if (buttons.length) {
    const row = document.createElement('div');
    row.className = 'buttons';
    buttons.forEach(({ label, onClick, primary }) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (primary) b.className = 'primary';
      b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
      row.appendChild(b);
    });
    bubble.appendChild(row);
  }
  bubble.style.setProperty('--nudge', '0px');
  bubble.classList.add('show');
  requestAnimationFrame(keepBubbleOnScreen);
  if (ms) bubbleTimer = setTimeout(hush, ms);
}

function hush() {
  clearTimeout(bubbleTimer);
  bubble.classList.remove('show');
}

function keepBubbleOnScreen() {
  if (!bubble.classList.contains('show')) return;
  const half = bubble.offsetWidth / 2;
  const center = S.x + petW() * (vid ? S.bubbleCx ?? 0.5 : 0.5);
  const nudge = Math.max(8 + half - center, Math.min(0, W() - 8 - half - center));
  bubble.style.setProperty('--nudge', `${nudge}px`);
}

// ---------------------------------------------------------------------------
// Reminders
// ---------------------------------------------------------------------------

const REMINDERS = {
  // What he says comes from lines.js, which varies it with the context.
  water: { pose: 'hold' },
  stretch: { pose: 'stretch' },
  eyes: { pose: 'remind', countdown: 20 },
};

let reminder = null;
let ignoreTimer;

function startReminder(payload) {
  const { type, name, stats } = payload;
  const r = REMINDERS[type];
  if (!r) return;
  // Off-screen (or on his way out): walk in first, then ask.
  if (vid) {
    if (!S.vhere) {
      S.pending = payload;
      if (S.mode !== 'vplay') videoEnter();
      return;
    }
  } else if (S.mode === 'away' || S.mode === 'wait' || S.leaving) return arrive(payload);
  if (stats) cfg.stats = stats;
  reminder = type;
  S.mode = vid ? 'vhere' : 'remind';
  if (vid) vid.play(type === 'stretch' && vid.has('stretch') ? 'stretch' : 'idle', { loop: true });
  // Walk back on screen if we were dragged off the edge or dropped mid-air.
  S.x = Math.max(0, Math.min(W() - petW(), S.x));
  setPose('remind', r.pose);
  if (!char3d || r.pose === 'remind') flash('wave', 1400);
  // re-asking after a drag keeps the same words and buttons
  if (!payload.again) {
    S.ask = window.Lines.ask(type, name || cfg.name, cfg.stats);
    S.btn = window.Lines.buttons(type);
  }
  say(S.ask, {
    buttons: [
      { label: S.btn.yes, primary: true, onClick: () => (r.countdown ? countdown(type, r.countdown) : finish(type, 'done')) },
      { label: S.btn.later, onClick: () => finish(type, 'snooze') },
    ],
  });
  clearTimeout(ignoreTimer);
  ignoreTimer = setTimeout(() => finish(type, 'snooze', true), 90_000);
}

function countdown(type, total) {
  clearTimeout(ignoreTimer);
  clearTimeout(bubbleTimer);
  setPose('idle');
  const R = 44, C = 2 * Math.PI * R;
  bubble.innerHTML = `
    <div class="cd">
      <svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="${R}" /><circle class="prog" cx="50" cy="50" r="${R}" /></svg>
      <div class="num"></div>
    </div>
    <div class="say cd-caption"></div>`;
  bubble.classList.add('show');
  if (vid?.has('eyes')) vid.play('eyes', { loop: true });
  const prog = bubble.querySelector('.prog');
  const num = bubble.querySelector('.num');
  const caption = bubble.querySelector('.cd-caption');
  prog.style.strokeDasharray = `${C}`;
  prog.style.strokeDashoffset = '0';
  let secs = total;
  let phase = null;
  const captions = window.Lines.countdown();
  const tick = () => {
    if (reminder !== type) return;
    if (secs <= 0) return finish(type, 'done');
    // what to do in each part of the break
    const next = secs > total * 0.4 ? 'far' : secs > 3 ? 'relax' : 'almost';
    if (next !== phase) {
      phase = next;
      caption.textContent = captions[phase];
      caption.classList.remove('swap'); void caption.offsetWidth; caption.classList.add('swap');
      bubble.classList.toggle('cd-green', phase === 'almost');
      if (phase === 'far') char3d?.setAction('lookFar');
      else char3d?.setAction('idle');
    }
    if (phase === 'relax') char3d?.blink?.(1.2); // eyes stay closed while relaxing
    num.textContent = secs;
    num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop');
    secs -= 1;
    // the ring drains smoothly over the next second
    prog.style.strokeDashoffset = `${C * (1 - secs / total)}`;
    requestAnimationFrame(keepBubbleOnScreen);
    setTimeout(tick, 1000);
  };
  tick();
}

function finish(type, action, ignored = false) {
  if (reminder !== type) return;
  clearTimeout(ignoreTimer);
  reminder = null;
  window.companion.respond(type, action);
  if (action === 'done') {
    cfg.stats[type] = (cfg.stats[type] || 0) + 1;
    setPose('idle', 'celebrate', REMINDERS[type].pose === 'hold' ? 'hold' : 'idle');
    say(window.Lines.done(type, cfg.stats), { ms: 2600, burst: true });
    if (char3d && type === 'water') setTimeout(() => !reminder && char3d?.setAction('thumbsUp'), 1800);
  } else {
    setPose('idle');
    say(window.Lines.snooze(type, ignored), { ms: 2200 });
  }
  if (vid) return videoExit(action === 'done', type);
  setTimeout(() => {
    if (reminder) return;
    pet.classList.remove('celebrate', 'hold');
    // done: run off happily to the right; later: walk back sadly to the left
    if (visitOnly()) leave(action === 'done' ? 'happy' : 'sad');
    else goIdle(rand(2000, 5000));
  }, action === 'done' ? (char3d ? 3800 : 2800) : 1600);
}

// ---------------------------------------------------------------------------
// Movement loop
// ---------------------------------------------------------------------------

// ---- video characters: the clips carry the movement; the app only places and swaps them ----

async function videoEnter() {
  const v = vid;
  if (!v) return;
  setVisible(true);
  S.y = 0;
  S.x = Math.round(W() * 0.03);
  S.mode = 'vplay';
  S.vhere = false;
  await v.play('entry');
  if (v !== vid) return;
  await v.play('idle', { loop: true });
  if (v !== vid) return;
  S.mode = 'vhere';
  S.vhere = true;
  aimBubble();
  if (S.pending) {
    const p = S.pending;
    S.pending = null;
    startReminder(p);
  } else if (!S.greeted) {
    S.greeted = true;
    say(window.Lines.hello(cfg.name), { ms: 2500 });
  }
}

async function videoExit(done, type) {
  const v = vid;
  S.vhere = false;
  S.mode = 'vplay';
  if (done && type === 'water' && v.has('drink')) await v.play('drink');
  else await sleep(done ? 1200 : 1000); // time to read the reply
  if (v !== vid) return;
  await v.play(done ? 'success' : 'sad');
  if (v !== vid) return;
  hush();
  if (S.pending) return videoEnter(); // another reminder arrived meanwhile
  if (visitOnly()) {
    v.stop();
    S.mode = 'away';
    setVisible(false);
  } else {
    await sleep(1500);
    if (v === vid && !S.vhere && S.mode === 'vplay') videoEnter();
  }
}

// Points the speech bubble at the character inside the video frame.
function aimBubble() {
  const b = vid?.bbox();
  if (!b) return;
  S.bubbleCx = (b.left + b.right) / 2;
  bubble.style.left = `${S.bubbleCx * 100}%`;
  bubble.style.bottom = `${(1 - b.top) * 100 + 2}%`;
}

async function mountVideo(info) {
  const box = document.createElement('div');
  box.className = 'vchar';
  sprite.innerHTML = '';
  sprite.appendChild(box);
  const v = window.createVideoCharacter(box, { packId: info.id, roles: info.roles, read: window.companion.readVideoClip });
  vid = v;
  v.setPaused(pet.style.visibility === 'hidden');
  const aspect = await v.aspect();
  if (v !== vid) return;
  pet.style.setProperty('--vaspect', aspect);
  if (!visitOnly() && S.mode === 'away') videoEnter();
}

function goIdle(ms) {
  S.mode = 'idle';
  S.idleUntil = performance.now() + ms;
  setPose('idle');
}

function setVisible(v) {
  pet.style.visibility = v ? 'visible' : 'hidden';
  char3d?.setPaused?.(!v);
  vid?.setPaused(!v);
  if (!v) { hush(); setClickThrough(true); }
}

// Walks in from the side of the screen nearest to him, then asks the reminder.
function arrive(payload) {
  S.pending = payload;
  setVisible(true);
  // always walks in from the left edge of the screen
  if (!S.leaving) S.x = -petW() - 10;
  S.leaving = false;
  S.sad = false;
  S.y = 0;
  const max = Math.max(0, W() - petW());
  S.targetX = rand(max * 0.15, max * 0.45);
  S.mode = 'walk';
  S.running = false;
  S.facing = S.targetX > S.x ? 'right' : 'left';
  setPose('walk', S.facing);
}

// Leaves the screen and waits off-screen for the next reminder:
// 'happy' = runs on off to the right (task done), 'sad' = shuffles back out to the left (remind me later).
function leave(mood = 'happy') {
  S.leaving = true;
  S.pending = null;
  S.sad = mood === 'sad';
  S.targetX = S.sad ? -petW() - 20 : W() + 20;
  S.mode = 'walk';
  S.running = !S.sad;
  S.facing = S.targetX > S.x ? 'right' : 'left';
  setPose('walk', S.facing);
}

function chooseTarget() {
  const max = Math.max(0, W() - petW());
  let t;
  do t = rand(0, max); while (Math.abs(t - S.x) < 120 && max > 240);
  S.targetX = t;
  S.mode = 'walk';
  S.facing = t > S.x ? 'right' : 'left';
  // Long trips are sometimes a jog.
  S.running = Math.abs(t - S.x) > W() * 0.35 && Math.random() < 0.3;
  setPose('walk', S.facing);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (vid) {
    pet.style.transform = `translate(${S.x}px, 0px)`;
    if (bubble.classList.contains('show')) keepBubbleOnScreen();
    return requestAnimationFrame(loop);
  }

  if (S.mode === 'enter' || S.mode === 'walk') {
    if (S.mode === 'enter') { S.facing = 'right'; S.running = false; setPose('walk', 'right'); S.mode = 'walk'; }
    const dir = Math.sign(S.targetX - S.x);
    // A 3D model with real walk/run animations moves exactly as fast as its feet; otherwise use the setting.
    const gait = S.running ? 'run' : S.sad ? 'sadWalk' : 'walk';
    const animSpeed = char3d && char3d.groundSpeed ? char3d.groundSpeed(gait) : 0;
    S.x += dir * dt * (animSpeed > 0 ? animSpeed : cfg.walkSpeed * cfg.scale * (S.running ? 2.6 : S.sad ? 0.7 : 1));
    if (Math.sign(S.targetX - S.x) !== dir) {
      S.x = S.targetX;
      if (S.leaving) {
        S.leaving = false;
        S.sad = false;
        S.running = false;
        S.mode = 'away';
        setPose('idle');
        setVisible(false);
        return requestAnimationFrame(loop);
      }
      if (S.pending) {
        const p = S.pending;
        S.pending = null;
        startReminder(p);
        return requestAnimationFrame(loop);
      }
      // Mostly short pauses, occasionally a long lazy break.
      goIdle(Math.random() < 0.25 ? rand(15000, 35000) : rand(3000, 9000));
      if (!S.greeted) {
        S.greeted = true;
        flash('wave', 1400);
        say(window.Lines.hello(cfg.name), { ms: 2500 });
      }
    }
  } else if (S.mode === 'idle') {
    if (now > S.idleUntil) chooseTarget();
  } else if (S.mode === 'fall') {
    S.vy -= 2200 * dt;
    S.y += S.vy * dt;
    if (S.y <= 0) {
      S.y = 0;
      if (S.vy < -500) { S.vy = -S.vy * 0.3; } // small bounce
      else {
        S.vy = 0;
        if (reminder) { S.mode = 'remind'; setPose('remind', REMINDERS[reminder].pose); }
        else if (visitOnly()) {
          char3d?.play('land', 450);
          setTimeout(() => !reminder && leave('happy'), 900);
        } else {
          goIdle(rand(1500, 3000));
          char3d?.play('land', 450);
          say(pick(['Whoa! 😵', 'Wheee!', 'Safe landing 😎']), { ms: 1600 });
        }
      }
    }
  }

  pet.style.transform = `translate(${S.x}px, ${-S.y}px)`;
  if (bubble.classList.contains('show')) keepBubbleOnScreen();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Mouse: click-through everywhere except on the character / bubble
// ---------------------------------------------------------------------------

let clickThrough = true;
let drag = null;

function setClickThrough(v) {
  if (v === clickThrough) return;
  clickThrough = v;
  window.companion.setClickThrough(v);
}

window.addEventListener('mousemove', (e) => {
  if (drag) {
    if (drag.fixed) return; // video characters can't be dragged
    const nx = e.clientX - drag.dx;
    const ny = window.innerHeight - (e.clientY - drag.dy) - pet.offsetHeight;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5) {
      drag.moved = true;
      hush();
      S.mode = 'drag';
      setPose('dragging', ...(reminder === 'water' ? ['hold'] : []));
    }
    if (drag.moved) {
      S.x = nx;
      S.y = Math.max(0, ny);
    }
    return;
  }
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const onPet = el && el.closest('.hit') && (el.closest('#bubble') || (vid ? vid.hitTest(e.clientX, e.clientY) : !char3d || char3d.hitTest(e.clientX, e.clientY)));
  setClickThrough(!onPet);
});

sprite.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (vid) {
    if (vid.hitTest(e.clientX, e.clientY)) drag = { fixed: true, moved: false };
    return;
  }
  if (char3d && !char3d.hitTest(e.clientX, e.clientY)) return;
  const r = pet.getBoundingClientRect();
  drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
});

window.addEventListener('mouseup', () => {
  if (!drag) return;
  const wasDrag = drag.moved;
  drag = null;
  if (wasDrag) {
    S.mode = 'fall';
    S.vy = 0;
    char3d?.setAction('fall');
    if (reminder) setTimeout(() => startReminder({ type: reminder, name: cfg.name, again: true }), 900);
    return;
  }
  // Plain click: a little remark (unless a reminder is on screen or he's on his way out).
  if (reminder || S.leaving || S.pending) return;
  if (vid) {
    if (!S.vhere) return;
    say(window.Lines.click(cfg.name, cfg.stats), { ms: 2400 });
    const v = vid;
    if (v.has('click')) v.play('click').then((ended) => ended && v === vid && S.vhere && !reminder && v.play('idle', { loop: true }));
    return;
  }
  goIdle(rand(3000, 5000));
  if (char3d) {
    char3d.play(pick(['wave', 'thumbsUp']), 2200);
    char3d.blink?.();
  }
  else flash('wave', 1400);
  say(window.Lines.click(cfg.name, cfg.stats), { ms: 2400 });
});

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

window.companion.onConfig((c) => {
  cfg = { ...cfg, ...c, stats: c.stats || cfg.stats };
  pet.style.setProperty('--s', cfg.scale);
  char3d?.setSpeedFactor?.(cfg.walkSpeed / 70);
  const isVideo = !!cfg.video;
  const wasVideo = !!vid;
  if (S.mode === 'wait') {
    // first config: start off-screen, or walk in and stay around (video characters come in once loaded)
    if (visitOnly() || isVideo) { S.mode = 'away'; setVisible(false); }
    else { setVisible(true); S.x = -150; S.targetX = Math.max(40, W() * rand(0.15, 0.35)); S.mode = 'enter'; }
  } else if (visitOnly() && !reminder && !S.pending && !S.leaving && S.mode !== 'away') {
    if (wasVideo) { if (S.mode === 'vhere') { vid.stop(); S.vhere = false; S.mode = 'away'; setVisible(false); } }
    else leave();
  } else if (!visitOnly() && S.mode === 'away' && !isVideo) {
    setVisible(true);
    S.x = -150; S.targetX = Math.max(40, W() * rand(0.15, 0.35)); S.mode = 'enter';
  } else if (!visitOnly() && S.mode === 'away' && isVideo && vid) {
    videoEnter();
  }
  // Custom images from the avatar folder win over the built-in characters.
  art = isVideo ? null : cfg.avatar || window.characterImages(cfg.character);
  const is3D = !isVideo && !art && window.is3DCharacter(cfg.character);
  const look = isVideo ? `${cfg.character}:${cfg.video.roles.join(',')}` : art ? JSON.stringify(art) : cfg.character === 'mymodel' ? `mymodel:${cfg.modelVersion}` : cfg.character;
  if (look !== sprite.dataset.look) {
    sprite.dataset.look = look;
    char3d?.dispose();
    char3d = null;
    vid?.dispose();
    vid = null;
    S.vhere = false;
    bubble.style.left = '';
    bubble.style.bottom = '';
    pet.classList.toggle('video', isVideo);
    if (isVideo) {
      hush();
      pet.classList.remove('custom', 'three', 'no-hold-art');
      if (S.mode !== 'away') { S.mode = 'away'; setVisible(false); }
      mountVideo(cfg.video);
      return;
    }
    if (wasVideo) {
      // back from a video character: the walking characters take over again
      hush();
      S.mode = 'away';
      setVisible(false);
      if (!visitOnly()) { setVisible(true); S.x = -150; S.targetX = Math.max(40, W() * rand(0.15, 0.35)); S.mode = 'enter'; }
    }
    sprite.innerHTML = art ? '<img alt="" draggable="false">' : window.renderCharacter(cfg.character);
    pet.classList.toggle('custom', !!art);
    pet.classList.toggle('three', is3D);
    // Picture characters without a "holding a bottle" image get a floating bottle instead.
    pet.classList.toggle('no-hold-art', !!art && !art.hold);
    if (is3D) mount3D(sprite.querySelector('canvas'));
  }
  setPose(...POSES.filter((p) => pet.classList.contains(p)));
});

async function mount3D(canvas) {
  if (!window.Companion3D) return window.addEventListener('companion3d-ready', () => mount3D(canvas), { once: true });
  if (!canvas.isConnected) return;
  if (canvas.dataset.kind === 'model') {
    const files = await window.companion.readModels();
    if (!canvas.isConnected) return;
    char3d = window.Companion3D.createModel(canvas, {
      files,
      // If the model can't be loaded, fall back to Sakura.
      onError: () => {
        if (!canvas.isConnected) return;
        char3d?.dispose();
        char3d = null;
        sprite.dataset.look = 'sakura';
        sprite.innerHTML = window.renderCharacter('sakura');
        pet.classList.remove('three');
        setPose(...POSES.filter((p) => pet.classList.contains(p)));
        say('Couldn’t load your 3D model 😕', { ms: 3000 });
      },
    });
  } else {
    char3d = window.Companion3D.create(canvas);
  }
  char3d?.setSpeedFactor?.(cfg.walkSpeed / 70);
  char3d?.setPaused?.(pet.style.visibility === 'hidden');
  setPose(...POSES.filter((p) => pet.classList.contains(p)));
}

window.companion.onReminder(startReminder);

setVisible(false);
requestAnimationFrame(loop);

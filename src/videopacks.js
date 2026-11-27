// Video characters ("packs"): a character made of short pre-rendered clips, played with a
// transparent background. A pack is a folder with pack.json and its clips:
//
//   entry    walks in and ends standing where it will wait            (required)
//   idle     waiting loop while the question is on screen             (required)
//   success  happy exit after the task is done                        (required)
//   sad      disappointed exit after "remind me later"                (required)
//   drink    drinks water (played before success on the water reminder)  (optional)
//   stretch  stretching, looped during the stretch reminder           (optional)
//   eyes     resting the eyes, looped during the eye-break countdown  (optional)
//   click    a short reaction when clicked                            (optional)
//
// Packs are built in: they ship inside the app in assets/videos (users pick one, they don't
// make their own). They're produced with `npm run add-character -- <clips folder> "<Name>"`
// (tools/add-character.js), which takes a folder of clips in any common format (e.g. AI-generated
// MP4s on a green background), keys out the background and converts each clip to VP9 WebM with
// an alpha channel. A legacy per-user folder (%APPDATA%/MyCompanion/videos) is still read.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const ROLES = ['entry', 'idle', 'success', 'sad', 'drink', 'stretch', 'eyes', 'click'];
const REQUIRED = ['entry', 'idle', 'success', 'sad'];
const VIDEO_EXT = /\.(webm|mp4|mov|m4v|mkv|avi|gif)$/i;
// File-name words that identify each clip (checked in order, first match wins).
const ROLE_WORDS = [
  ['entry', /entry|enter|walk.?in|arrive|intro/i],
  ['success', /success|happy|done|celebrat|run.?off|exit.?happy/i],
  ['sad', /sad|disappoint|later|snooze|exit.?sad/i],
  ['drink', /drink|sip/i],
  ['stretch', /stretch/i],
  ['eyes', /eye|look.?far|relax/i],
  ['click', /click|tickle|react|poke/i],
  ['idle', /idle|wait|loop|stand/i],
];
const HEIGHT = 540; // output height in px (width follows the source aspect)

const builtinDir = () => path.join(__dirname, '..', 'assets', 'videos');
const userDir = () => (app ? path.join(app.getPath('userData'), 'videos') : null);

function ffmpegPath() {
  try {
    // In the packaged app the binary lives in app.asar.unpacked.
    return require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');
  } catch {
    return 'ffmpeg';
  }
}

function readPack(dir, builtin) {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8'));
    const clips = {};
    for (const role of ROLES) {
      const file = meta.clips?.[role];
      if (file && fs.existsSync(path.join(dir, file))) clips[role] = file;
    }
    if (!REQUIRED.every((r) => clips[r])) return null;
    return { id: path.basename(dir), name: meta.name || path.basename(dir), builtin, dir, clips, poster: fs.existsSync(path.join(dir, 'poster.png')) ? 'poster.png' : null };
  } catch {
    return null;
  }
}

function listPacks() {
  const out = [];
  for (const [base, builtin] of [[builtinDir(), true], [userDir(), false]]) {
    if (!base) continue;
    let names = [];
    try { names = fs.readdirSync(base); } catch {}
    for (const n of names.sort()) {
      const p = readPack(path.join(base, n), builtin);
      if (p && !out.some((o) => o.id === p.id)) out.push(p);
    }
  }
  return out;
}

function findPack(id) {
  return listPacks().find((p) => p.id === id) || null;
}

function readClip(id, role) {
  const p = findPack(id);
  const file = p && (role === 'poster' ? p.poster : p.clips[role]);
  if (!file) return null;
  const buf = fs.readFileSync(path.join(p.dir, file));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

// Guesses which clip a file is from its name.
function roleOf(file) {
  const base = path.basename(file).replace(VIDEO_EXT, '');
  for (const [role, re] of ROLE_WORDS) if (re.test(base)) return role;
  return null;
}

function run(args, { onTime, duration } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), args, { windowsHide: true });
    const out = [];
    let err = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => {
      err += d.toString();
      if (err.length > 200_000) err = err.slice(-100_000);
      const m = /time=(\d+):(\d+):(\d+\.\d+)/g;
      let t, last;
      while ((t = m.exec(d.toString()))) last = t;
      if (last && onTime && duration) onTime(Math.min(1, (+last[1] * 3600 + +last[2] * 60 + +last[3]) / duration));
    });
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) return resolve({ stdout: Buffer.concat(out), stderr: err });
      const e = new Error(err.split('\n').slice(-6).join('\n'));
      e.stderr = err;
      reject(e);
    });
  });
}

// Duration, and whether the clip already has a transparent background.
async function probe(file) {
  const vp9 = /\.webm$/i.test(file) ? ['-c:v', 'libvpx-vp9'] : [];
  // ffmpeg exits with an error when given no output file; the stream info is still printed
  let full = '';
  try { full = (await run(['-hide_banner', ...vp9, '-i', file])).stderr; } catch (e) { full = e.stderr || e.message; }
  const d = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(full);
  const duration = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0;
  const alpha = /alpha_mode\s*:\s*1|yuva|rgba|argb|bgra|gbrap|pal8/i.test(full);
  return { duration, alpha };
}

// The background colour: the most common colour along the frame border of the first frame.
async function keyColor(file) {
  const W = 64, H = 36;
  const { stdout } = await run(['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `scale=${W}:${H}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
  const px = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (y > 1 && y < H - 2 && x > 1 && x < W - 2) continue;
    const k = (y * W + x) * 3;
    px.push([stdout[k], stdout[k + 1], stdout[k + 2]]);
  }
  // bucket colours, take the biggest bucket's average
  const buckets = new Map();
  for (const c of px) {
    const key = c.map((v) => v >> 4).join(',');
    const b = buckets.get(key) || [];
    b.push(c);
    buckets.set(key, b);
  }
  const best = [...buckets.values()].sort((a, b) => b.length - a.length)[0];
  const avg = [0, 1, 2].map((i) => Math.round(best.reduce((s, c) => s + c[i], 0) / best.length));
  return { rgb: avg, share: best.length / px.length };
}

const hex = (rgb) => '0x' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');

// Converts one clip to a transparent VP9 WebM (keying out a solid background if needed).
async function convertClip(input, output, onProgress) {
  const { duration, alpha } = await probe(input);
  const filters = [];
  let keyed = null;
  if (!alpha) {
    const { rgb, share } = await keyColor(input);
    if (share < 0.5) throw new Error(`${path.basename(input)}: the background isn't a single solid colour, so it can't be removed. Use a green-screen (or other plain) background.`);
    const [r, g, b] = rgb;
    const greenish = g > r * 1.2 && g > b * 1.2;
    const blueish = b > r * 1.2 && b > g * 1.1;
    filters.push(`chromakey=${hex(rgb)}:${greenish || blueish ? 0.13 : 0.08}:0.06`);
    if (greenish) filters.push('despill=type=green');
    if (blueish) filters.push('despill=type=blue');
    keyed = rgb;
  }
  filters.push(`scale=-2:${HEIGHT}:flags=lanczos`, 'fps=24', 'format=yuva420p');
  const vp9in = /\.webm$/i.test(input) && alpha ? ['-c:v', 'libvpx-vp9'] : [];
  await run([
    '-hide_banner', '-y', ...vp9in, '-i', input, '-an', '-vf', filters.join(','),
    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-b:v', '0', '-crf', '30',
    '-deadline', 'good', '-cpu-used', '2', '-row-mt', '1', output,
  ], { duration, onTime: onProgress });
  return { keyed };
}

async function makePoster(webm, png) {
  try {
    await run(['-hide_banner', '-y', '-c:v', 'libvpx-vp9', '-i', webm, '-vf', 'select=eq(n\\,12)', '-frames:v', '1', png]);
  } catch {}
}

// Windows can briefly lock freshly written files (antivirus, indexing): retry, then copy.
async function moveDir(from, to) {
  for (let i = 0; i < 10; i++) {
    try { return fs.renameSync(from, to); } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  fs.cpSync(from, to, { recursive: true });
  try { fs.rmSync(from, { recursive: true, force: true }); } catch {}
}

const slug = (s) => (s || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'character';

// Imports a folder of clips as a new pack. onProgress({ step, role, fraction, message }).
async function importFolder(folder, name, onProgress = () => {}, { baseDir = userDir() } = {}) {
  const files = fs.readdirSync(folder).filter((f) => VIDEO_EXT.test(f)).map((f) => path.join(folder, f));
  const byRole = {};
  for (const f of files) {
    const r = roleOf(f);
    if (r && !byRole[r]) byRole[r] = f;
  }
  const missing = REQUIRED.filter((r) => !byRole[r]);
  if (missing.length) {
    throw new Error(`Missing clip${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Name the files after what they show, e.g. entry.mp4, idle.mp4, success.mp4, sad.mp4 (and optionally drink, stretch, eyes, click).`);
  }
  let id = slug(name || path.basename(folder));
  fs.mkdirSync(baseDir, { recursive: true });
  for (let i = 2; fs.existsSync(path.join(baseDir, id)) || fs.existsSync(path.join(builtinDir(), id)); i++) id = `${slug(name || path.basename(folder))}-${i}`;
  const dir = path.join(baseDir, id);
  const tmp = dir + '.importing';
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  try {
    const roles = Object.keys(byRole).sort((a, b) => ROLES.indexOf(a) - ROLES.indexOf(b));
    const clips = {};
    for (let i = 0; i < roles.length; i++) {
      const role = roles[i];
      onProgress({ role, index: i, total: roles.length, fraction: 0 });
      await convertClip(byRole[role], path.join(tmp, `${role}.webm`), (f) => onProgress({ role, index: i, total: roles.length, fraction: f }));
      clips[role] = `${role}.webm`;
    }
    await makePoster(path.join(tmp, clips.idle), path.join(tmp, 'poster.png'));
    fs.writeFileSync(path.join(tmp, 'pack.json'), JSON.stringify({ name: name || path.basename(folder), clips, created: new Date().toISOString() }, null, 2));
    await moveDir(tmp, dir);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  return readPack(dir, baseDir === builtinDir());
}

function removePack(id) {
  const p = findPack(id);
  if (!p || p.builtin) return false;
  fs.rmSync(p.dir, { recursive: true, force: true });
  return true;
}

module.exports = { ROLES, REQUIRED, listPacks, findPack, readClip, importFolder, removePack, convertClip, roleOf };

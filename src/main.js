const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, dialog, shell, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const videopacks = require('./videopacks');

// Windows occlusion detection would freeze the always-on-top overlay when other windows are focused.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

// ---------------------------------------------------------------------------
// Settings & daily stats (persisted as JSON in the user data folder)
// ---------------------------------------------------------------------------

const DEFAULTS = {
  name: 'Friend',
  character: 'sakura',
  scale: 1,
  walkSpeed: 70,
  snoozeMinutes: 10,
  launchAtLogin: false,
  // Stay off-screen and only walk in when a reminder is due.
  onlyReminders: true,
  reminders: {
    water: { enabled: true, minutes: 45 },
    stretch: { enabled: true, minutes: 60 },
    eyes: { enabled: true, minutes: 20 },
  },
};

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const statsFile = () => path.join(app.getPath('userData'), 'stats.json');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function loadSettings() {
  const saved = readJson(settingsFile(), {});
  return {
    ...DEFAULTS,
    ...saved,
    reminders: {
      water: { ...DEFAULTS.reminders.water, ...saved.reminders?.water },
      stretch: { ...DEFAULTS.reminders.stretch, ...saved.reminders?.stretch },
      eyes: { ...DEFAULTS.reminders.eyes, ...saved.reminders?.eyes },
    },
  };
}

const today = () => new Date().toISOString().slice(0, 10);

function loadStats() {
  const s = readJson(statsFile(), {});
  return s.date === today() ? s : { date: today(), water: 0, stretch: 0, eyes: 0 };
}

let settings;
let stats;
let paused = false;

// ---------------------------------------------------------------------------
// Reminder scheduler
// ---------------------------------------------------------------------------

// Reminders are kept as wall-clock due times and checked every few seconds, so they survive the
// laptop sleeping (plain setTimeout countdowns drift or stall across sleep / Modern Standby).
// Nothing is shown while the screen is locked or you're away; a due reminder waits until you're back.

const due = {}; // type -> epoch ms
const queue = [];
let activeReminder = null;
let activeSince = 0;
let locked = false;
let lastShownAt = 0;

const AWAY_SECONDS = 5 * 60; // idle this long = not at the desk
const ANSWER_TIMEOUT = 3 * 60_000; // a reminder nobody answered is released after this
const GAP_MS = 20_000; // space between two reminders shown back to back

function log(...parts) {
  try {
    const file = path.join(app.getPath('userData'), 'companion.log');
    const line = `${new Date().toISOString()} ${parts.join(' ')}\n`;
    if (fs.existsSync(file) && fs.statSync(file).size > 256 * 1024) fs.renameSync(file, file + '.old');
    fs.appendFileSync(file, line);
  } catch {}
}

function schedule(type, minutes) {
  const cfg = settings.reminders[type];
  if (!cfg?.enabled) { delete due[type]; return; }
  due[type] = Date.now() + (minutes ?? cfg.minutes) * 60_000;
}

function scheduleAll() {
  Object.keys(settings.reminders).forEach((t) => schedule(t));
}

// Can a reminder be shown right now?
function userPresent() {
  if (locked || paused) return false;
  try { return powerMonitor.getSystemIdleTime() < AWAY_SECONDS; } catch { return true; }
}

function trigger(type, { force = false } = {}) {
  if (activeReminder) {
    if (activeReminder !== type && !queue.includes(type)) queue.push(type);
    return;
  }
  if (!force && !userPresent()) return; // stays due; tried again on the next check
  activeReminder = type;
  activeSince = Date.now();
  lastShownAt = Date.now();
  delete due[type];
  log('show', type);
  overlay?.webContents.send('reminder', { type, name: settings.name, stats: loadStats() });
}

function tick() {
  const now = Date.now();
  // A reminder that never got an answer (e.g. it fired as the laptop went to sleep) must not
  // block all the others: treat it as "remind me later".
  if (activeReminder && now - activeSince > ANSWER_TIMEOUT) {
    log('timeout', activeReminder);
    finishReminder(activeReminder, 'snooze');
  }
  if (activeReminder || now - lastShownAt < GAP_MS) return;
  const next = queue.length ? queue[0] : Object.keys(due).filter((t) => due[t] <= now).sort((x, y) => due[x] - due[y])[0];
  if (!next) return;
  if (queue[0] === next && userPresent()) queue.shift();
  trigger(next);
}

function finishReminder(type, action) {
  if (action === 'done') {
    stats = loadStats();
    stats[type] = (stats[type] || 0) + 1;
    fs.writeFileSync(statsFile(), JSON.stringify(stats));
    schedule(type);
  } else {
    schedule(type, settings.snoozeMinutes);
  }
  log('answer', type, action);
  if (activeReminder === type) activeReminder = null;
  lastShownAt = Date.now();
  updateTray();
}

ipcMain.on('reminder-response', (_e, { type, action }) => finishReminder(type, action));

function watchPower() {
  powerMonitor.on('lock-screen', () => { locked = true; log('lock'); });
  powerMonitor.on('unlock-screen', () => { locked = false; lastShownAt = Date.now(); log('unlock'); });
  powerMonitor.on('suspend', () => log('suspend'));
  powerMonitor.on('resume', () => { lastShownAt = Date.now(); log('resume'); });
  setInterval(tick, 5000);
}

// ---------------------------------------------------------------------------
// Overlay window: transparent, frameless, click-through, always on top
// ---------------------------------------------------------------------------

let overlay;

function findAvatar() {
  // Optional custom artwork: avatar/idle.(gif|png|webp), walk.*, hold.*
  // Looked up in %APPDATA%/MyCompanion/avatar first (works for the installed app), then the project folder.
  const dirs = [path.join(app.getPath('userData'), 'avatar'), path.join(__dirname, '..', 'avatar')];
  for (const dir of dirs) {
    const found = {};
    for (const pose of ['idle', 'walk', 'hold']) {
      for (const ext of ['gif', 'webp', 'png', 'apng']) {
        const f = path.join(dir, `${pose}.${ext}`);
        if (fs.existsSync(f)) {
          found[pose] = pathToFileURL(f).href;
          break;
        }
      }
    }
    if (found.idle) return found;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Imported 3D models (.glb/.gltf/.fbx), kept in %APPDATA%/MyCompanion/models
// ---------------------------------------------------------------------------

const modelsDir = () => path.join(app.getPath('userData'), 'models');

function listModels() {
  try {
    return fs.readdirSync(modelsDir()).filter((f) => /\.(glb|gltf|fbx)$/i.test(f)).sort();
  } catch {
    return [];
  }
}

// Changes whenever the set of model files changes, so the overlay knows to reload.
function modelVersion() {
  return listModels().map((f) => `${f}:${fs.statSync(path.join(modelsDir(), f)).mtimeMs}`).join('|');
}

ipcMain.handle('list-models', () => listModels());

ipcMain.handle('read-models', () =>
  listModels().map((name) => {
    const buf = fs.readFileSync(path.join(modelsDir(), name));
    return { name, data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  })
);

// ---------------------------------------------------------------------------
// Video characters (see videopacks.js)
// ---------------------------------------------------------------------------

const packInfo = (p) => ({ id: p.id, name: p.name, builtin: p.builtin, roles: Object.keys(p.clips), poster: !!p.poster });

ipcMain.handle('list-video-packs', () => videopacks.listPacks().map(packInfo));

ipcMain.handle('read-video-clip', (_e, id, role) => videopacks.readClip(id, role));

function resolveCharacter() {
  const c = settings.character;
  // Fall back to the built-in 3D character if the chosen model or video character is gone.
  // Fall back to Sakura if the chosen model or video character is gone, or the id is unknown
  // (e.g. one of the characters that were removed).
  if (c === 'mymodel' && !listModels().length) return 'sakura';
  if (typeof c === 'string' && c.startsWith('video:')) return videopacks.findPack(c.slice(6)) ? c : 'sakura';
  if (!CHARACTERS.some(([id]) => id === c)) return 'sakura';
  return c;
}

function overlayConfig() {
  const character = resolveCharacter();
  const pack = character.startsWith('video:') ? videopacks.findPack(character.slice(6)) : null;
  return { character, video: pack ? packInfo(pack) : null, modelVersion: modelVersion(), onlyReminders: settings.onlyReminders !== false, name: settings.name, scale: settings.scale, walkSpeed: settings.walkSpeed, avatar: findAvatar(), stats: loadStats() };
}

function createOverlay() {
  const { workArea } = screen.getPrimaryDisplay();
  overlay = new BrowserWindow({
    ...workArea,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    // The overlay is never focused, so keep Chromium from pausing its animations.
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.loadFile(path.join(__dirname, 'overlay.html'));
  overlay.webContents.on('did-finish-load', () => overlay.webContents.send('config', overlayConfig()));
  if (process.env.MYCOMP_DEBUG) overlay.webContents.on('console-message', (e) => console.log('renderer:', e.message));

  const fit = () => overlay && !overlay.isDestroyed() && overlay.setBounds(screen.getPrimaryDisplay().workArea);
  screen.on('display-metrics-changed', fit);
  screen.on('display-added', fit);
  screen.on('display-removed', fit);
}

ipcMain.on('set-clickthrough', (_e, ignore) => {
  overlay?.setIgnoreMouseEvents(ignore, { forward: true });
});

// ---------------------------------------------------------------------------
// Settings window
// ---------------------------------------------------------------------------

let settingsWin;

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) return settingsWin.focus();
  settingsWin = new BrowserWindow({
    width: 460,
    height: 700,
    resizable: false,
    title: 'MyCompanion Settings',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  settingsWin.loadFile(path.join(__dirname, 'settings.html'));
}

ipcMain.handle('get-settings', () => settings);

// Mirrors the ids in characters.js (which runs in the renderer).
const CHARACTERS = [['mymodel', 'My 3D model'], ['sakura', 'Sakura'], ['kenji', 'Kenji'], ['luna', 'Luna'], ['mumbo', 'Mumbo'], ['boo', 'Boo']];

ipcMain.handle('save-settings', (_e, next) => saveSettings(next));

function saveSettings(next) {
  settings = { ...settings, ...next };
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  app.setLoginItemSettings({ openAtLogin: !!settings.launchAtLogin });
  scheduleAll();
  overlay?.webContents.send('config', overlayConfig());
  updateTray();
  return true;
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------

let tray;

function updateTray() {
  if (!tray) return;
  stats = loadStats();
  tray.setToolTip(`MyCompanion — ${stats.water} glass${stats.water === 1 ? '' : 'es'} of water today${paused ? ' (paused)' : ''}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `💧 Water today: ${stats.water}   🧘 Stretches: ${stats.stretch}   👀 Eye breaks: ${stats.eyes}`, enabled: false },
      { type: 'separator' },
      { label: 'Remind me now', submenu: [
        { label: 'Drink water', click: () => trigger('water', { force: true }) },
        { label: 'Stretch', click: () => trigger('stretch', { force: true }) },
        { label: 'Eye break', click: () => trigger('eyes', { force: true }) },
      ] },
      { label: 'Character', submenu: [
        ...videopacks.listPacks().map((p) => [`video:${p.id}`, `🎬 ${p.name}`]),
        ...CHARACTERS.filter(([id]) => id !== 'mymodel' || listModels().length),
      ].map(([id, label]) => ({
        label, type: 'radio', checked: settings.character === id,
        click: () => saveSettings({ character: id }),
      })) },
      { label: paused ? 'Resume reminders' : 'Pause reminders', click: () => { paused = !paused; updateTray(); } },
      { label: overlay?.isVisible() ? 'Hide companion' : 'Show companion', click: () => {
        overlay.isVisible() ? overlay.hide() : overlay.showInactive();
        updateTray();
      } },
      { type: 'separator' },
      { label: 'Settings…', click: openSettings },
      { label: 'Quit', click: () => app.quit() },
    ])
  );
}

// ---------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', openSettings);
  app.whenReady().then(() => {
    settings = loadSettings();
    stats = loadStats();
    createOverlay();
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.png')));
    tray.on('click', () => tray.popUpContextMenu());
    updateTray();
    scheduleAll();
    watchPower();
    log('start', app.getVersion());
    if (!fs.existsSync(settingsFile())) openSettings();
  });
  // Keep running in the tray when the settings window closes.
  app.on('window-all-closed', () => {});
}

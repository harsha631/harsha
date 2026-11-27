#!/usr/bin/env node
// Adds a built-in video character to the app (assets/videos/<id>).
//
//   npm run add-character -- "<folder with clips>" "<Name>"
//
// The folder holds the clips, named after what they show: entry, idle, success, sad
// (required) and drink, stretch, eyes, click (optional). Any common video format works, e.g.
// AI-generated MP4s on a plain green background; the background is keyed out and each clip is
// converted to a transparent VP9 WebM. Rebuild the installer afterwards (npm run dist).
const path = require('path');
const fs = require('fs');
const videopacks = require('../src/videopacks');

const [folder, name] = process.argv.slice(2);
if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
  console.error('Usage: npm run add-character -- "<folder with clips>" "<Name>"');
  process.exit(1);
}

const target = path.join(__dirname, '..', 'assets', 'videos');
let current = '';
videopacks
  .importFolder(folder, name || path.basename(folder), (p) => {
    const line = `  ${p.role.padEnd(8)} ${Math.round((p.fraction || 0) * 100)}%`;
    if (p.role !== current) { if (current) process.stdout.write('\n'); current = p.role; }
    process.stdout.write('\r' + line);
  }, { baseDir: target })
  .then((pack) => {
    console.log(`\n\nAdded "${pack.name}" → assets/videos/${pack.id} (${Object.keys(pack.clips).join(', ')})`);
    console.log('Rebuild the installer with: npm run dist');
  })
  .catch((e) => {
    console.error('\n\n' + e.message);
    process.exit(1);
  });

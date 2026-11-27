# MyCompanion

A cute desktop buddy that looks after you while you work. He stays off-screen and only shows up when it's time for a reminder:

- 💧 **Drink water**: walks in holding a water bottle and asks. On **YES** he drinks it.
- 🙆 **Stretch**: arms overhead, and asks you to stand up and stretch.
- 👀 **Eye break (20-20-20)**: a 20-second countdown with a draining ring, while he shades his eyes, then closes them to relax.

How he comes and goes:
- He **walks in from the left**.
- **Task done:** he celebrates and **runs off to the right**.
- **Remind me later** (or no answer): he says something sad and **walks slowly back to the left**, head down.

What he says changes every time. It depends on the time of day, how many glasses you've had, how often you've snoozed, and your streak (see `src/lines.js`). He blinks, and you can click him (a nod or the "agree" gesture) or drag him (he dangles in a T-pose).

To keep him on screen all the time instead, untick **Settings → General → Only show up for reminders**. Everywhere except the character is click-through.

## Install as a desktop app

```bash
npm run dist
```

This builds `dist/MyCompanion Setup <version>.exe`. Run it to install. It adds a **MyCompanion** shortcut to your desktop and Start Menu, and you can uninstall it from Windows Settings → Apps. Windows SmartScreen may warn on first run because the installer isn't code-signed: choose **More info → Run anyway**.

## How to use it

See [USAGE.md](USAGE.md) for a short step-by-step guide.

## Run from source

```bash
npm install
npm start
```

The app lives in the system tray (💧 icon). From there you can:
- trigger a reminder right away (**Remind me now**)
- pause reminders
- hide the buddy
- see today's counts
- open **Settings** to change your name, size, walking speed, reminder intervals, snooze length, and start-with-Windows

Settings and daily stats are saved in `%APPDATA%/mycompanion/`.

## Characters

Pick a character in **Settings → Character**, or from the tray menu under **Character**.

- **Sakura** (default), **Kenji**, **Luna**, **Mumbo** and **Boo**: chibi characters drawn in SVG in `src/characters.js`. Each one walks, holds and drinks from a water bottle, stretches, blinks and leaves happy or sad.
- **My 3D model**: an imported rigged `.glb` (e.g. from Meshy), played by `src/model3d.js`. It appears only on a PC where a model is in `%APPDATA%/MyCompanion/models/`.

three.js (r186, MIT) is vendored in `src/vendor/three/`.

## Video characters

Characters can also be sets of short video clips (walk in, wait, drink, happy exit, sad exit), played with a transparent background, like the reel. They're **built in**: users pick one in **Settings → Character** and can't upload their own. To add one, run `npm run add-character -- "<clips folder>" "<Name>"`. It keys out a green-screen background with ffmpeg (a dev dependency, not shipped) and writes `assets/videos/<id>/`. Then rebuild with `npm run dist`. See [VIDEO-CHARACTERS.md](VIDEO-CHARACTERS.md).

## Use your own 3D model (best quality)

For a character that looks like a real rendered 3D figure, import a rigged `.glb` model with animations. The app plays its clips for every action. To make one from a picture of yourself:

1. **Get a clean full-body image.** Ask your AI image tool for the same character standing straight, facing the camera, with arms relaxed slightly away from the body (A-pose), on a plain background. Auto-rigging works much better from this pose than from a thumbs-up.
2. **Turn it into 3D.** In an image-to-3D tool such as [Meshy](https://www.meshy.ai) or [Tripo](https://www.tripo3d.ai), upload the image and generate a textured model.
3. **Rig and animate it** in the same tool (auto-rig → humanoid), then add animations. Pick whichever of these it offers:
   - idle, walking, running
   - waving, thumbs up, drinking, holding something
   - cheering or jumping, stretching, looking around
   - falling, hanging
4. **Download each animation as `.glb`.** If an animation's name isn't clear, rename the file after the action, for example `idle.glb`, `walk.glb`, `run.glb`, `wave.glb`, `thumbsup.glb`, `drink.glb`, `cheer.glb`, `stretch.glb`, `lookfar.glb` or `fall.glb`.
5. **Import them.** In MyCompanion, go to **Settings → Character → Import .glb files…** and select all the files at once.

How the app handles the files:
- **Clip matching:** clips are matched to actions by clip name or file name. Missing actions fall back to a similar one (thumbs-up → wave → idle; run → walk), so idle plus walk is already enough to work.
- **Scaling:** the model is scaled to a standard height and set on the ground.
- **Movement:** forward movement baked into walk/run clips is removed, because the app moves the character itself.
- **Water bottle:** a bottle is attached to the right-hand bone during water reminders.
- **Storage:** files are kept in `%APPDATA%/MyCompanion/models/`. If a model can't be loaded, the app falls back to Sakura.

## Use your own avatar images

The built-in character is drawn in SVG. To use your own art instead (for example, a 3D cartoon of yourself), put transparent images in `%APPDATA%/MyCompanion/avatar/` (or `avatar/` in this project when running from source):

| File | Used when |
| --- | --- |
| `idle.gif` / `.png` / `.webp` | standing (required) |
| `walk.gif` | walking (optional, falls back to idle) |
| `hold.gif` | water reminder, holding a bottle (optional) |

Animated GIF/WebP/APNG with transparency work best. Restart the app after adding them.

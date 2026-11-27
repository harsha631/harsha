# How to use MyCompanion

MyCompanion is a small character that walks onto your screen to remind you to drink water, stretch and rest your eyes. It runs on Windows 10/11.

## 1. Install

**Option A: you were given the installer (`MyCompanion Setup <version>.exe`)**

1. Double-click the installer.
2. If Windows SmartScreen shows a warning, click **More info → Run anyway**. The installer isn't code-signed, which is why the warning appears.
3. Follow the steps. The app starts when setup finishes and adds a **MyCompanion** shortcut to your desktop and Start Menu.

**Option B: build it yourself from this code**

1. Install [Node.js](https://nodejs.org) (the LTS version) and [Git](https://git-scm.com).
2. Open PowerShell and run:
   ```powershell
   git clone https://github.com/harsha631/harsha.git MyCompanion
   cd MyCompanion
   npm install
   npm run dist
   ```
3. Run the installer it creates: `dist\MyCompanion Setup <version>.exe`.

   To try it without installing, run `npm start` instead of `npm run dist`.

## 2. First start

- The **Settings** window opens. Enter your name and pick a character: **Sakura**, **Kenji**, **Luna**, **Mumbo** or **Boo**.
- Set how often you want each reminder (water, stretch, eye break), then close the window.
- The app keeps running in the **system tray**. Look for the 💧 icon near the clock; it may be under the **^** arrow.

## 3. When a reminder comes

- The character walks in from the left and asks you, for example, to drink water.
- **Yes / Done:** they celebrate and run off to the right. Your count for today goes up.
- **Remind me later** (or no answer for a few minutes): they walk back sadly and will ask again later.
- **Eye break:** look at something about 20 feet (6 m) away until the 20-second countdown ends.

You can also:
- **click** the character to get a nod;
- **drag** the character around (their legs kick).

Reminders pause on their own while your PC is locked or you're away.

## 4. The tray menu

Right-click (or click) the 💧 tray icon to:

| Option | What it does |
| --- | --- |
| **Remind me now** | Shows a water, stretch or eye-break reminder right away |
| **Character** | Switches to a different character |
| **Pause / Resume reminders** | Stops or restarts reminders, e.g. during a meeting |
| **Hide / Show companion** | Hides the character or brings it back |
| **Settings…** | Changes your name, size, walking speed, reminder intervals, snooze length and start-with-Windows |
| **Quit** | Closes the app |

The first line of the menu shows today's counts for water, stretches and eye breaks.

## 5. Tips

- To keep the character on screen all the time, untick **Settings → General → Only show up for reminders**.
- Turn on **Start with Windows** in Settings so the reminders run every day.
- To uninstall, go to **Windows Settings → Apps → MyCompanion → Uninstall**.
- Your settings and stats are stored in `%APPDATA%\MyCompanion\`.

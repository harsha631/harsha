// Everything the companion says. Lines depend on the context (time of day, today's progress,
// snoozes, streaks) and are picked so the same one doesn't come back for a while, which makes him
// feel more like an assistant paying attention than a fixed script.
(function () {
  // ---- memory (per day, kept in this browser profile) ----------------------
  const today = () => new Date().toISOString().slice(0, 10);
  let mem = { date: today(), snoozes: {}, streak: 0, recent: {} };
  try {
    const saved = JSON.parse(localStorage.getItem('companion-lines') || 'null');
    if (saved) mem = { ...mem, ...saved };
  } catch {}
  const save = () => { try { localStorage.setItem('companion-lines', JSON.stringify(mem)); } catch {} };
  function fresh() {
    if (mem.date !== today()) { mem.date = today(); mem.snoozes = {}; mem.streak = 0; }
  }

  // Pick from a pool, avoiding the last few picks for the same key.
  function pick(key, pool) {
    const recent = mem.recent[key] || [];
    const options = pool.map((_, i) => i).filter((i) => !recent.includes(i));
    const choices = options.length ? options : pool.map((_, i) => i);
    const i = choices[Math.floor(Math.random() * choices.length)];
    mem.recent[key] = [...recent, i].slice(-Math.min(5, Math.max(1, pool.length - 1)));
    save();
    return pool[i];
  }

  const partOfDay = () => {
    const h = new Date().getHours();
    return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  };
  const greet = (n) => ({
    morning: [`Good morning, ${n} ☀️`, `Morning, ${n}!`, `Rise and shine, ${n} 🌤️`, `Hey ${n}, morning!`],
    afternoon: [`Hey ${n} 👋`, `Afternoon, ${n}!`, `Psst, ${n}…`, `Hi again, ${n}!`],
    evening: [`Evening, ${n} 🌆`, `Hey ${n}!`, `Still going, ${n}?`, `Hi ${n} 🌇`],
    night: [`Late one tonight, ${n}? 🌙`, `Hey night owl 🦉`, `Still up, ${n}?`, `Hi ${n} 🌙`],
  })[partOfDay()];
  const ord = (k) => `${k}${['th', 'st', 'nd', 'rd'][(k % 100 > 10 && k % 100 < 14) || k % 10 > 3 ? 0 : k % 10]}`;

  // ---- reminders -----------------------------------------------------------
  const ASK = {
    water(n, count, snoozes) {
      if (snoozes >= 2) return [pick('w-back2', [`Snooze #${snoozes}… 👀`, `Back again, ${n} 😅`, `Third time's the charm?`, `Okay, I'm persistent 😤`]),
        pick('w-backq2', ['Water. Now. Please? 🥺', 'Just one glass, I promise 💧', 'Your body really wants this one 💙', 'Tiny sip counts too!'])];
      if (snoozes === 1) return [pick('w-back1', [`I'm back, ${n} 👀`, 'Remember me? 😄', 'Round two!', 'Told you I’d come back 😉']),
        pick('w-backq1', ['Ready for that water now?', 'Did you drink water yet?', 'Glass of water time? 💧', 'Hydration check, take two 💧'])];
      if (count === 0) return [pick('w-g0', greet(n)),
        pick('w-q0', ['First glass of the day? 💧', 'Have you had any water yet?', 'Let’s start hydrating! 💧', 'Did you drink water?'])];
      return [pick('w-g', greet(n)), pick('w-q', [
        `Time for glass #${count + 1}? 💧`, 'Did you drink water?', 'Hydration check! 💧', 'Sip some water? 🥤',
        `${count} down, one more? 💧`, 'Your brain is 75% water, top it up 🧠', 'Quick water break?', 'Thirsty yet? 💧',
      ])];
    },
    stretch(n, count, snoozes) {
      if (snoozes >= 1) return [pick('s-back', ['Back for that stretch 🙆', `Come on ${n}, 30 seconds!`, 'Your back is still waiting 😅']),
        pick('s-backq', ['Stand up & reach high?', 'Just a quick stretch?', 'Roll those shoulders? 🔄'])];
      return [pick('s-g', [`${n}, stretch break!`, `Hey ${n}, time to move 🙆`, 'Desk posture alert! 🧍', 'Your spine called 📞', `Break time, ${n}!`]),
        pick('s-q', ['Stand up & reach high 🙆', 'Roll your shoulders back 🔄', 'Stretch those arms up high!', 'Stand up for 30 seconds?', 'Loosen up your neck & back'])];
    },
    eyes(n, count, snoozes) {
      if (snoozes >= 1) return [pick('e-back', ['Eye break, attempt two 👀', `Your eyes need this, ${n}`, 'Back for your eyes 👀']),
        pick('e-backq', ['Just 20 seconds?', 'Look away for 20s?', 'Quick eye break?'])];
      return [pick('e-g', [`Eye break, ${n} 👀`, 'Screens are tough on eyes 👀', '20-20-20 time!', `Hey ${n}, rest your eyes`, 'Blink check! 😉']),
        pick('e-q', ['Look 20 ft away for 20s', 'Look at something far away?', 'Give your eyes 20 seconds?', 'Rest your eyes for 20s?'])];
    },
  };

  const DONE = {
    water(count) {
      if (count >= 8) return pick('w-d8', [`${count} glasses! Hydration legend 🏆`, 'You smashed today’s water goal 🎉', `Glass #${count}! Overachiever 😎`]);
      if (count === 1) return pick('w-d1', ['First one done! 💙', 'Great start! 💧', 'That’s the spirit! 💙']);
      return pick('w-d', ['Nice! 💙', `That's ${count} today! 💧`, 'Hydrated & happy 💦', `${ord(count)} glass ✔️`, 'Hydration level rising 📈', 'Your cells say thanks 💙', 'Love that for you 💧']);
    },
    stretch: () => pick('s-d', ['Feels good! 💪', 'Nice and loose! ✨', 'Back says thank you 🙏', 'Posture: restored 🧍', 'Look at you go! 💪']),
    eyes: () => pick('e-d', ['Fresh eyes! ✨', 'Much better! 😌', 'Eyes recharged 🔋', 'Ahh, that’s better 😌', 'Back to it, refreshed! ✨']),
  };
  const STREAK = (k) => pick('streak', [`${k} in a row! 🔥`, `On a roll, ${k} straight 🔥`, `Streak: ${k} 🔥 keep it up!`]);

  const SNOOZE = (type, snoozes) => {
    if (snoozes >= 3) return pick('sn3', ['Okay… I’ll just wait 😔', 'Fine… I’m not giving up though 😤', 'Sigh… later then 😮‍💨', 'Your future self is sad too 😔']);
    if (type === 'water') return pick('sn-w', ['Okay… 😔', 'Aww, okay… 😔', 'I’ll bring it back soon 🥺', 'Fine… later then 😔', 'Don’t forget me 🥺']);
    return pick('sn', ['Okay… 😔', 'Aww, okay… 😔', 'Fine… later then 😔', 'I’ll be back 😔']);
  };
  const IGNORED = () => pick('ign', ['Guess you’re busy… I’ll come back 😔', 'I’ll ask again later… 😔', 'You seem focused. Later! 😔', 'Okay, I’ll try again soon 😔']);

  // ---- eye-break captions --------------------------------------------------
  const COUNTDOWN = () => ({
    far: pick('cd-far', ['Look far away 🌄', 'Find something far away 🏞️', 'Look out the window 🪟', 'Focus on the horizon 🌅']),
    relax: pick('cd-relax', ['Relax your eyes 😌', 'Close your eyes… 😌', 'Breathe in… and out 🌬️', 'Let them rest 😴']),
    almost: pick('cd-almost', ['Almost done! ✨', 'Just a few more… ✨', 'Nearly there! 💫']),
  });

  // ---- idle chatter --------------------------------------------------------
  function click(n, stats) {
    const w = stats.water || 0;
    const pool = [
      ...greet(n),
      `${w} glass${w === 1 ? '' : 'es'} of water today 💧`,
      'Hehe, that tickles!',
      'Keep going, you got this! 🚀',
      'Remember to blink 😉',
      'Posture check! 🧍',
      'Need anything? I’m right here 😊',
      'You’re doing great today ✨',
      'Shoulders down, jaw relaxed 😌',
    ];
    if (partOfDay() === 'night') pool.push('Don’t stay up too late 🌙', 'Sleep is a feature, not a bug 😴');
    if (partOfDay() === 'morning') pool.push('Big day ahead? 💪', 'Coffee doesn’t count as water ☕😉');
    if (w === 0) pool.push('No water yet today… just saying 👀');
    if (w >= 6) pool.push('Hydration champion today 🏆');
    return pick('click', pool);
  }
  const hello = (n) => pick('hello', [...greet(n).map((g) => `${g}`), `Hi ${n}! 👋`]);

  window.Lines = {
    ask(type, name, stats) {
      fresh();
      return ASK[type](name, stats[type] || 0, mem.snoozes[type] || 0);
    },
    done(type, stats) {
      fresh();
      mem.snoozes[type] = 0;
      mem.streak += 1;
      save();
      return mem.streak >= 3 && Math.random() < 0.5 ? STREAK(mem.streak) : DONE[type](stats[type] || 0);
    },
    snooze(type, ignored) {
      fresh();
      mem.snoozes[type] = (mem.snoozes[type] || 0) + 1;
      mem.streak = 0;
      save();
      return ignored ? IGNORED() : SNOOZE(type, mem.snoozes[type]);
    },
    buttons(type) {
      const yes = { water: ['YES', 'Yes! 💧', 'Just did!', 'Drinking now'], stretch: ['Done', 'Stretched! 💪', 'Did it'], eyes: ['Start 20s', 'Let’s do it', 'Start'] }[type];
      const later = ['Remind me later', 'In a bit', 'Not now', 'Later'];
      return { yes: pick(`yes-${type}`, yes), later: pick('later', later) };
    },
    countdown: COUNTDOWN,
    click,
    hello,
  };
})();

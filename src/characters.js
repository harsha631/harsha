// Character definitions shared by the overlay and the Settings picker.
//
// Every character is drawn on the same 140x240 canvas and must keep the same part ids
// (legL, legR, torso, armL, armR, armHold, bottle, head, eyes, pupils, mouth), because
// overlay.css animates those parts. Shoulders sit at (44,98)/(96,98), hips at (61,150)/(79,150).
(function () {
  // ---- chibi characters: big head, short body, thick outlines --------------------------
  // Same 140x240 canvas and part ids, but different joints (see `.chibi` rules in the CSS):
  // shoulders (46.5,128)/(93.5,128), hips (61,178)/(79,178), neck (70,118), eyes at y≈84.
  const OUT = '#3b2b2b';
  const ow = 'stroke="#3b2b2b" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';

  function cLeg(side, { pants, shoe, sole = '#ffffff' }) {
    const x = side === 'L' ? 55 : 72;
    const fx = side === 'L' ? 59 : 81;
    return `<rect x="${x}" y="172" width="13" height="44" rx="5" fill="${pants}" ${ow} />
      <ellipse cx="${fx}" cy="219" rx="11" ry="6.5" fill="${shoe}" ${ow} />
      <path d="M${fx - 9} 222 h18" stroke="${sole}" stroke-width="2.2" stroke-linecap="round" />`;
  }

  function cArm(side, { sleeve, skin, cuff }) {
    const x = side === 'L' ? 40 : 87;
    const hx = side === 'L' ? 46.5 : 93.5;
    return `<rect x="${x}" y="124" width="13" height="32" rx="6.5" fill="${sleeve}" ${ow} />
      ${cuff ? `<rect x="${x}" y="148" width="13" height="6" rx="3" fill="${cuff}" ${ow} />` : ''}
      <circle cx="${hx}" cy="160" r="7" fill="${skin}" ${ow} />`;
  }

  function cHoldArm(sleeve, skin) {
    return `<path d="M93 128 L111 146 L112 122" fill="none" stroke="${OUT}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M93 128 L111 146 L112 122" fill="none" stroke="${sleeve}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" />
      <g id="bottle">
        <rect x="104" y="72" width="17" height="44" rx="6" fill="#bfe6ff" ${ow} />
        <rect x="106.5" y="88" width="12" height="25" rx="4" fill="#5ab4f0" />
        <rect x="107" y="64" width="11" height="9" rx="2.5" fill="#2f3a46" ${ow} />
        <rect x="107.5" y="78" width="3" height="28" rx="1.5" fill="#fff" opacity=".75" />
      </g>
      <circle cx="112" cy="118" r="7.5" fill="${skin}" ${ow} />`;
  }

  function cFace(skin) {
    return `<rect x="63" y="108" width="14" height="14" fill="${skin}" />
      <circle cx="31" cy="86" r="6" fill="${skin}" ${ow} />
      <circle cx="109" cy="86" r="6" fill="${skin}" ${ow} />
      <ellipse cx="70" cy="80" rx="39" ry="37" fill="${skin}" ${ow} />`;
  }

  // big glossy eyes; the highlights are the "pupils" so they follow the gaze
  function cEyes(iris = '#2a2030') {
    return `<g id="eyes">
        <ellipse cx="56" cy="86" rx="6.5" ry="8" fill="${iris}" />
        <ellipse cx="84" cy="86" rx="6.5" ry="8" fill="${iris}" />
        <g id="pupils">
          <circle cx="58" cy="83" r="2.4" fill="#fff" /><circle cx="54.5" cy="89" r="1.1" fill="#fff" />
          <circle cx="86" cy="83" r="2.4" fill="#fff" /><circle cx="82.5" cy="89" r="1.1" fill="#fff" />
        </g>
      </g>`;
  }

  function cCheeks(color = '#f49aa8') {
    return `<ellipse cx="45" cy="98" rx="6" ry="3.6" fill="${color}" opacity=".75" />
      <ellipse cx="95" cy="98" rx="6" ry="3.6" fill="${color}" opacity=".75" />`;
  }

  const cMouth = (open) => open
    ? `<path id="mouth" d="M64 100 Q70 109 76 100 Z" fill="#c4505a" ${ow} />`
    : `<path id="mouth" d="M64 100 Q70 106 76 100" fill="none" ${ow} />`;

  const sakura = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${
    [0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-6" rx="4.6" ry="6.4" fill="#ffb3c7" stroke="#e5799a" stroke-width="1.2" transform="rotate(${a})" />`).join('')
  }<circle r="2.4" fill="#ffd54f" /></g>`;

  const star = (x, y, r, fill) => {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = (Math.PI / 5) * i - Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
      return `${(x + Math.cos(a) * rr).toFixed(1)},${(y + Math.sin(a) * rr).toFixed(1)}`;
    }).join(' ');
    return `<polygon points="${pts}" fill="${fill}" ${ow} />`;
  };

  const CHIBIS = [
    {
      id: 'sakura',
      name: 'Sakura',
      tagline: 'Little samurai with a cherry blossom',
      chibi: true,
      short: true,
      build() {
        const skin = '#ffe0c7', hair = '#5a3a26';
        return {
          backHead: `<path d="M98 50 Q130 54 122 104 Q118 128 106 132 Q114 104 100 80 Z" fill="${hair}" ${ow} />`,
          backBody: `<rect x="104" y="130" width="9" height="60" rx="4" fill="#8a5a34" ${ow} transform="rotate(28 108 160)" />`,
          legL: cLeg('L', { pants: '#33437a', shoe: '#ffffff', sole: '#c97a3a' }),
          legR: cLeg('R', { pants: '#33437a', shoe: '#ffffff', sole: '#c97a3a' }),
          torso: `<path d="M46 156 L94 156 L104 214 L36 214 Z" fill="#33437a" ${ow} />
            <path d="M58 162 L54 212 M70 162 V212 M82 162 L86 212" stroke="#27345f" stroke-width="2" />
            <rect x="46" y="118" width="48" height="44" rx="14" fill="#fff8ef" ${ow} />
            <path d="M56 118 L70 138 L84 118" fill="none" stroke="#f49aa8" stroke-width="4" />
            <rect x="44" y="148" width="52" height="11" rx="4" fill="#f49aa8" ${ow} />
            <path d="M82 158 l-3 14 M86 158 l3 14" stroke="#f49aa8" stroke-width="3.5" stroke-linecap="round" />
            ${sakura(84, 153, 0.6)}`,
          armL: cArm('L', { sleeve: '#fff8ef', skin }),
          armR: cArm('R', { sleeve: '#fff8ef', skin }),
          armHold: cHoldArm('#fff8ef', skin),
          head: `${cFace(skin)}
            <path d="M31 84 Q26 38 70 36 Q114 38 109 84 Q104 60 92 54 Q86 66 72 60 Q62 70 48 62 Q36 70 31 84 Z" fill="${hair}" ${ow} />
            ${sakura(96, 50)}
            ${cEyes()}${cCheeks()}${cMouth(false)}`,
        };
      },
    },

    {
      id: 'kenji',
      name: 'Kenji',
      tagline: 'Tiny ninja with a red headband',
      chibi: true,
      short: true,
      build() {
        const skin = '#f4cba8', suit = '#2e3448', suitDark = '#232838';
        return {
          backHead: `<path d="M34 64 Q18 70 10 84 Q22 80 32 74 Z M34 70 Q20 82 18 98 Q28 88 36 78 Z" fill="#d8323c" ${ow} />`,
          legL: cLeg('L', { pants: suit, shoe: '#1b1f2b', sole: '#8890a8' }),
          legR: cLeg('R', { pants: suit, shoe: '#1b1f2b', sole: '#8890a8' }),
          torso: `<rect x="46" y="118" width="48" height="60" rx="14" fill="${suit}" ${ow} />
            <path d="M56 118 L70 136 L84 118" fill="none" stroke="${suitDark}" stroke-width="3" />
            <rect x="44" y="150" width="52" height="9" rx="4" fill="#d8323c" ${ow} />
            ${star(80, 154, 6, '#c9cfdc')}`,
          armL: cArm('L', { sleeve: suit, skin, cuff: '#d8323c' }),
          armR: cArm('R', { sleeve: suit, skin, cuff: '#d8323c' }),
          armHold: cHoldArm(suit, skin),
          head: `${cFace(skin)}
            <path d="M31 80 Q28 38 70 38 Q112 38 109 80 Q100 58 70 58 Q40 58 31 80 Z" fill="#1d1a22" ${ow} />
            <path d="M46 40 l6 -10 l6 9 l6 -12 l6 12 l6 -9 l6 10" fill="#1d1a22" ${ow} />
            <path d="M32 66 Q70 52 108 66 L108 74 Q70 60 32 74 Z" fill="#d8323c" ${ow} />
            <rect x="64" y="60" width="12" height="9" rx="2" fill="#c9cfdc" ${ow} />
            ${cEyes('#1d2a44')}${cCheeks('#f2a0a0')}${cMouth(true)}`,
        };
      },
    },

    {
      id: 'luna',
      name: 'Luna',
      tagline: 'Little wizard with a starry hat',
      chibi: true,
      short: true,
      build() {
        const skin = '#ffe3cf', robe = '#6b4bc4', robeDark = '#5338a3', hair = '#e8b85c';
        return {
          backHead: `<path d="M34 70 Q24 120 40 140 L60 132 Z M106 70 Q116 120 100 140 L80 132 Z" fill="${hair}" ${ow} />`,
          backBody: `<path d="M44 124 Q30 180 36 214 L104 214 Q110 180 96 124 Z" fill="${robeDark}" ${ow} />`,
          legL: cLeg('L', { pants: '#3b2f6b', shoe: '#ff8fb1', sole: '#ffffff' }),
          legR: cLeg('R', { pants: '#3b2f6b', shoe: '#ff8fb1', sole: '#ffffff' }),
          torso: `<path d="M46 122 Q70 116 94 122 L100 194 Q70 200 40 194 Z" fill="${robe}" ${ow} />
            <path d="M70 124 V194" stroke="${robeDark}" stroke-width="2" />
            ${star(58, 168, 4, '#ffd54f')}${star(84, 150, 3.4, '#ffd54f')}${star(80, 182, 3, '#ffd54f')}
            <circle cx="70" cy="126" r="4" fill="#ffd54f" ${ow} />`,
          armL: cArm('L', { sleeve: robe, skin, cuff: '#ffd54f' }) + `<path d="M46 160 L30 186" stroke="#7a4a2a" stroke-width="4" stroke-linecap="round" />${star(29, 189, 5, '#ffd54f')}`,
          armR: cArm('R', { sleeve: robe, skin, cuff: '#ffd54f' }),
          armHold: cHoldArm(robe, skin),
          head: `${cFace(skin)}
            <path d="M31 84 Q28 44 70 44 Q112 44 109 84 Q100 62 84 60 Q74 70 62 62 Q44 64 31 84 Z" fill="${hair}" ${ow} />
            <path d="M26 54 Q70 36 114 54 Q118 60 112 62 Q70 50 28 62 Q22 60 26 54 Z" fill="${robeDark}" ${ow} />
            <path d="M38 54 Q60 4 96 6 Q86 16 84 26 Q92 40 102 52 Q70 42 38 54 Z" fill="${robe}" ${ow} />
            ${star(62, 30, 5, '#ffd54f')}${star(80, 40, 3.5, '#ffd54f')}
            ${cEyes('#3a2560')}${cCheeks()}${cMouth(true)}`,
        };
      },
    },

    {
      id: 'mumbo',
      name: 'Mumbo',
      tagline: 'Friendly little mummy',
      chibi: true,
      cls: 'mummy',
      build(P) {
        const wrap = '#f3e8cf', line = '#d6c49c', out = '#4a3a4a';
        const so = `stroke="${out}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
        // soft bandage stripes, clipped to the shape they wrap
        const stripes = (clip, y0, y1, n, x0 = 0, x1 = 140) => `<g clip-path="url(#${P(clip)})">${Array.from({ length: n }, (_, i) => {
          const y = y0 + ((i + 0.5) * (y1 - y0)) / n;
          const tilt = i % 2 ? 3 : -3;
          return `<path d="M${x0} ${y + tilt} Q70 ${y - tilt} ${x1} ${y + tilt * 0.4}" stroke="${line}" stroke-width="2.2" fill="none" />`;
        }).join('')}</g>`;
        const limb = (id, x, y, w, h, n = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${wrap}" ${so} />
          <clipPath id="${P(id)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" /></clipPath>${stripes(id, y, y + h, n, x, x + w)}`;
        return {
          defs: `<clipPath id="${P('mhead')}"><circle cx="70" cy="96" r="41" /></clipPath>
            <clipPath id="${P('mbody')}"><rect x="47" y="128" width="50" height="66" rx="20" /></clipPath>`,
          back: `<path d="M52 186 Q36 204 10 208 Q4 209 6 214 Q8 217 14 215 Q42 212 60 194" fill="${wrap}" ${so} />
            <path d="M18 210 l-1 5 M28 207 l1 5 M38 203 l1 5" stroke="${line}" stroke-width="1.8" stroke-linecap="round" />`,
          legL: limb('mlegl', 55, 186, 15, 32),
          legR: limb('mlegr', 74, 186, 15, 32),
          torso: `<rect x="47" y="128" width="50" height="66" rx="20" fill="${wrap}" ${so} />${stripes('mbody', 128, 194, 6)}`,
          armL: limb('marml', 40, 138, 13, 30),
          // the other arm reaches forward, zombie style
          armR: limb('marmr', 84, 142, 44, 16, 1) + `<path d="M124 145 v10" stroke="${line}" stroke-width="2" />`,
          armHold: `<path d="M92 146 L112 150 L116 124" fill="none" stroke="${out}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M92 146 L112 150 L116 124" fill="none" stroke="${wrap}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" />
            <g id="bottle">
              <rect x="108" y="76" width="17" height="44" rx="6" fill="#bfe6ff" ${so} />
              <rect x="110.5" y="92" width="12" height="25" rx="4" fill="#5ab4f0" />
              <rect x="111" y="68" width="11" height="9" rx="2.5" fill="#2f3a46" ${so} />
              <rect x="111.5" y="82" width="3" height="28" rx="1.5" fill="#fff" opacity=".75" />
            </g>
            <circle cx="116" cy="122" r="8" fill="${wrap}" ${so} />`,
          head: `<circle cx="70" cy="96" r="41" fill="${wrap}" ${so} />
            ${stripes('mhead', 56, 128, 6)}
            <path d="M88 58 Q90 36 106 34 Q118 36 114 48 Q110 54 104 48" fill="none" stroke="${out}" stroke-width="7.5" stroke-linecap="round" />
            <path d="M88 58 Q90 36 106 34 Q118 36 114 48 Q110 54 104 48" fill="none" stroke="${wrap}" stroke-width="3.5" stroke-linecap="round" />
            <path d="M30 86 Q70 74 111 84 L111 104 Q70 96 30 106 Z" fill="#2b2340" clip-path="url(#${P('mhead')})" />
            <path d="M30 86 Q70 74 111 84 M111 104 Q70 96 30 106" stroke="${out}" stroke-width="3" fill="none" clip-path="url(#${P('mhead')})" />
            <g id="eyes">
              <circle cx="84" cy="94" r="11" fill="#b8f26a" opacity=".3" /><circle cx="104" cy="94" r="10" fill="#b8f26a" opacity=".3" />
              <circle cx="84" cy="94" r="7" fill="#c9f77e" /><circle cx="104" cy="94" r="6.5" fill="#c9f77e" />
              <g id="pupils"><circle cx="84" cy="93" r="3.4" fill="#f4ffd6" /><circle cx="104" cy="93" r="3.2" fill="#f4ffd6" /></g>
            </g>
            <ellipse cx="60" cy="112" rx="6" ry="3.4" fill="#f4a3b4" opacity=".8" />
            <ellipse cx="104" cy="112" rx="6" ry="3.4" fill="#f4a3b4" opacity=".8" />
            <path id="mouth" d="M80 114 Q86 119 92 114" fill="none" stroke="${out}" stroke-width="2.6" stroke-linecap="round" />
            <ellipse cx="48" cy="70" rx="9" ry="5" fill="#ffffff" opacity=".6" transform="rotate(-30 48 70)" />`,
        };
      },
    },

    {
      id: 'boo',
      name: 'Boo',
      tagline: 'Cuddly ghost with a candy bucket',
      chibi: true,
      cls: 'ghost',
      build() {
        const sheet = '#f6f2ff', edge = '#8a7fd0';
        const ew = `stroke="${edge}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"`;
        return {
          // ghosts float: no legs
          legL: '',
          legR: '',
          back: `<ellipse cx="70" cy="150" rx="62" ry="72" fill="#b9a8ff" opacity=".18" />`,
          torso: `<path d="M26 152 Q24 86 70 84 Q116 86 114 152 L116 206 Q110 216 101 209 Q94 218 85 210 Q78 218 70 210 Q62 218 55 210 Q46 218 39 209 Q30 216 24 206 Z" fill="${sheet}" ${ew} />
            <path d="M48 196 q4 -10 0 -20 M94 196 q4 -10 0 -20" stroke="#ddd6f5" stroke-width="2.6" fill="none" stroke-linecap="round" />
            <g transform="translate(110 182)">
              <path d="M-6 -12 Q6 -28 18 -12" fill="none" stroke="#6b5a8a" stroke-width="2.2" />
              <circle cx="0" cy="-13" r="4.2" fill="#7a5ac8" /><circle cx="8" cy="-15" r="4.2" fill="#5bd16f" /><circle cx="14" cy="-12" r="3.6" fill="#ff6b9a" />
              <path d="M-10 -11 L24 -11 L21 13 Q7 18 -7 13 Z" fill="#ff9a3c" stroke="#c4651e" stroke-width="2.2" stroke-linejoin="round" />
              <path d="M-1 -4 l3.5 -3.5 l3.5 3.5 Z M9 -4 l3.5 -3.5 l3.5 3.5 Z" fill="#7a3a10" />
              <path d="M-1 4 Q7 11 15 4 l-3.2 2 l-2 -2 l-2.6 2.2 l-2.4 -2.2 l-2.4 2 Z" fill="#7a3a10" />
            </g>`,
          armL: `<path d="M27 146 Q12 150 15 162 Q20 170 29 162" fill="${sheet}" ${ew} />`,
          armR: `<path d="M113 146 Q128 150 125 162 Q120 170 111 162" fill="${sheet}" ${ew} />`,
          armHold: `<path d="M113 146 Q130 134 124 120 Q118 114 110 124" fill="${sheet}" ${ew} />
            <g id="bottle">
              <rect x="110" y="80" width="17" height="44" rx="6" fill="#bfe6ff" stroke="#3b2b2b" stroke-width="2.6" stroke-linejoin="round" />
              <rect x="112.5" y="96" width="12" height="25" rx="4" fill="#5ab4f0" />
              <rect x="113" y="72" width="11" height="9" rx="2.5" fill="#2f3a46" stroke="#3b2b2b" stroke-width="2.6" stroke-linejoin="round" />
            </g>`,
          head: `<ellipse cx="50" cy="104" rx="12" ry="6" fill="#ffffff" transform="rotate(-30 50 104)" />
            <g id="eyes">
              <ellipse cx="58" cy="132" rx="6" ry="7.5" fill="#2a2030" />
              <ellipse cx="82" cy="132" rx="6" ry="7.5" fill="#2a2030" />
              <g id="pupils"><circle cx="59.5" cy="129" r="2.4" fill="#fff" /><circle cx="83.5" cy="129" r="2.4" fill="#fff" /></g>
            </g>
            <ellipse cx="46" cy="146" rx="7" ry="4" fill="#f6a9c0" opacity=".9" />
            <ellipse cx="94" cy="146" rx="7" ry="4" fill="#f6a9c0" opacity=".9" />
            <path id="mouth" d="M64 145 Q70 151 76 145" fill="none" stroke="#2a2030" stroke-width="2.8" stroke-linecap="round" />`,
        };
      },
    },
  ];

  // ---- characters -------------------------------------------------------------

  const CHARACTERS = [
    {
      id: 'mymodel',
      name: 'My 3D model',
      tagline: 'Your imported .glb model & animations',
      // Rendered by model3d.js from the files in %APPDATA%/MyCompanion/models.
      kind: 'model',
    },

    ...CHIBIS,
  ];

  // "Short" chibis: a slightly bigger head sitting lower, a shorter body and stubbier legs.
  // Joints move accordingly (see `.short` rules in the CSS).
  const T_HEAD = 'translate(0 18) translate(70 80) scale(1.05) translate(-70 -80)';
  const T_BODY = 'translate(0 18) translate(0 118) scale(1 0.85) translate(0 -118)';
  const T_LEGS = 'translate(0 14) translate(0 172) scale(1 0.75) translate(0 -172)';
  const wrapIn = (t, svg) => (svg ? `<g transform="${t}">${svg}</g>` : '');
  function shorten(p) {
    return {
      ...p,
      back: wrapIn(T_BODY, p.backBody) + wrapIn(T_HEAD, p.backHead) + (p.back || ''),
      legL: wrapIn(T_LEGS, p.legL),
      legR: wrapIn(T_LEGS, p.legR),
      torso: wrapIn(T_BODY, p.torso),
      armL: wrapIn(T_BODY, p.armL),
      armR: wrapIn(T_BODY, p.armR),
      armHold: wrapIn('translate(0 18)', p.armHold),
      head: wrapIn(T_HEAD, p.head),
    };
  }

  let uid = 0;

  // Returns the SVG markup for a character. Pattern ids get a unique suffix so several
  // characters can be drawn on one page (the Settings picker).
  function renderCharacter(id) {
    const def = CHARACTERS.find((c) => c.id === id) || CHARACTERS.find((c) => c.id === 'sakura');
    if (def.kind === '3d' || def.kind === 'model') return `<canvas class="char char3d" data-kind="${def.kind}"></canvas>`;
    if (def.images) return `<img class="char char-img" src="${def.images.idle}" alt="" draggable="false">`;
    const n = ++uid;
    let parts = def.build((name) => `${name}-${n}`);
    if (def.short) parts = shorten(parts);
    return `<svg class="char${def.chibi ? ' chibi' : ''}${def.short ? ' short' : ''}${def.cls ? ' ' + def.cls : ''}" viewBox="0 0 140 240" xmlns="http://www.w3.org/2000/svg">
      <defs>${parts.defs || ''}</defs>
      <ellipse id="shadow" cx="70" cy="230" rx="34" ry="6" fill="#000" opacity=".25" />
      <g id="body">
        ${parts.back || ''}
        <g id="legL">${parts.legL}</g>
        <g id="legR">${parts.legR}</g>
        <g id="torso">${parts.torso}</g>
        <g id="armL">${parts.armL}</g>
        <g id="armR">${parts.armR}</g>
        <g id="armHold">${parts.armHold}</g>
        <g id="head">${parts.head}</g>
      </g>
    </svg>`;
  }

  window.CHARACTERS = CHARACTERS.map(({ id, name, tagline, kind }) => ({ id, name, tagline, kind }));
  window.renderCharacter = renderCharacter;
  window.characterKind = (id) => (CHARACTERS.find((c) => c.id === id) || {}).kind || 'svg';
  window.is3DCharacter = (id) => ['3d', 'model'].includes(window.characterKind(id));
  window.characterImages = (id) => {
    const def = CHARACTERS.find((c) => c.id === id) || CHARACTERS.find((c) => c.id === 'sakura');
    return def.images ? { ...def.images } : null;
  };
})();

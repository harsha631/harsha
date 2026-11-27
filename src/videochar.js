// Plays a video character (see videopacks.js): transparent WebM clips swapped without a flash,
// with per-pixel hit testing so clicks only land on the visible character.
(function () {
  function createVideoCharacter(container, { packId, roles, read }) {
    container.innerHTML = '<video muted playsinline preload="auto"></video><video muted playsinline preload="auto"></video>';
    const els = [...container.querySelectorAll('video')];
    els.forEach((v) => { v.style.visibility = 'hidden'; });
    let front = 0; // index of the visible element
    let token = 0;
    let paused = false;
    const urls = {};
    let disposed = false;

    // Clips are loaded once as blobs (same-origin, so frames can be read for hit testing).
    const ready = (async () => {
      for (const role of roles) {
        const data = await read(packId, role);
        if (disposed) return;
        if (data) urls[role] = URL.createObjectURL(new Blob([data], { type: 'video/webm' }));
      }
    })();

    const has = (role) => !!urls[role] || roles.includes(role);

    // Starts a clip. Resolves when it ends (or right away for a loop). A newer play() cancels it.
    async function play(role, { loop = false } = {}) {
      await ready;
      if (disposed || !urls[role]) return false;
      const my = ++token;
      const next = els[1 - front];
      next.loop = loop;
      if (next.src !== urls[role]) next.src = urls[role];
      next.currentTime = 0;
      await new Promise((res) => {
        if (next.readyState >= 2) return res();
        next.addEventListener('loadeddata', res, { once: true });
        next.addEventListener('error', res, { once: true });
      });
      if (my !== token) return false;
      try { await next.play(); } catch {}
      if (my !== token) return false;
      // swap once the new clip is actually showing frames
      const cur = els[front];
      next.style.visibility = 'visible';
      cur.style.visibility = 'hidden';
      cur.pause();
      front = 1 - front;
      if (paused) next.pause();
      if (loop) return true;
      await new Promise((res) => {
        const done = () => { next.removeEventListener('ended', done); clearInterval(watch); res(); };
        next.addEventListener('ended', done);
        // also stop waiting if another clip took over
        const watch = setInterval(() => { if (my !== token) done(); }, 200);
      });
      return my === token;
    }

    function stop() {
      token++;
      els.forEach((v) => { v.pause(); v.style.visibility = 'hidden'; });
    }

    function setPaused(p) {
      paused = p;
      const v = els[front];
      if (p) v.pause();
      else if (v.style.visibility === 'visible' && (v.loop || !v.ended)) v.play().catch(() => {});
    }

    // ---- reading the current frame (alpha) ----
    const probe = document.createElement('canvas');
    probe.width = 160;
    probe.height = 90;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    let probeAt = 0, probeData = null;
    function frame() {
      const v = els[front];
      if (v.style.visibility !== 'visible' || !v.videoWidth) return null;
      const now = performance.now();
      if (!probeData || now - probeAt > 100) {
        probe.height = Math.max(1, Math.round(160 * v.videoHeight / v.videoWidth));
        pctx.clearRect(0, 0, probe.width, probe.height);
        try {
          pctx.drawImage(v, 0, 0, probe.width, probe.height);
          probeData = pctx.getImageData(0, 0, probe.width, probe.height);
        } catch { probeData = null; }
        probeAt = now;
      }
      return probeData;
    }

    function hitTest(clientX, clientY) {
      const r = container.getBoundingClientRect();
      if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return false;
      const f = frame();
      if (!f) return false;
      const x = Math.floor(((clientX - r.left) / r.width) * f.width);
      const y = Math.floor(((clientY - r.top) / r.height) * f.height);
      // a little tolerance around the figure
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= f.width || yy >= f.height) continue;
        if (f.data[(yy * f.width + xx) * 4 + 3] > 60) return true;
      }
      return false;
    }

    // Where the character is inside the frame (0..1), for placing the speech bubble.
    function bbox() {
      probeData = null;
      const f = frame();
      if (!f) return null;
      let x0 = f.width, x1 = -1, y0 = f.height, y1 = -1;
      for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) {
        if (f.data[(y * f.width + x) * 4 + 3] > 60) {
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      if (x1 < 0) return null;
      return { left: x0 / f.width, right: (x1 + 1) / f.width, top: y0 / f.height, bottom: (y1 + 1) / f.height };
    }

    const aspect = async () => {
      await ready;
      const v = els[front].videoWidth ? els[front] : els[1 - front];
      if (v.videoWidth) return v.videoWidth / v.videoHeight;
      return new Promise((res) => {
        const probeV = document.createElement('video');
        probeV.muted = true;
        probeV.src = urls.idle || urls.entry;
        probeV.addEventListener('loadedmetadata', () => res(probeV.videoWidth / probeV.videoHeight || 16 / 9), { once: true });
        probeV.addEventListener('error', () => res(16 / 9), { once: true });
      });
    };

    function dispose() {
      disposed = true;
      stop();
      els.forEach((v) => v.removeAttribute('src'));
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
    }

    return { ready, has, play, stop, setPaused, hitTest, bbox, aspect, dispose };
  }

  window.createVideoCharacter = createVideoCharacter;
})();

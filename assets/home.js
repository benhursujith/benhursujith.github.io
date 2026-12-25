/* The home page: the recordings, the growth line, the theme.
   Wide screens have one phone that plays the product being read; on phones each product carries its own close-up. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const V = '?v=7';                                                // bump after re-making a recording (and in index.html)
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const auto = motion && !(navigator.connection && navigator.connection.saveData);
  const wide = matchMedia('(min-width: 901px)');

  /* ---------- Reading a recording without the video player ----------
     An iPhone in Low Power Mode won't start a video by itself, however silent; some in-app browsers won't either. There the page
     takes the same file apart, decodes it with WebCodecs and draws it on a canvas. The files are made for it (tools/record.py):
     one H.264 track, no reordered frames, a steady frame rate. */
  function unpack(buf) {
    const d = new DataView(buf), u = (o) => d.getUint32(o);
    const boxes = ([from, to]) => {
      const found = {};
      for (let o = from; o + 8 <= to;) {
        const size = u(o), type = String.fromCharCode(d.getUint8(o + 4), d.getUint8(o + 5), d.getUint8(o + 6), d.getUint8(o + 7));
        if (!found[type]) found[type] = [o + 8, o + size];
        if (size < 8) break;
        o += size;
      }
      return found;
    };
    const mdia = boxes(boxes(boxes(boxes([0, buf.byteLength]).moov).trak).mdia), t = boxes(boxes(mdia.minf).stbl);
    const entry = t.stsd[0] + 8, [a, b] = boxes([entry + 86, entry + u(entry)]).avcC, description = new Uint8Array(buf, a, b - a);
    const keys = new Set(Array.from({ length: u(t.stss[0] + 4) }, (_, i) => u(t.stss[0] + 8 + i * 4)));
    const frames = [], count = u(t.stsz[0] + 8), chunks = u(t.stco[0] + 4), runs = u(t.stsc[0] + 4);
    for (let c = 0, r = 0; c < chunks; c++) {
      while (r + 1 < runs && u(t.stsc[0] + 8 + (r + 1) * 12) <= c + 1) r++;
      for (let at = u(t.stco[0] + 8 + c * 4), k = u(t.stsc[0] + 12 + r * 12); k-- && frames.length < count;) {
        const size = u(t.stsz[0] + 12 + frames.length * 4);
        frames.push({ data: new Uint8Array(buf, at, size), type: keys.has(frames.length + 1) ? 'key' : 'delta' });
        at += size;
      }
    }
    return {
      frames, step: 1e6 * u(t.stts[0] + 12) / u(mdia.mdhd[0] + 12),  // microseconds a frame
      config: {
        codec: `avc1.${[1, 2, 3].map((i) => description[i].toString(16).padStart(2, '0')).join('')}`, description,
        codedWidth: d.getUint16(entry + 32), codedHeight: d.getUint16(entry + 34), optimizeForLatency: true,
      },
    };
  }

  async function reel(url, canvas) {
    const { frames, step, config } = unpack(await (await fetch(url)).arrayBuffer());
    if (!(await VideoDecoder.isConfigSupported(config)).supported) throw new Error('unsupported');
    const box = canvas.parentElement.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 3);
    canvas.width = Math.min(config.codedWidth, Math.round(box.width * dpr));
    canvas.height = Math.round(canvas.width * config.codedHeight / config.codedWidth);
    const pen = canvas.getContext('2d');
    let dec, ready = [], next = 0, start = 0, raf = 0;
    const open = () => {
      ready.forEach((f) => f.close()); ready = []; next = 0; start = 0;
      if (dec && dec.state !== 'closed') dec.close();
      dec = new VideoDecoder({ output: (f) => ready.push(f), error: () => {} });
      dec.configure(config);
    };
    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      if (dec.state === 'closed') open();                          // the phone took the decoder back while we were away
      while (ready.length + dec.decodeQueueSize < 6) {
        const { type, data } = frames[next % frames.length];
        dec.decode(new EncodedVideoChunk({ type, data, timestamp: Math.round(next++ * step) }));
      }
      if (!ready.length) return;
      if (!start || now * 1000 - start - ready[0].timestamp > 4e5) start = now * 1000 - ready[0].timestamp;
      let frame = null;
      while (ready.length && ready[0].timestamp <= now * 1000 - start) { if (frame) frame.close(); frame = ready.shift(); }
      if (frame) { pen.drawImage(frame, 0, 0, canvas.width, canvas.height); frame.close(); }
    };
    open();
    return {
      play() { if (!raf) { start = 0; raf = requestAnimationFrame(draw); } },
      pause() { cancelAnimationFrame(raf); raf = 0; },
      rewind() { this.pause(); open(); },
    };
  }

  /* ---------- One recording ----------
     box holds its first frame, then the video over it. hold: { held }, whether the visitor has paused it. */
  const running = new Set();
  function film(box, path, hold, label) {
    const url = `${path}.mp4${V}`;
    let pic = $('img', box), v, own, opening, on = false;
    if (!pic) box.append(pic = Object.assign(new Image(), { alt: '' }));
    if (hold.held) { pic.loading = 'lazy'; pic.src = `${path}.jpg${V}`; }          // nothing moves by itself: its best moment
    else if (!pic.getAttribute('src')) pic.src = `${path}-0.jpg${V}`;
    const decode = async () => {
      if (opening) return;
      opening = true;
      const canvas = document.createElement('canvas');
      box.append(canvas);
      try { own = await reel(url, canvas); if (on && !hold.held) own.play(); } catch (e) { canvas.remove(); hold.held = true; label(); }
    };
    const it = {
      load() {
        if (v) return;
        v = document.createElement('video');
        v.muted = v.defaultMuted = v.playsInline = v.loop = true;
        v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = url;
        // the picture underneath is the first frame, so there is nothing to show until the video moves
        v.style.opacity = 0;
        v.addEventListener('playing', () => { v.style.opacity = 1; });
        box.append(v);
      },
      play() {
        on = true; running.add(it);
        if (hold.held) return;
        it.load();
        if (own) own.play();
        else if (!opening) v.play().catch((e) => { if (on && e.name === 'NotAllowedError') decode(); });
      },
      pause() { on = false; running.delete(it); if (v) v.pause(); if (own) own.pause(); },
      rest() { if (v) v.pause(); if (own) own.pause(); },          // paused by the visitor or the tab, still the one in view
      rewind() { it.pause(); if (v && v.currentTime) v.currentTime = 0; if (own) own.rewind(); },
    };
    return it;
  }
  const again = () => running.forEach((f) => (document.hidden ? f.rest() : f.play()));
  document.addEventListener('visibilitychange', again);
  addEventListener('pageshow', (e) => { if (e.persisted) again(); });

  const mark = (button, hold, name) => {
    button.classList.toggle('is-paused', hold.held);
    button.setAttribute('aria-label', `${hold.held ? 'Play' : 'Pause'} the ${name} recording`);
  };

  /* ---------- Phones: each product's own close-up plays while it crosses the middle of the screen ---------- */
  const cuts = new Map();
  $$('.cut').forEach((box) => {
    const hold = { held: !auto }, name = box.closest('.job').dataset.name, label = () => mark(box, hold, name);
    const f = film(box, `assets/media/cuts/${box.dataset.cut}`, hold, label);
    cuts.set(box, f); label();
    box.addEventListener('click', () => { hold.held = !hold.held; label(); if (hold.held) f.rest(); else f.play(); });
  });
  const near = new IntersectionObserver((es) => es.forEach((e) => { const f = cuts.get(e.target); if (!e.isIntersecting) f.rewind(); else if (auto) f.load(); }), { rootMargin: '90% 0px' });
  const middle = new IntersectionObserver((es) => es.forEach((e) => cuts.get(e.target)[e.isIntersecting ? 'play' : 'pause']()), { rootMargin: '-50% 0px -50% 0px' });
  cuts.forEach((f, box) => { near.observe(box); middle.observe(box); });

  /* ---------- Wide: the phone beside the words. Its screen moves on with the page, one app pushing the last one off ---------- */
  const phone = $('[data-phone]'), glass = $('.phone1-screen', phone), stops = $$('.reel [data-clip]');
  const hold = { held: !auto }, reels = new Map();
  let now = null, seen = false, wait = 0;
  const get = (el) => {
    const { clip, name } = el.dataset;
    if (!reels.has(clip)) {
      const box = document.createElement('span');
      box.className = 'film';
      glass.append(box);
      reels.set(clip, { box, name, at: stops.indexOf(el), film: film(box, `assets/media/demos/${clip}`, hold, () => mark(phone, hold, now.name)) });
    }
    return reels.get(clip);
  };
  const settle = (r) => { r.box.getAnimations().forEach((a) => a.cancel()); if (r !== now) { r.box.classList.remove('on'); r.film.rewind(); } };
  const show = (el) => {
    const r = get(el), old = now;
    if (r === old) return;
    now = r;
    reels.forEach((x) => { if (x !== old) settle(x); });
    r.box.classList.add('on');
    mark(phone, hold, r.name);
    if (old) {
      old.film.pause();
      if (motion) {
        const up = r.at > old.at ? 1 : -1, move = (box, from, to) => box.animate([{ transform: `translateY(${from * 100}%)` }, { transform: `translateY(${to * 100}%)` }], { duration: 620, easing: 'cubic-bezier(.32, .72, 0, 1)', fill: 'both' });
        move(old.box, 0, -up);
        move(r.box, up, 0).onfinish = () => { settle(old); settle(r); };
      } else settle(old);
    }
    if (seen) r.film.play();
    const after = stops.slice(r.at + 1).find((s) => s.dataset.clip !== el.dataset.clip);
    if (after && auto) get(after).film.load();
  };
  const reading = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting || !wide.matches) return;
    clearTimeout(wait);
    wait = setTimeout(() => show(e.target), now ? 120 : 0);        // passing one by on the way to another doesn't count
  }), { rootMargin: '-50% 0px -50% 0px' });
  stops.forEach((el) => reading.observe(el));
  wide.addEventListener('change', () => { if (wide.matches && !now) show(stops[0]); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (now) now.film[seen ? 'play' : 'pause'](); }).observe(phone);
  phone.addEventListener('click', () => { hold.held = !hold.held; mark(phone, hold, now.name); if (hold.held) now.film.rest(); else now.film.play(); });

  /* ---------- Nurses on the app ---------- */
  const chart = $('[data-chart]');
  if (chart && window.MIS) {
    const d = window.MIS.nurses, W = 620, H = 226, B = 6, T = 8, max = d[d.length - 1];
    const x = (i) => (i / (d.length - 1)) * (W - 8), y = (v) => T + (1 - v / max) * (H - T - B);
    chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="0" x2="${W}" y1="${H - B + 0.5}" y2="${H - B + 0.5}"/>
      <path d="M${d.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}"/><circle cx="${x(d.length - 1)}" cy="${y(max)}" r="6"/></svg><p aria-hidden="true"><span>March</span><span>November</span></p>`;
  }

  /* ---------- Theme ---------- */
  const root = document.documentElement, btn = $('[data-theme-toggle]');
  const theme = () => root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const word = () => { btn.textContent = theme() === 'dark' ? 'Switch to light' : 'Switch to dark'; };
  btn.addEventListener('click', () => {
    root.dataset.theme = theme() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { /* private window */ }
    word();
  });
  word();
})();

/* The home page: the phone that follows the words, the recordings on small screens, the growth line, the theme. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const MEDIA = 'assets/media/demos/', V = '?v=5';               // bump V after re-making a recording
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wide = matchMedia('(min-width: 901px)');

  const film = (name) => {
    const v = document.createElement('video');
    v.muted = v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.preload = 'none';
    v.poster = `${MEDIA}${name}.jpg${V}`;
    v.dataset.src = `${MEDIA}${name}.mp4${V}`;
    return v;
  };
  const roll = (v) => {
    if (!v.getAttribute('src')) v.src = v.dataset.src;
    return v.play();
  };

  // One screen that plays a list of recordings in order and starts again; press it to pause.
  function player(box, screen, name) {
    let films = [], at = 0, on = false, held = still;
    const label = () => {
      box.classList.toggle('is-paused', held);
      box.setAttribute('aria-label', `${held ? 'Play' : 'Pause'} the ${name} recording`);
    };
    const go = () => {
      films.forEach((v, i) => { v.classList.toggle('on', i === at); if (i !== at) v.pause(); });
      if (on && !held && films.length) roll(films[at]).catch((e) => { if (e.name === 'NotAllowedError') { held = true; label(); } });
    };
    const api = {
      load(names, called) {
        name = called;
        const old = films;
        films = names.map(film);
        at = 0;
        films.forEach((v, i) => {
          v.loop = films.length === 1;
          v.addEventListener('ended', () => { if (films[i] !== v) return; at = (i + 1) % films.length; films[at].currentTime = 0; go(); });
          screen.append(v);
        });
        old.forEach((v) => { v.pause(); v.classList.remove('on'); setTimeout(() => v.remove(), 500); });
        void screen.offsetWidth;                                   // so the new one fades in over the old
        label(); go();
      },
      play() { on = true; go(); },
      pause() { on = false; films.forEach((v) => v.pause()); },
    };
    box.addEventListener('click', () => {
      held = !held; label();
      if (held) films.forEach((v) => v.pause()); else { on = true; go(); }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) films.forEach((v) => v.pause()); else go(); });
    return api;
  }

  /* ---------- Wide: the phone beside the words ---------- */
  const phone = $('[data-phone]');
  const main = player(phone, $('.phone1-screen', phone), '');
  let now = '';
  const show = (el) => {
    if (!el.dataset.clip || el.dataset.clip === now) return;
    now = el.dataset.clip;
    main.load(now.split(' '), el.dataset.name || 'CarePilot');
  };
  const reel = $('[data-reel]');
  const middle = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting && wide.matches) show(e.target); }), { rootMargin: '-50% 0px -50% 0px' });
  $$('.hello, .job', reel).forEach((el) => middle.observe(el));
  wide.addEventListener('change', () => { if (wide.matches && !now) show($('.hello', reel)); });
  new IntersectionObserver(([e]) => (e.isIntersecting && wide.matches ? main.play() : main.pause())).observe(phone);

  /* ---------- Small screens and the row below: each thing carries its own recording ---------- */
  const seen = new IntersectionObserver((es) => es.forEach((e) => e.target.film[e.intersectionRatio >= 0.3 ? 'play' : 'pause']()), { threshold: [0, 0.3] });
  $$('.job[data-name], .side-row article').forEach((el) => {
    const box = document.createElement('button');
    box.type = 'button';
    box.className = 'shot';
    const p = box.film = player(box, box, el.dataset.name);
    p.load(el.dataset.clip.split(' '), el.dataset.name);
    el.append(box);
    seen.observe(box);
  });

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

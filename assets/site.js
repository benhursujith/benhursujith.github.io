/* Sujith Benhur — site behaviour. No framework. */
(() => {
  const root = document.documentElement;
  // the articles open in iframes, which a page reload doesn't refresh; a new release gets new article URLs
  const BUILD = (document.currentScript?.src.match(/[?&]v=(\w+)/) || [])[1] || '0';
  root.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const MEDIA = 'assets/media/demos/';
  const MV = '?v=7';   // bump when any recording is re-made, so browsers don't keep the old clip. <name>-0.jpg is its first frame
  const SVG = 'http://www.w3.org/2000/svg';
  const wide = matchMedia('(min-width: 901px)');

  /* ---------- Theme ---------- */
  const themeBtn = $('[data-theme-toggle]');
  const theme = () => root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  // cards are paper, so the phone's status bar follows the theme there
  const syncCards = () => $$('.card:not([hidden])').forEach((c) => c.parentElement.classList.toggle('band-dark', theme() === 'dark'));
  const syncTheme = () => {
    if (themeBtn) themeBtn.textContent = theme() === 'dark' ? 'Switch to light' : 'Switch to dark';
    syncCards();
    $$('iframe.win-iframe').forEach((f) => { try { if (f.contentDocument) f.contentDocument.documentElement.dataset.theme = theme(); } catch (e) {} });
  };
  themeBtn?.addEventListener('click', () => {
    const next = theme() === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) { /* storage blocked: theme lasts this visit */ }
    syncTheme();
  });

  /* ---------- Smooth scroll ---------- */
  let lenis = null;
  if (!reduce && !root.classList.contains('embed') && window.Lenis) {
    lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.95 });
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }

  /* ---------- Menu ---------- */
  const menuBtn = $('.menu-btn');
  const setMenu = (open) => {
    root.classList.toggle('menu-open', open);
    menuBtn?.setAttribute('aria-expanded', String(open));
    if (menuBtn) menuBtn.textContent = open ? 'Close' : 'Menu';
    if (lenis) open ? lenis.stop() : lenis.start();
  };
  menuBtn?.addEventListener('click', () => setMenu(!root.classList.contains('menu-open')));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    const el = id === '#top' ? document.body : $(id);
    if (!el) return;
    e.preventDefault();
    setMenu(false);
    if (lenis) lenis.scrollTo(el, { offset: id === '#top' ? 0 : -10, duration: 1.4 });
    else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
    history.replaceState(null, '', id);
  }));

  /* ---------- Headings: words rise into place ---------- */
  function splitWords(el) {
    let i = 0;
    const walk = (parent) => [...parent.childNodes].forEach((node) => {
      if (node.nodeType === 3) {
        const frag = document.createDocumentFragment();
        node.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(part); return; }
          const w = document.createElement('span');
          w.className = 'w';
          w.style.setProperty('--i', i++);
          w.textContent = part;
          frag.append(w);
        });
        node.replaceWith(frag);
      } else if (node.nodeType === 1 && node.namespaceURI !== SVG) walk(node);
    });
    walk(el);
  }
  $$('[data-write], .note-title').forEach(splitWords);

  const ready = () => root.classList.add('is-ready');
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(ready));
  setTimeout(ready, 1400);

  // Highlighter strokes outside the stories swipe on once they're in view.
  const marker = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('on');
    marker.unobserve(e.target);
  }), { rootMargin: '0px 0px -18% 0px' });
  $$('.marker').forEach((m) => { if (!m.closest('.note, .card')) marker.observe(m); });

  /* ---------- The visitor's name: a blank on the cover, used on the laptop and the phone. Kept in this browser only. ---------- */
  const visitor = $('[data-visitor]');
  if (visitor) {
    const sizer = $('[data-visitor-sizer]');
    const useName = () => {
      const first = visitor.value.trim().split(/\s+/)[0] || '';
      sizer.textContent = visitor.value || visitor.placeholder;
      $$('[data-visitor-cta]').forEach((el) => { el.textContent = first ? `Open my laptop, ${first}` : 'Open my laptop'; });
      $$('[data-env-to]').forEach((el) => { el.textContent = first || 'you'; });
      const hi = $('[data-visitor-hi]');
      if (hi) { hi.hidden = !first; hi.textContent = first ? `Hi ${first}!` : ''; }
      const talk = $('[data-visitor-talk]');
      if (talk) talk.textContent = first ? `Let's talk, ${first}.` : "Let's talk.";
      root.classList.toggle('has-visitor', !!first);
    };
    try { visitor.value = localStorage.getItem('visitor') || ''; } catch (e) {}
    visitor.addEventListener('input', () => { useName(); try { localStorage.setItem('visitor', visitor.value.trim()); } catch (e) {} });
    visitor.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      visitor.blur();
      $('.me-open')?.click();
    });
    useName();
  }

  /* ---------- Masthead, current section, pinned headings ---------- */
  const mast = $('.masthead');
  let lastY = scrollY, mastH = 0, pinH = 0, mastShown = true;

  // While a chapter scrolls, a compact copy of its heading holds the top edge (sticky, so the next chapter
  // pushes it out), with the part you're reading on the right and a line for how far through you are.
  const pins = $$('[data-pin]').map((ch) => {
    const pin = document.createElement('div');
    pin.className = 'pin';
    pin.setAttribute('aria-hidden', 'true');
    pin.innerHTML = '<div class="pin-bar wrap"><span class="pin-name"></span><span class="pin-title"></span><span class="pin-sub"></span><span class="pin-line"><i></i></span></div>';
    $('.pin-name', pin).textContent = ch.dataset.pin;
    $('.pin-title', pin).textContent = $('.ch-title, h1', ch)?.textContent.trim().replace(/\s+/g, ' ') || '';
    ch.prepend(pin);
    return { ch, pin, head: $('.ch-head, .article-head', ch), subs: $$('[data-sub], .prose h2', ch),
      sub: $('.pin-sub', pin), line: $('.pin-line i', pin), text: null, timer: 0 };
  });
  const setMastH = () => root.style.setProperty('--mast-h', `${mastShown ? mastH : 0}px`);
  const measure = () => { mastH = mast?.offsetHeight || 0; pinH = pins[0]?.pin.offsetHeight || 0; setMastH(); };

  function syncPins() {
    if (!pins.length) return;
    const edge = (mastShown ? mastH : 0) + pinH;
    // wide screens name the part in view; phones name it once its title docks under the bar
    const reading = wide.matches ? innerHeight * 0.45 : edge + 12;
    // Read every position first, then write, so the page lays out once per frame.
    const states = pins.map(({ ch, head, subs }) => {
      const box = ch.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) return null;
      const end = head.getBoundingClientRect().bottom;
      let text = '', top = -Infinity;
      subs.forEach((s) => {
        const t = ($('.row-name', s) || s).getBoundingClientRect().top;
        if (t > reading) return;
        if (Math.abs(t - top) < 2) text = '';          // side by side, like two columns: name neither
        else { top = t; text = s.dataset.sub || s.textContent.trim(); }
      });
      return { on: end < edge, text, p: clamp((edge - end) / Math.max(1, box.bottom - end)) };
    });
    states.forEach((s, i) => {
      if (!s) return;
      const p = pins[i];
      p.pin.classList.toggle('is-on', s.on);
      p.line.style.setProperty('--p', s.p.toFixed(4));
      if (s.text === p.text) return;
      p.text = s.text;
      clearTimeout(p.timer);
      p.sub.style.opacity = 0;
      p.timer = setTimeout(() => {
        p.sub.textContent = p.text;
        p.sub.style.opacity = 1;
        p.pin.classList.toggle('has-sub', !!p.text);
      }, p.sub.textContent ? 180 : 0);
    });
  }

  function onScroll() {
    const y = scrollY;
    mast?.classList.toggle('is-scrolled', y > 40);
    if (!root.classList.contains('menu-open')) mast?.classList.toggle('is-hidden', y > lastY && y > 480);
    lastY = y;
    const shown = !mast?.classList.contains('is-hidden');
    if (shown !== mastShown) { mastShown = shown; setMastH(); }
    syncPins();
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { measure(); syncPins(); });
  addEventListener('load', () => { measure(); syncPins(); });   // Safari can run this before the stylesheet arrives
  measure();

  /* ---------- Helpers ---------- */
  function onVisible(el, enter, leave, threshold = 0.35) {
    if (!el) return;
    new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) enter(); else if (leave) leave();
    }), { threshold }).observe(el);
  }
  // Scale a fixed-size virtual screen (390 x 844 or 1280 x 800) to its frame.
  function fit(container, baseWidth, baseHeight = 0) {
    const set = () => {
      const sw = container.clientWidth / baseWidth;
      const sh = baseHeight && container.clientHeight ? container.clientHeight / baseHeight : sw;
      container.style.setProperty('--s', Math.min(sw, sh));
    };
    new ResizeObserver(set).observe(container);
    set();
  }
  // Plays a recreated demo or a card like a video: start, pause, resume, and how far through it is.
  function clock(demo) {
    let timers = [], elapsed = 0, since = 0, running = false, done = null;
    const c = {
      duration: demo.duration,
      get elapsed() { return running ? elapsed + performance.now() - since : elapsed; },
      start(onEnd) { c.pause(); demo.reset(); elapsed = 0; done = onEnd; c.resume(); },
      resume() {
        if (running || elapsed >= demo.duration) return;
        running = true;
        since = performance.now();
        timers = demo.steps.filter(([at]) => at >= elapsed).map(([at, fn]) => setTimeout(fn, at - elapsed));
        timers.push(setTimeout(() => { running = false; elapsed = demo.duration; if (done) done(); }, demo.duration - elapsed));
      },
      pause() {
        if (!running) return;
        elapsed += performance.now() - since;
        running = false;
        timers.forEach(clearTimeout);
        timers = [];
      },
      still() { c.pause(); demo.still(); },
    };
    return c;
  }

  /* ---------- Phone frames: one status bar and Dynamic Island for every screen ---------- */
  const STATUS = `<div class="phone-status" aria-hidden="true"><span>9:41</span><span class="phone-icons">
    <svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
    <svg viewBox="0 0 16 12"><path d="M8 2.6c2.2 0 4.2.9 5.7 2.3l1.3-1.3A9.9 9.9 0 0 0 8 .8 9.9 9.9 0 0 0 1 3.6l1.3 1.3A8.1 8.1 0 0 1 8 2.6Zm0 3.6c1.2 0 2.3.5 3.1 1.3l1.3-1.3A6.2 6.2 0 0 0 8 4.4c-1.7 0-3.3.7-4.4 1.8l1.3 1.3c.8-.8 1.9-1.3 3.1-1.3Zm0 3.6c-.5 0-1 .2-1.3.6L8 11.7l1.3-1.3a1.9 1.9 0 0 0-1.3-.6Z"/></svg>
    <svg viewBox="0 0 27 12"><rect x=".5" y=".5" width="23" height="11" rx="3.2" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="8" rx="2"/><path d="M25 4v4a2 2 0 0 0 0-4Z" opacity=".45"/></svg>
  </span></div><div class="phone-island" aria-hidden="true"></div><div class="phone-home" aria-hidden="true"></div>`;
  $$('.device.phone .device-screen').forEach((s) => s.insertAdjacentHTML('beforeend', STATUS));
  $$('.phone-icons svg').forEach((s) => s.setAttribute('fill', 'currentColor'));

  // Keep the status bar readable: sample the top band of each playing phone video a few times a second
  // and switch the status text between dark and light, the way iOS does over dark sheets.
  const probe = document.createElement('canvas');
  probe.width = probe.height = 1;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  setInterval(() => {
    $$('.device.phone .dv-video').forEach((v) => {
      if (v.hidden || v.paused || v.readyState < 2 || !v.videoWidth || v.closest('.ig')) return;
      try {
        pctx.drawImage(v, v.videoWidth * 0.5, v.videoHeight * 0.025, 4, 4, 0, 0, 1, 1);
        const [r, g, b] = pctx.getImageData(0, 0, 1, 1).data;
        const dark = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.45;
        v.closest('.device-screen')?.classList.toggle('band-dark', dark);
      } catch (e) { /* frame not ready */ }
    });
  }, 300);

  /* ---------- Recreated demos (time-based, like a video) ---------- */
  const TEMPLATES = {
    ads: `<div class="ads" data-ads>
      <aside class="ads-side">
        <p class="ads-brand">Ads Agent</p>
        <p class="ads-acct">Acme Retail<small>Meta and Google</small></p>
        <p class="ads-nav is-on">Chat</p><p class="ads-nav">Campaigns</p><p class="ads-nav">Rules</p><p class="ads-nav">Reports</p>
      </aside>
      <div class="ads-main">
        <p class="ads-top"><b>Ads Agent</b><span>Acme Retail · Meta and Google</span></p>
        <div class="ads-log">
          <div class="turn me" data-step="1"><p class="said">Which Meta campaigns are overspending this week?</p></div>
          <div class="turn tool" data-step="2"><code>get_campaign_performance</code> Meta, last 7 days</div>
          <div class="turn tool" data-step="3"><code>forecast_spend</code> 12 active campaigns</div>
          <div class="turn bot" data-step="4">
            <p>Three are pacing over budget. Retargeting is getting purchases at a lower cost, so the money works harder there.</p>
            <table class="spend">
              <thead><tr><th>Campaign</th><th>Spend against plan</th><th>Return on spend</th></tr></thead>
              <tbody>
                <tr><td>Broad prospecting</td><td><span class="pace"><span class="pace-track" style="--p:132"><i></i></span>132%</span></td><td>1.4</td></tr>
                <tr><td>Lookalike 3%</td><td><span class="pace"><span class="pace-track" style="--p:118"><i></i></span>118%</span></td><td>2.1</td></tr>
                <tr><td>Festive video</td><td><span class="pace"><span class="pace-track" style="--p:111"><i></i></span>111%</span></td><td>0.9</td></tr>
              </tbody>
            </table>
            <p class="ads-ask">Move ₹1.2 lakh from Broad prospecting to 30-day retargeting?</p>
            <div class="actions"><span class="btn" data-ads-move>Move budget</span><span class="btn-quiet">Not now</span></div>
          </div>
          <div class="turn tool" data-step="6"><code>update_budget</code> 2 ad sets on Meta</div>
          <div class="turn bot" data-step="7"><p>Done. Broad prospecting is capped at ₹3.8 lakh and 30-day retargeting is up to ₹2.6 lakh. I'll check pacing again tomorrow at 9.</p></div>
        </div>
        <div class="ads-input"><span data-ads-typed></span><i class="ads-caret"></i></div>
      </div>
      <svg class="ads-cursor" data-ads-cursor width="22" height="26" viewBox="0 0 22 26" aria-hidden="true"><path d="M2 2v19.5l5.2-4.9 3.4 7.6 3.3-1.5-3.3-7.4H18z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>
    </div>`,
    trade: `<div class="trd" data-trd>
      <div class="trd-head"><span class="trd-avatar">TL</span><span><b>Trading loop</b><small>bot</small></span></div>
      <div class="trd-log">
        <div class="trd-msg bot" data-step="1"><b>Proposal 41</b><br>SOL/USDT, daily breakout<br>Buy 0.8 at 142.10, stop 136.40<br>Risk 0.5% of the sleeve. Expires 15:30.</div>
        <div class="trd-msg me" data-step="2">approve 41</div>
        <div class="trd-msg bot" data-step="3">Approved 41. Paper fill at 142.08. Stop is live.</div>
        <div class="trd-msg me" data-step="4">status</div>
        <div class="trd-msg bot" data-step="5">4 strategies running. 1 open position. Last heartbeat 2 min ago.</div>
        <div class="trd-msg me" data-step="6">kill crypto</div>
        <div class="trd-msg bot" data-step="7">Crypto sleeve halted. Only the laptop can restart it.</div>
      </div>
      <div class="trd-input"><span data-trd-typed></span><i class="ads-caret"></i></div>
    </div>`,
  };

  // Each returns { duration, steps: [[atMs, fn]], reset, still } for clock() to play.
  const htmlDemos = {
    ads(container, base = 1280) {
      container.innerHTML = TEMPLATES.ads;
      const app = $('[data-ads]', container);
      const phone = base < 600;
      app.classList.toggle('ads--phone', phone);
      fit(container, base, phone ? 0 : 800);
      const turns = $$('[data-step]', app);
      const typed = $('[data-ads-typed]', app);
      const cursor = $('[data-ads-cursor]', app);
      const move = $('[data-ads-move]', app);
      // on a phone the pointer is a fingertip
      if (phone) cursor.innerHTML = '<circle cx="11" cy="13" r="10" fill="rgba(20,20,20,.22)" stroke="rgba(255,255,255,.95)" stroke-width="1.5"/>';
      const rest = phone ? ['330px', '900px'] : ['1180px', '840px'];
      const question = 'Which Meta campaigns are overspending this week?';
      const show = (n) => turns.forEach((t) => { if (+t.dataset.step === n) t.classList.add('on'); });
      const park = () => { cursor.style.setProperty('--x', rest[0]); cursor.style.setProperty('--y', rest[1]); };
      const reset = () => { turns.forEach((t) => t.classList.remove('on')); typed.textContent = ''; move.classList.remove('is-press'); park(); };
      const pointAt = (el) => {
        const s = parseFloat(container.style.getPropertyValue('--s')) || 1;
        const a = app.getBoundingClientRect(), r = el.getBoundingClientRect();
        cursor.style.setProperty('--x', `${(r.left - a.left + r.width * 0.45) / s}px`);
        cursor.style.setProperty('--y', `${(r.top - a.top + r.height * 0.55) / s}px`);
      };
      const steps = [...question].map((ch, i) => [300 + i * 34, () => { typed.textContent += ch; }]);
      const sent = 300 + question.length * 34 + 350;
      steps.push(
        [sent, () => { typed.textContent = ''; show(1); }],
        [sent + 700, () => show(2)],
        [sent + 1300, () => show(3)],
        [sent + 2200, () => show(4)],
        [sent + 4200, () => pointAt(move)],
        [sent + 5400, () => move.classList.add('is-press')],
        [sent + 5700, () => { move.classList.remove('is-press'); show(6); park(); }],
        [sent + 6500, () => show(7)],
      );
      return { duration: 13000, steps, reset, still() { reset(); [1, 2, 3, 4].forEach(show); } };
    },

    trade(container) {
      container.innerHTML = TEMPLATES.trade;
      const app = $('[data-trd]', container);
      fit(container, 390);
      const msgs = $$('[data-step]', app);
      const typed = $('[data-trd-typed]', app);
      const show = (n) => msgs.forEach((m) => { if (+m.dataset.step === n) m.classList.add('on'); });
      const reset = () => { msgs.forEach((m) => m.classList.remove('on')); typed.textContent = ''; };
      // Type a reply into the input, then send it as message n.
      const reply = (at, text, n) => [
        ...[...text].map((ch, i) => [at + i * 70, () => { typed.textContent += ch; }]),
        [at + text.length * 70 + 300, () => { typed.textContent = ''; show(n); }],
      ];
      const steps = [
        [300, () => show(1)],
        ...reply(1700, 'approve 41', 2),
        [3900, () => show(3)],
        ...reply(5300, 'status', 4),
        [7100, () => show(5)],
        ...reply(8500, 'kill crypto', 6),
        [10800, () => show(7)],
      ];
      return { duration: 14000, steps, reset, still() { reset(); msgs.forEach((m) => m.classList.add('on')); } };
    },
  };
  htmlDemos['ads-phone'] = (container) => htmlDemos.ads(container, 390);

  /* ---------- Rows: one product each; its demo plays (and loops) only while it's in view ---------- */
  function setupRow(row) {
    const players = new Map();
    let cur = null;
    // a row can hold a browser for wide screens and a phone-width version for phones; play whichever shows
    const shown = () => $$('[data-play]', row).find((d) => d.offsetParent !== null);
    function player(d) {
      if (players.has(d)) return players.get(d);
      let p;
      if (d.dataset.play === 'video') {
        const v = $('video', d);
        const load = () => { if (!v.getAttribute('src')) { const src = MEDIA + d.dataset.src; v.poster = `${src}-0.jpg${MV}`; v.src = `${src}.mp4${MV}`; } };
        // a seek to where it already is makes the browser draw the frame again (a video it suspended in a
        // background tab otherwise stays blank)
        const redraw = () => { if (v.readyState >= 1) v.currentTime = v.currentTime; };
        p = { load, play() { load(); if (reduce) redraw(); else v.play().catch(redraw); }, pause() { v.pause(); } };
      } else {
        const c = clock(htmlDemos[d.dataset.html]($('.dv-html', d)));
        const loop = () => c.start(loop);
        let started = false;
        p = {
          load() {},
          play() { if (reduce) return c.still(); if (started) c.resume(); else { started = true; c.start(loop); } },
          pause() { c.pause(); },
        };
      }
      players.set(d, p);
      return p;
    }
    // load the poster a little before the row arrives, play once most of it is on screen
    new IntersectionObserver(([e]) => { if (e.isIntersecting) { const d = shown(); if (d) player(d).load(); } }, { rootMargin: '600px 0px' }).observe(row);
    let inView = false;
    onVisible(row, () => {
      const d = shown();
      if (!d) return;
      inView = true;
      if (cur && cur !== player(d)) cur.pause();
      cur = player(d);
      cur.play();
    }, () => { inView = false; cur?.pause(); }, 0.35);
    // Browsers suspend video in a background tab; coming back, the row on screen plays (and repaints) again.
    document.addEventListener('visibilitychange', () => {
      if (!cur || !inView) return;
      if (document.hidden) cur.pause(); else cur.play();
    });
  }
  $$('.row').forEach(setupRow);

  /* ---------- MIS: rounded running totals from the weekly MIS (assets/mis.js; the articles don't load it) ---------- */
  const series = window.MIS || { start: [2026, 2, 2], nurses: [], ask: [], learn: [] };
  const misStart = new Date(...series.start);
  const weeks = series.nurses.map((_, i) => new Date(misStart.getTime() + i * 7 * 864e5));
  const num = (n) => n.toLocaleString('en-IN');
  const EPISODE_MIN = 5;   // learning hours count each completed episode as five minutes
  const month = (d) => d.toLocaleDateString('en-GB', { month: 'short' });

  const mis = $('[data-mis]');
  if (mis) {
    const day = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

    // Main chart: one series, a soft area, end label, crosshair note.
    const box = $('[data-chart="nurses"]', mis);
    const data = series.nurses;
    const W = 640, H = 300, L = 44, R = 60, T = 16, B = 30;
    const max = 6000;
    const x = (i) => L + (i / (data.length - 1)) * (W - L - R);
    const y = (v) => T + (1 - v / max) * (H - T - B);
    const pts = data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    let g = '';
    for (let v = 0; v <= max; v += 2000) {
      g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`;
      g += `<text class="axis" x="${L - 8}" y="${y(v) + 5}" text-anchor="end">${num(v)}</text>`;
    }
    weeks.forEach((d, i) => {
      if (i > 0 && d.getMonth() === weeks[i - 1].getMonth()) return;
      g += `<text class="axis" x="${x(i)}" y="${H - 6}" text-anchor="middle">${month(d)}</text>`;
    });
    g += `<path class="area" d="M${x(0)},${y(0)} L${pts.join(' L')} L${x(data.length - 1)},${y(0)} Z"/>`;
    g += `<polyline class="line" points="${pts.join(' ')}"/>`;
    const last = data.length - 1;
    g += `<circle class="dot" cx="${x(last)}" cy="${y(data[last])}" r="5"/>`;
    g += `<text class="end-label" x="${x(last) + 10}" y="${y(data[last]) + 6}">${num(data[last])}</text>`;
    g += `<line class="cross" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/>`;
    g += `<circle class="dot hover" r="5" visibility="hidden"/>`;
    g += `<rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>`;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="${SVG}">${g}</svg><div class="tip" hidden></div>`;
    const svg = $('svg', box), tip = $('.tip', box), cross = $('.cross', svg), hdot = $('.hover', svg);
    const showAt = (clientX) => {
      const r = svg.getBoundingClientRect();
      const sx = ((clientX - r.left) / r.width) * W;
      const i = Math.round(clamp((sx - L) / (W - L - R)) * last);
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i));
      hdot.setAttribute('cx', x(i)); hdot.setAttribute('cy', y(data[i]));
      cross.setAttribute('visibility', 'visible'); hdot.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = `<b>${num(data[i])}</b> <span>nurses, week of ${day(weeks[i])}</span>`;
      tip.style.left = `${(x(i) / W) * 100}%`;
      tip.style.top = `${(y(data[i]) / H) * r.height}px`;
    };
    const hide = () => { cross.setAttribute('visibility', 'hidden'); hdot.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    svg.addEventListener('pointermove', (e) => showAt(e.clientX));
    svg.addEventListener('pointerleave', hide);

    // Sparklines in the tiles: same series, no axes.
    $$('[data-spark]', mis).forEach((el) => {
      const d = series[el.dataset.spark];
      const top = Math.max(...d);
      const sx = (i) => (i / (d.length - 1)) * 120, sy = (v) => 36 - (v / top) * 32;
      const p = d.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
      el.innerHTML = `<svg viewBox="0 0 120 40" xmlns="${SVG}"><polyline points="${p}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="120" cy="${sy(d[d.length - 1])}" r="3.5" fill="var(--clay)" stroke="var(--paper)" stroke-width="2"/></svg>`;
    });

    // Table view: the last week of each month.
    const rows = $('[data-mis-rows]', mis);
    rows.innerHTML = weeks.map((d, i) => [d, i]).filter(([d, i]) => i === last || d.getMonth() !== weeks[i + 1].getMonth())
      .map(([d, i]) => `<tr><td>${d.toLocaleDateString('en-GB', { month: 'long' })}</td><td>${num(series.nurses[i])}</td><td>${num(series.ask[i])}</td><td>${num(Math.round(series.learn[i] * EPISODE_MIN / 60))}</td></tr>`)
      .join('');
  }

  // The MIS story card: the same totals, sketched (the line draws itself when the card is on).
  function sketch(box, data, { w, h, labels }) {
    const L = labels ? 6 : 0, R = labels ? 10 : 4, T = 8, B = labels ? 26 : 4;
    const top = Math.max(...data) * 1.04;
    const x = (i) => L + (i / (data.length - 1)) * (w - L - R);
    const y = (v) => T + (1 - v / top) * (h - T - B);
    const line = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
    let g = `<path class="sk-area" d="${line} L${x(data.length - 1).toFixed(1)} ${y(0)} L${x(0)} ${y(0)} Z"/>`;
    if (labels) {
      g += `<path class="sk-axis" d="M${L - 4} ${h - B + 1} L${w - R + 6} ${h - B - 1}"/>`;
      weeks.forEach((d, i) => {
        if (i > 0 && d.getMonth() === weeks[i - 1].getMonth()) return;
        g += `<text class="sk-label" x="${x(i)}" y="${h - 4}" text-anchor="middle">${month(d)}</text>`;
      });
    }
    g += `<path class="sk-line" pathLength="1" d="${line}"/>`;
    g += `<circle class="sk-dot" cx="${x(data.length - 1).toFixed(1)}" cy="${y(data[data.length - 1]).toFixed(1)}" r="${labels ? 5 : 3.5}"/>`;
    box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" xmlns="${SVG}" aria-hidden="true">${g}</svg>`;
  }
  $$('[data-sketch]').forEach((el) => sketch(el, series[el.dataset.sketch], { w: 346, h: 232, labels: true }));
  $$('[data-sketch-spark]').forEach((el) => sketch(el, series[el.dataset.sketchSpark], { w: 116, h: 42, labels: false }));

  /* ---------- Landing: open my laptop, then my phone ----------
     Scroll position drives the lid, the narrow push-in, and the laptop-aside-to-phone handoff. Every button or lid
     drag is a shortcut to a scroll target. Desktop apps and files open in windows (or full-screen sheets on phones)
     that grow from their icon and can also be dragged out by sliding. */
  function setupDesk(desk) {
    const stage = $('.desk-stage', desk);
    const deskMe = $('.desk-me', desk);
    const mac = $('[data-mac]', desk);
    // the laptop's body is drawn in WebGL where it can be (assets/mac-gl.js); the CSS planes are the fallback
    const macGl = window.MacGL?.(stage, mac) || null;
    const macLid = $('[data-mac-lid]', desk);
    const macScreen = $('[data-mac-screen]', desk);
    const macDark = $('[data-mac-dark]', desk);
    const desktop = $('[data-desktop]', desk);
    const dtFront = $('[data-dt-front]', desk);
    const dtClock = $('[data-clock]', desk);
    const dtWins = $('[data-dt-wins]', desk);
    // Crumple's way in (assets/toss.js): a small fan in the desktop's corner, which flies into the game when it opens
    const deskFanBtn = $('[data-deskfan]', desk);
    const deskFan = window.Toss?.deskFan?.(deskFanBtn, { scope: desktop, link: $('.dt-app[data-open="toss"]', desk), trash: $('.dt-trash', desk) }) || null;
    deskFanBtn?.addEventListener('click', () => openWin('toss', deskFanBtn));
    const mScreen = $('[data-m-screen]', desk);
    // the Air arrives in an interoffice envelope: its back, its front, the flap and the string tied round two buttons
    const envBack = $('[data-env-back]', desk), envFront = $('[data-env]', desk);
    const envFlap = $('[data-env-flap]', desk), envWound = $('[data-env-wound]', desk), envTail = $('.env-tail', desk);
    // the second act: My work.key (assets/keynote.js), played from the desktop out into the whole window
    const knEl = $('[data-kn]', desk);
    const mk = $('[data-mk]', desk), mkText = $('span', mk);
    const notesByKey = Object.fromEntries($$('.desk-data .note', desk).map((n) => [n.dataset.key, n]));
    const tpls = Object.fromEntries($$('.desk-data template[data-tpl]', desk).map((t) => [t.dataset.tpl, t]));
    const INTRO = 2800;

    const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const tintFor = (ch) => (ch === 'pixis' ? 'var(--lilac)' : (ch === 'personal' || ch === 'hi') ? 'var(--blush)' : ch === 'ai' ? 'var(--sand)' : 'var(--sage)');

    $$('.card', desk).forEach((c) => fit(c, 390));

    // The Air's keyboard: black keys set into the aluminium, one row at a time (width in key units).
    const KEYS = [
      [['esc', 1.4], ...'F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12'.split(' ').map((k) => [k, 1]), ['⏏', 1]],
      [...'` 1 2 3 4 5 6 7 8 9 0 - ='.split(' ').map((k) => [k, 1]), ['delete', 1.5]],
      [['tab', 1.5], ...'Q W E R T Y U I O P [ ] \\'.split(' ').map((k) => [k, 1])],
      [['caps lock', 1.8], ...'A S D F G H J K L ; \''.split(' ').map((k) => [k, 1]), ['return', 1.7]],
      [['shift', 2.3], ...'Z X C V B N M , . /'.split(' ').map((k) => [k, 1]), ['shift', 2.2]],
      [['fn', 1], ['control', 1], ['option', 1], ['⌘', 1.3], ['', 5.2], ['⌘', 1.3], ['option', 1], ['←', 1], ['↑↓', 1], ['→', 1]],
    ];
    const keyWell = $('.mac-keys', mac);
    if (keyWell) keyWell.innerHTML = KEYS.map((row, r) => `<div class="mk-row${r === 0 ? ' mk-row--fn' : ''}">${row
      .map(([k, w]) => `<i style="--kw:${w}"${k.length > 2 ? ' class="mk-w"' : ''}>${k === '↑↓' ? '<b>↑</b><b>↓</b>' : k}</i>`).join('')}</div>`).join('');

    // Live Mumbai clock in the laptop's menu bar and the phone's status bar.
    const fmtMenu = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
    const tickClock = () => {
      const now = new Date();
      const parts = Object.fromEntries(fmtMenu.formatToParts(now).map((p) => [p.type, p.value]));
      if (dtClock) { dtClock.textContent = `${parts.weekday} ${parts.hour}:${parts.minute} ${parts.dayPeriod}`; dtClock.title = 'Mumbai time'; }
      // iCal's Dock icon always showed today's date
      const cal = $('.dt-icon--cal', desktop);
      if (cal) {
        $('b', cal).textContent = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', month: 'short' }).format(now).toUpperCase();
        $('i', cal).textContent = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric' }).format(now);
      }
    };
    tickClock();
    setInterval(tickClock, 20000);

    // State & geometry
    let H = innerHeight, stageW = innerWidth, W = 840, Hl = 548;
    let a1 = 500, b0 = 800, b1 = 1500, end = 1800, deskTop = 0;
    let open = 0, push = 0, aside = 0, atDesk = false, atPhone = false, inStage = true;
    // Phones don't scroll the page: the scene has three states (cover, desktop, phone) and a swipe or a button plays
    // an eased transition between them, so it can never stop half way (iOS Safari's momentum and toolbar did that).
    let vP = 0, tweenRaf = 0, tweening = false;
    let lastScrollY = scrollY, scrollDir = 1, snapTimer = 0, snapping = false, pointerDown = false;
    let nudgeDeg = 0, interacted = false;
    let wins = [], zCounter = 10, cascadeIdx = 0;
    let kn = null, mkTimer = 0, activeMarks = [], activeMarkIdx = -1, activePlayer = null, activeMkHost = null;
    // where the envelope sits on the cover, how small the Air is inside it, the display in the lid (in the .mac's own
    // unscaled box), how far the camera goes in for the keynote to fill the window, and where My work.key's icon is
    const navLaptop = $('.nav a[href="#laptop"]'), navKeynote = $('.nav a[href="#keynote"]');
    let envX = 0, mouth = 0, envW = 0, envH = 0, envS = 0.46, scr = null, zoomZ = 1, keyAt = null;
    let knScreen = null, knUi = [], lastU = -1;

    // Re-parent the desktop when crossing the 900px breakpoint.
    function syncBreakpoint() {
      if (fanBtn) setFan(false);
      closeAllWins(true);
      if (wide.matches) {
        if (desktop.parentElement !== macScreen) macScreen.prepend(desktop);
      } else if (desktop.parentElement !== mScreen) mScreen.append(desktop);
    }

    function measure() {
      H = stage.clientHeight || innerHeight;
      stageW = stage.clientWidth || innerWidth;
      a1 = Math.round((wide.matches ? 1 : 0.8) * H);
      b0 = Math.round(a1 + 0.35 * H);
      b1 = Math.round(b0 + 0.8 * H);
      end = Math.round(b1 + 0.35 * H);
      desk.style.height = wide.matches ? `${H + end}px` : `${H}px`;
      if (!wide.matches) vP = Math.round(vP);

      if (wide.matches) {
        W = Math.round(Math.min(0.72 * stageW, (H - 136) / 0.69, 1120));
      } else {
        W = Math.round(Math.min(0.88 * stageW, 370));
      }
      Hl = Math.round(0.69 * W);
      mac.style.setProperty('--W', `${W}px`);
      // the laptop faces the camera square on throughout; only its place, its size and its lid move
      for (const v of ['--rx', '--ry', '--rz']) mac.style.setProperty(v, '0deg');
      mac.style.setProperty('--sh-y', '18px');
      mac.style.setProperty('--sh-s', '1');
      macGl?.resize(stageW, H);

      // the cover: the Air waits in its envelope, right of the words (under them on a phone, as big as the room allows)
      if (wide.matches) {
        envS = 0.46;
        envW = W * envS * 1.42;
        envX = Math.min(0.7 * stageW, stageW - envW / 2 - 40) - envW / 2;
        envH = envW * 0.62;
        mouth = 0.53 * H - envH / 2;
      } else {
        const meBottom = deskMe.offsetTop + deskMe.offsetHeight, room = H - meBottom;
        envW = Math.min(0.8 * stageW, 300, (room - 56) / 1.09 / 0.62);
        envH = envW * 0.62;
        envS = envW / (1.42 * W);
        envX = (stageW - envW) / 2;
        mouth = meBottom + (room - 1.09 * envH) / 2 + 0.09 * envH;
      }
      for (const e of [envBack, envFront]) Object.assign(e.style, { left: `${envX.toFixed(1)}px`, top: `${mouth.toFixed(1)}px`, width: `${envW.toFixed(1)}px`, height: `${envH.toFixed(1)}px` });
      envFront.style.setProperty('--env-w', `${envW.toFixed(1)}px`);

      // the display in the lid; on a laptop the keynote's screen is that display grown until it covers the window
      let sx = 0, sy = 0;
      for (let n = macScreen; n && n !== mac; n = n.offsetParent) { sx += n.offsetLeft; sy += n.offsetTop; }
      scr = macScreen.offsetWidth ? { x: sx, y: sy, w: macScreen.offsetWidth, h: macScreen.offsetHeight } : null;
      if (wide.matches && scr) {
        zoomZ = Math.max(stageW / scr.w, H / scr.h) * 1.01;
        knEl.style.setProperty('--kn-bw', `${(scr.w * zoomZ).toFixed(1)}px`);
        knEl.style.setProperty('--kn-bh', `${(scr.h * zoomZ).toFixed(1)}px`);
      } else {
        knEl.style.removeProperty('--kn-bw');
        knEl.style.removeProperty('--kn-bh');
      }
      keyAt = null; lastU = -1;
      deskTop = scrollY + desk.getBoundingClientRect().top;
      frame();
      // phones: the shadow goes right under the closed laptop's front edge, wherever the 3D projection puts it
      if (!wide.matches && Math.round(vP) === 0) {
        const fr = $('.mac-front', mac).getBoundingClientRect(), mr = mac.getBoundingClientRect();
        if (fr.height) mac.style.setProperty('--sh-top', `${Math.round(fr.bottom - mr.top)}px`);
      }
    }

    // where My work.key's icon sits on the screen, as fractions of it: the keynote grows out of it
    function keyIcon() {
      const ic = $('.dt-key-btn .dt-ficon', desktop)?.getBoundingClientRect();
      const sr = (wide.matches ? macScreen : stage).getBoundingClientRect();
      if (!ic?.width || !sr.width) return { x: 0.5, y: 0.5 };
      return { x: (ic.left + ic.width / 2 - sr.left) / sr.width, y: (ic.top + ic.height / 2 - sr.top) / sr.height };
    }

    // The arrival's beats, as stretches of u: the string unwinds, the flap opens, the Air lifts out, the envelope
    // goes, the Air comes forward and its lid opens; on a phone the camera then goes into its screen.
    const ARRIVE = {
      wide: { untie: [0.02, 0.16], flap: [0.16, 0.3], lift: [0.28, 0.48], away: [0.42, 0.66], fly: [0.46, 0.82], open: [0.58, 1] },
      narrow: { untie: [0.02, 0.13], flap: [0.13, 0.24], lift: [0.22, 0.38], away: [0.34, 0.52], fly: [0.36, 0.6], open: [0.44, 0.72], push: [0.68, 1] },
    };

    function frame() {
      const rect = desk.getBoundingClientRect();
      deskTop = scrollY + rect.top;
      inStage = rect.bottom > 80 && rect.top < H * 0.85;
      const y = wide.matches ? clamp(-rect.top, 0, end) : yOf(vP);
      if (!wide.matches) inStage = true;

      // u runs through the arrival; aside runs through My work.key playing, out of the screen and into the window
      let u = clamp(y / a1);
      aside = clamp((y - b0) / (b1 - b0));
      if (reduce) { u = y < a1 * 0.5 ? 0 : 1; aside = y < (b0 + b1) * 0.5 ? 0 : 1; }
      const B = wide.matches ? ARRIVE.wide : ARRIVE.narrow;
      const untie = smoothstep(...B.untie, u), flapK = smoothstep(...B.flap, u), lift = smoothstep(...B.lift, u);
      const away = smoothstep(...B.away, u), fly = smoothstep(...B.fly, u);
      open = clamp((u - B.open[0]) / (B.open[1] - B.open[0]));
      push = B.push ? clamp((u - B.push[0]) / (B.push[1] - B.push[0])) : 0;

      const onCover = u <= 0.02;
      atDesk = (wide.matches ? open >= 0.98 : push >= 0.98) && aside <= 0.02;
      atPhone = aside >= 0.98;
      // the visitor may have moved the file since; read it afresh next time
      if (atDesk) keyAt = null;

      desk.classList.toggle('on-cover', onCover);
      desk.classList.toggle('is-desk', atDesk);
      // the masthead marks where you are: nothing on the cover, then the laptop, then the keynote
      for (const [a, here] of [[navLaptop, atDesk], [navKeynote, atPhone]]) if (a && (a.getAttribute('aria-current') === 'true') !== here) a.setAttribute('aria-current', String(here));
      desk.classList.toggle('is-phone', atPhone);
      desktop.inert = !atDesk;
      knEl.inert = !atPhone;

      // Identity copy fade
      const meOp = 1 - smoothstep(0.02, 0.3, u);
      const meY = -smoothstep(0, 0.34, u) * 26;
      deskMe.style.setProperty('--me-op', meOp.toFixed(3));
      deskMe.style.setProperty('--me-y', `${meY.toFixed(1)}px`);

      // The envelope: the string unwinds off its buttons, the flap folds up and back, then it drops away
      if (u !== lastU) {
        lastU = u;
        const envT = `translate3d(0, ${(away * (H - mouth + 0.36 * envH + 40)).toFixed(1)}px, 0)`;
        envBack.style.transform = envT;
        envFront.style.transform = envT;
        envBack.style.visibility = envFront.style.visibility = away >= 0.999 ? 'hidden' : '';
        // (a dash of no length still draws its round cap, so each string is hidden outright when it has none)
        envWound.style.strokeDashoffset = untie.toFixed(3);
        envWound.style.visibility = untie > 0.995 ? 'hidden' : '';
        envTail.style.strokeDashoffset = (1 - untie).toFixed(3);
        envTail.style.visibility = untie < 0.005 ? 'hidden' : 'visible';
        envFlap.style.transform = `scaleY(${Math.max(0, 1 - 2 * flapK).toFixed(3)})`;
        envBack.style.setProperty('--flap-up', Math.max(0, 2 * flapK - 1).toFixed(3));
      }

      // Lid angle, glass reflection sweep, and studio lighting
      const eo = smoothstep(0, 1, open);
      const ea = smoothstep(0, 1, aside);
      const lidDeg = -90 * (1 - eo);
      macLid.style.setProperty('--lid', `${lidDeg.toFixed(2)}deg`);
      mac.style.setProperty('--deck-op', smoothstep(0.05, 0.35, open).toFixed(3));
      let pose = null;
      const darkOp = 1 - smoothstep(0.48, 0.88, open);
      mac.style.setProperty('--dark', darkOp.toFixed(3));
      const sheenX = -34 + eo * 66;
      const sheenOp = Math.sin(eo * Math.PI) * 0.85 + 0.12;
      mac.style.setProperty('--sheen', `${sheenX.toFixed(1)}%`);
      mac.style.setProperty('--sheen-op', sheenOp.toFixed(3));

      // the shut Air in its envelope, its back just under the mouth, and lifted clear of it; its shadow on the
      // desk only comes back as it lands
      const s0 = envS;
      const x0 = envX + envW / 2 - W / 2;
      const yIn = mouth + 24 - Hl * 0.5 * (1 + s0);
      const yOut = mouth - 12 - Hl * s0 * 0.52 - Hl * 0.5 * (1 + s0);
      const shade = smoothstep(0.5, 1, fly);
      mac.style.setProperty('--sh-op', (0.9 * shade).toFixed(3));
      let knT = 'none', knOp = 0, dark = 0, ui = 0;

      if (wide.matches) {
        const x1 = (stageW - W) * 0.5;
        const y1 = Math.max(66, (H - Hl) * 0.42);
        let mx = x0 + (x1 - x0) * fly;
        let my = yIn + (yOut - yIn) * lift + (y1 - yOut) * fly;
        let ms = s0 + (1 - s0) * fly;

        // My work.key plays: first on the laptop's own screen, growing out of its icon; then the camera pushes into
        // the screen until it fills the window. The scale climbs evenly, so the push doesn't speed up as it nears.
        if (aside > 0 && scr) {
          const grow = smoothstep(0, 0.28, aside), zk = smoothstep(0.3, 0.94, aside);
          const k = Math.pow(zoomZ, zk);
          const c0x = x1 + scr.x + scr.w / 2, c0y = y1 + scr.y + scr.h / 2;
          const cx = c0x + (stageW / 2 - c0x) * zk, cy = c0y + (H / 2 - c0y) * zk;
          mx = cx - W / 2 - k * (scr.x + scr.w / 2 - W / 2);
          my = cy - Hl / 2 - k * (scr.y + scr.h / 2 - Hl / 2);
          ms = k;
          // the keynote's screen rides on the display: the box is the display at full zoom, so it's scaled by k / Z
          const at = keyAt || (keyAt = keyIcon());
          const px = (at.x - 0.5) * scr.w * zoomZ, py = (at.y - 0.5) * scr.h * zoomZ, q = 0.06 + 0.94 * grow;
          knT = `translate(${(cx - stageW / 2).toFixed(2)}px, ${(cy - H / 2).toFixed(2)}px) scale(${(k / zoomZ).toFixed(5)}) `
            + `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) scale(${q.toFixed(4)}) translate(${(-px).toFixed(1)}px, ${(-py).toFixed(1)}px)`;
          knOp = smoothstep(0, 0.06, aside);
          dark = smoothstep(0.9, 0.97, aside);
          ui = smoothstep(0.9, 1, aside);
        }

        if (atDesk) {
          mac.style.transform = `translate3d(${Math.round(x1)}px, ${Math.round(y1)}px, 0) scale(1)`;
          pose = { tx: Math.round(x1), ty: Math.round(y1), s: 1 };
        } else {
          mac.style.transform = `translate3d(${mx.toFixed(1)}px, ${my.toFixed(1)}px, 0) scale(${ms.toFixed(4)})`;
          pose = { tx: +mx.toFixed(1), ty: +my.toFixed(1), s: +ms.toFixed(4) };
        }
        // once the keynote fills the window the laptop behind it isn't drawn
        const macOp = aside >= 0.99 ? 0 : 1;
        mac.style.opacity = macOp;
        Object.assign(pose, { rx: 0, ry: 0, rz: 0, op: macOp, shade });
        if (knScreen) knScreen.style.transformOrigin = '';
      } else {
        // Phones: the Air comes out of its envelope under the words and opens, then the camera zooms into its
        // screen (transform only, so it stays on the GPU) and the real desktop fades in over it.
        const ep = smoothstep(0, 1, push);
        const x1 = (stageW - W) * 0.5;
        const y1 = (H - Hl) * 0.44;
        const zoom = Math.max(stageW / (W * 0.94), H / (Hl * 0.9)) * 1.04;
        const ms = (s0 + (1 - s0) * fly) * (1 + (zoom - 1) * ep * ep);
        const yz = H * 0.5 - Hl * 0.5 + Hl * 0.03 * ms;
        const mx = x0 + (x1 - x0) * fly;
        const my = yIn + (yOut - yIn) * lift + (y1 - yOut) * fly + (yz - y1) * ep;
        mac.style.transform = `translate3d(${mx.toFixed(1)}px, ${my.toFixed(1)}px, 0) scale(${ms.toFixed(3)})`;
        const macOp = 1 - smoothstep(0.82, 1, ep);
        mac.style.opacity = macOp.toFixed(3);
        pose = { tx: +mx.toFixed(1), ty: +my.toFixed(1), s: +ms.toFixed(3), rx: 0, ry: 0, rz: 0, op: +macOp.toFixed(3), shade };

        mScreen.style.clipPath = 'none';
        if (aside <= 0.01) {
          mScreen.style.opacity = smoothstep(0.72, 0.95, ep).toFixed(3);
          mScreen.style.transform = `scale(${(1.06 - 0.06 * smoothstep(0.62, 1, ep)).toFixed(4)})`;
        } else {
          // My work.key plays: the desktop sinks back as the keynote grows out of the file's icon to fill the screen
          mScreen.style.opacity = (1 - smoothstep(0.35, 0.9, ea)).toFixed(3);
          mScreen.style.transform = `scale(${(1 - 0.06 * ea).toFixed(4)})`;
        }
        if (aside > 0) {
          const at = keyAt || (keyAt = keyIcon());
          if (knScreen) knScreen.style.transformOrigin = `${(at.x * 100).toFixed(2)}% ${(at.y * 100).toFixed(2)}%`;
          knT = `scale(${(0.1 + 0.9 * smoothstep(0, 0.8, aside)).toFixed(4)})`;
          knOp = smoothstep(0, 0.1, aside);
          dark = smoothstep(0.3, 0.8, aside);
          ui = smoothstep(0.75, 1, aside);
        }
      }
      // the keynote: its screen, the room going black behind it, then its chapters; the masthead goes dark with it
      if (!knScreen && kn) { knScreen = $('[data-kn-screen]', knEl); knUi = $$('.kn-bar, .kn-hint, .kn-prog, .kn-back', knEl); }
      if (knScreen) {
        knScreen.style.transform = aside >= 0.999 ? 'none' : knT;
        knScreen.style.opacity = knOp.toFixed(3);
      }
      knEl.style.backgroundColor = `rgba(0, 0, 0, ${dark.toFixed(3)})`;
      knUi.forEach((n) => { n.style.opacity = ui.toFixed(3); });
      root.classList.toggle('kn-dark', aside > 0.85);
      knEl.style.visibility = aside > 0.001 ? 'visible' : 'hidden';
      // the WebGL body takes the very numbers the CSS screen was just given, so the two stay in register
      if (macGl && inStage) macGl.render({ W, lid: lidDeg, lit: 1 - darkOp, ...pose });

      syncPlayers();
    }

    // Phones: progress runs 0 (cover) → 1 (desktop) → 2 (phone) with no dead zones, mapped onto the same scene positions
    const yOf = (p) => (p <= 1 ? a1 * p : b0 + (b1 - b0) * (p - 1));
    const pOf = (y) => (y <= a1 ? y / a1 : 1 + clamp((y - b0) / (b1 - b0)));
    function tweenTo(target, immediate = false) {
      cancelAnimationFrame(tweenRaf);
      const from = vP;
      if (immediate || reduce || from === target) { vP = target; tweening = false; frame(); return 0; }
      // the arrival (the envelope, the lid, the way into the screen) gets room to breathe; the keynote opening is quicker
      const lo = Math.min(from, target), hi = Math.max(from, target);
      const dur = 2600 * Math.max(0, Math.min(hi, 1) - lo) + 1100 * Math.max(0, hi - Math.max(lo, 1));
      const t0 = performance.now();
      // the keynote eases out (moves on the tap, settles softly); the arrival eases in and out
      const appOpen = lo >= 1;
      const ease = appOpen ? (p) => 1 - Math.pow(1 - p, 3) : (p) => 0.5 - Math.cos(Math.PI * p) / 2;
      tweening = true;
      const step = (now) => {
        const p = clamp((now - t0) / dur);
        vP = from + (target - from) * ease(p);
        frame();
        if (p < 1) tweenRaf = requestAnimationFrame(step);
        else { vP = target; tweening = false; frame(); }
      };
      tweenRaf = requestAnimationFrame(step);
      return dur;
    }
    function stepState(dir) {
      if (tweening) return;
      // in the keynote a swipe moves the slides; before the first one it goes back to the laptop
      if (Math.round(vP) === 2 && kn && !kn.atEdge(dir)) { dir > 0 ? kn.next() : kn.prev(); return; }
      const next = clamp(Math.round(vP) + dir, 0, 2);
      if (next === Math.round(vP)) return;
      if (next !== 1) closeAllWins(true);
      tweenTo(next);
    }
    // a vertical swipe anywhere outside the scrolling parts (the keynote's chapters, an open window) changes state
    const SCROLLERS = '.kn-bar, .win, .dt-wins, input, textarea, [data-slide-file]';
    let swipe = null;
    stage.addEventListener('touchstart', (e) => {
      if (wide.matches || e.touches.length !== 1 || e.target.closest(SCROLLERS)) { swipe = null; return; }
      swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() };
    }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
      if (swipe && !wide.matches && e.cancelable) e.preventDefault();
    }, { passive: false });
    stage.addEventListener('touchend', (e) => {
      if (!swipe || wide.matches) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
      swipe = null;
      if (Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx) * 1.2) stepState(dy < 0 ? 1 : -1);
    });
    let wheelLock = 0;
    stage.addEventListener('wheel', (e) => {
      if (wide.matches || e.target.closest(SCROLLERS)) return;
      e.preventDefault();
      if (Math.abs(e.deltaY) < 12 || performance.now() < wheelLock) return;
      wheelLock = performance.now() + 1100;
      stepState(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    // Once the keynote fills the window, scrolling moves the slides rather than the page: one slide per gesture (a
    // gesture ends at a short pause, or when a new push starts in a trackpad's coast). The page takes the scroll
    // back past the last slide, or before the first. Caught before Lenis sees it.
    let wheelAt = 0, wheelAbs = 0, wheelFired = 0, wheelArmed = false;
    addEventListener('wheel', (e) => {
      const now = performance.now(), abs = Math.abs(e.deltaY), gap = now - wheelAt, prevAbs = wheelAbs;
      wheelAt = now; wheelAbs = abs;
      const y = scrollY - deskTop, dir = e.deltaY > 0 ? 1 : -1;
      const own = wide.matches && kn && atPhone && y >= b1 - 2 && y <= end + 2 && !e.ctrlKey && abs > Math.abs(e.deltaX)
        && !e.target.closest?.(SCROLLERS) && !kn.atEdge(dir);
      if (!own) { wheelArmed = false; return; }
      e.preventDefault(); e.stopImmediatePropagation();
      // whatever scroll was still coasting stops here, on the keynote
      if (lenis && Math.abs(lenis.targetScroll - (deskTop + b1)) > 1) lenis.scrollTo(deskTop + b1, { immediate: true });
      if (gap > 200 || (now - wheelFired > 300 && abs > prevAbs * 2 && abs > 20)) wheelArmed = true;
      if (!wheelArmed || abs < 4) return;
      wheelArmed = false; wheelFired = now;
      dir > 0 ? kn.next() : kn.prev();
    }, { capture: true, passive: false });

    // Scroll to a target offset inside section.desk; returns how long it'll take (ms)
    function scrollToDesk(targetY, immediate = false) {
      interacted = true;
      if (!wide.matches) return tweenTo(Math.round(pOf(clamp(targetY, 0, b1))), immediate);
      const top = deskTop + targetY;
      if (immediate || reduce) {
        if (lenis) lenis.scrollTo(top, { immediate: true });
        else window.scrollTo(0, top);
        frame();
        return 0;
      }
      snapping = true;
      clearTimeout(snapTimer);
      // nothing moves between the open laptop and the keynote, so a jump across starts from the far side of it
      const at = scrollY - deskTop;
      if (at >= a1 - 2 && at <= b0 + 2 && targetY > b0) {
        if (lenis) lenis.scrollTo(deskTop + b0, { immediate: true }); else window.scrollTo(0, deskTop + b0);
      } else if (at >= a1 - 2 && at <= b0 + 2 && targetY < a1 - 2) {
        if (lenis) lenis.scrollTo(deskTop + a1, { immediate: true }); else window.scrollTo(0, deskTop + a1);
      }
      // each stretch at its own pace: three seconds for the envelope and the lid, two for the keynote coming out of
      // the screen, a moment for the still stretch between; eased gently in and out
      const from = scrollY - deskTop, lo = Math.min(from, targetY), hi = Math.max(from, targetY);
      const part = (a, b) => Math.max(0, Math.min(hi, b) - Math.max(lo, a)) / (b - a);
      const dur = Math.max(0.9, 3 * part(0, a1) + 0.4 * part(a1, b0) + 2.2 * part(b0, b1) + 0.4 * part(b1, end));
      if (lenis && wide.matches) lenis.scrollTo(top, { duration: dur, easing: (t) => 0.5 - Math.cos(Math.PI * t) / 2 });
      else window.scrollTo({ top, behavior: 'smooth' });
      setTimeout(() => {
        if (wide.matches) {
          if (lenis) lenis.scrollTo(top, { immediate: true });
          else window.scrollTo(0, top);
        }
        snapping = false;
        frame();
      }, dur * 1000 + 20);
      return dur * 1000;
    }

    // Direction-aware snap after ~160ms idle
    function checkSnap() {
      if (!wide.matches || reduce || snapping || pointerDown) return;
      const rect = desk.getBoundingClientRect();
      const y = -rect.top;
      if (y <= 2 || y >= end - 2) return;
      if (y > 0 && y < a1) {
        const prog = y / a1;
        const dest = (scrollDir >= 0 ? prog > 0.12 : prog > 0.88) ? a1 : 0;
        scrollToDesk(dest);
      } else if (y > b0 && y < b1) {
        const prog = (y - b0) / (b1 - b0);
        const dest = (scrollDir >= 0 ? prog > 0.12 : prog > 0.88) ? b1 : b0;
        scrollToDesk(dest);
      }
    }

    let rafScroll = 0;
    addEventListener('scroll', () => {
      const dy = scrollY - lastScrollY;
      if (Math.abs(dy) > 0.5) { scrollDir = dy > 0 ? 1 : -1; interacted = true; }
      lastScrollY = scrollY;
      if (!rafScroll) rafScroll = requestAnimationFrame(() => { rafScroll = 0; frame(); });
      if (!snapping && !reduce) {
        clearTimeout(snapTimer);
        snapTimer = setTimeout(checkSnap, 160);
      }
    }, { passive: true });

    addEventListener('pointerdown', () => { pointerDown = true; interacted = true; clearTimeout(snapTimer); }, { passive: true });
    const endPointer = () => {
      if (!pointerDown) return;
      pointerDown = false;
      if (!snapping && !reduce) { clearTimeout(snapTimer); snapTimer = setTimeout(checkSnap, 160); }
    };
    addEventListener('pointerup', endPointer, { passive: true });
    addEventListener('pointercancel', endPointer, { passive: true });

    // Shortcuts & lid drag
    // The masthead's Laptop and Phone links are shortcuts too.
    const shortcut = (sel, fn) => $$(sel).forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); setMenu(false); fn(); }));
    shortcut('[data-desk-open]', () => {
      const t = scrollToDesk(a1);
      setTimeout(() => $('.dt-app', desktop)?.focus({ preventScroll: true }), t + 40);
    });
    shortcut('[data-desk-phone]', () => {
      closeAllWins(true);
      const t = scrollToDesk(b1);
      setTimeout(() => kn?.focus(), t + 40);
    });
    $$('[data-desk-laptop]', desk).forEach((b) => b.addEventListener('click', () => {
      const t = scrollToDesk(b0);
      setTimeout(() => $('.dt-app', desktop)?.focus({ preventScroll: true }), t + 40);
    }));

    // Drag the Air up out of its envelope (or the lid open), or click it to open
    let lidDrag = null;
    const dragStart = (e) => {
      if (e.button > 0) return;
      if (atDesk || atPhone) return;
      if (e.pointerType === 'touch') return; // touch uses native scroll
      lidDrag = { id: e.pointerId, startY: e.clientY, startScroll: clamp(-desk.getBoundingClientRect().top, 0, a1), moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    const dragMove = (e) => {
      if (!lidDrag || e.pointerId !== lidDrag.id) return;
      const dy = lidDrag.startY - e.clientY;
      if (Math.abs(dy) > 5) lidDrag.moved = true;
      if (!lidDrag.moved) return;
      const target = clamp(lidDrag.startScroll + (dy / 300) * a1, 0, a1);
      scrollDir = dy >= 0 ? 1 : -1;
      scrollToDesk(target, true);
    };
    const endLidDrag = (e) => {
      if (!lidDrag || e.pointerId !== lidDrag.id) return;
      const d = lidDrag;
      lidDrag = null;
      if (!d.moved) scrollToDesk(a1);
      else checkSnap();
    };
    for (const el of [mac, envFront]) {
      el.addEventListener('pointerdown', dragStart);
      el.addEventListener('pointermove', dragMove);
      el.addEventListener('pointerup', endLidDrag);
      el.addEventListener('pointercancel', endLidDrag);
    }
    // a tap on the envelope opens it on a phone too
    envFront.addEventListener('click', () => { if (!wide.matches && !tweening && Math.round(vP) === 0) tweenTo(1); });

    /* ---------- Players & Title Card (titled) ---------- */

    function makePlayer(note, bodyEl, isPhoneView) {
      const m = isPhoneView && (note.dataset.mVideo || note.dataset.mHtml);
      const videoName = m && note.dataset.mVideo ? note.dataset.mVideo : note.dataset.video;
      const htmlName = m && note.dataset.mHtml ? note.dataset.mHtml : note.dataset.html;
      let L;
      if (videoName) {
        let v = $('video', bodyEl);
        if (!v) {
          v = document.createElement('video');
          v.className = 'dv-video';
          v.muted = true; v.playsInline = true; v.preload = 'none';
          v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
          bodyEl.prepend(v);
        }
        v.hidden = false;
        const src = MEDIA + videoName;
        const load = () => { if (v.dataset.src !== src) { v.dataset.src = src; v.poster = `${src}-0.jpg${MV}`; v.src = `${src}.mp4${MV}`; } };
        const redraw = () => { if (v.readyState >= 1) v.currentTime = v.currentTime; };
        L = {
          el: v, load,
          get elapsed() { return v.currentTime * 1000; },
          get duration() { return (v.duration || 12) * 1000; },
          start(onEnd) { load(); v.loop = !onEnd; v.onended = onEnd || null; try { v.currentTime = 0; } catch (e) {} v.play().catch(redraw); },
          resume() { load(); v.play().catch(redraw); },
          pause() { v.pause(); },
          still() { load(); v.pause(); redraw(); },
        };
      } else if (htmlName) {
        let box = $(`.dv-html[data-html="${htmlName}"]`, bodyEl);
        if (!box) {
          box = document.createElement('div');
          box.className = 'dv-html';
          box.dataset.html = htmlName;
          bodyEl.prepend(box);
        }
        box.hidden = false;
        const c = clock(htmlDemos[htmlName](box));
        L = {
          el: box, load() {},
          get elapsed() { return c.elapsed; },
          get duration() { return c.duration; },
          start(onEnd) { const done = onEnd || (() => c.start(done)); c.start(done); },
          resume() { c.resume(); },
          pause() { c.pause(); },
          still() { c.still(); },
        };
      }
      return L;
    }

    // What I did, in a few lines: the kicker, headline, result, up to two more numbers and three "Worked with" tags.
    const INTRO_HTML = '<p class="intro-kick"></p><p class="intro-title"></p><p class="intro-stat"><span class="marker"></span></p><p class="intro-lab"></p><ul class="intro-m"></ul><ul class="row-tags intro-tags"></ul>';
    function fillIntro(note, introEl) {
      const stat = $('.note-stat', note)?.textContent || '';
      if (!stat) return false;
      $('.intro-kick', introEl).textContent = $('.note-kick', note)?.textContent || '';
      $('.intro-title', introEl).textContent = $('.note-title', note)?.textContent.trim().replace(/\s+/g, ' ') || '';
      $('.intro-stat .marker', introEl).textContent = stat;
      $('.intro-lab', introEl).textContent = $('.note-lab', note)?.textContent || '';
      const facts = (note.dataset.facts || '').split('|').filter(Boolean).slice(0, 2).map((f) => f.split(': '));
      $('.intro-m', introEl).innerHTML = facts.map(([l, v]) => `<li><b>${v}</b>${l}</li>`).join('');
      const tags = (note.dataset.tags || '').split('|').filter(Boolean).slice(0, 3);
      $('.intro-tags', introEl).innerHTML = tags.map((t) => `<li>${t}</li>`).join('');
      introEl.style.setProperty('--tint', tintFor(note.dataset.chapter));
      return true;
    }

    // On the laptop the demo starts at once and the summary floats over it until it's closed (or after a few seconds).
    const POP_MS = 7000;
    function summarised(L, note, introEl) {
      if (!L || !fillIntro(note, introEl)) return L;
      let timer = 0;
      const hide = () => { clearTimeout(timer); introEl.classList.remove('on'); };
      $('.intro-x', introEl)?.addEventListener('click', (e) => { e.stopPropagation(); hide(); });
      introEl.addEventListener('click', (e) => { if (e.target === introEl) hide(); });
      return {
        el: L.el,
        get elapsed() { return L.elapsed; },
        get duration() { return L.duration; },
        get media() { return L.elapsed; },
        start(onEnd) {
          L.start(onEnd);
          introEl.classList.add('on');
          clearTimeout(timer);
          if (!reduce) timer = setTimeout(hide, POP_MS);
        },
        resume() { L.resume(); },
        pause() { L.pause(); },
        still() { L.still(); introEl.classList.add('on'); },
      };
    }

    /* ---------- Timed Ink Notes (.mk) ---------- */

    function setActiveInk(player, note, hostEl, isPhoneCut) {
      activePlayer = player;
      activeMkHost = hostEl;
      activeMarkIdx = -1;
      mk.classList.remove('on');
      if (!player || !note) { activeMarks = []; return; }
      activeMarks = $$('.note-marks li', note).map((li) => ({
        at: +(isPhoneCut && li.dataset.mAt ? li.dataset.mAt : li.dataset.at),
        y: +li.dataset.y || 50,
        text: li.textContent,
      }));
    }

    function tickInk() {
      if (!activePlayer || !activeMarks.length) return;
      const tm = activePlayer.media === undefined ? activePlayer.elapsed : activePlayer.media;
      let m = -1;
      if (tm >= 0) activeMarks.forEach((x, k) => { if (tm >= x.at * 1000) m = k; });
      if (m !== activeMarkIdx) {
        activeMarkIdx = m;
        mk.classList.remove('on');
        if (m >= 0) {
          void mk.offsetWidth;
          mkText.textContent = activeMarks[m].text;
          mk.style.setProperty('--y', activeMarks[m].y);
          mk.classList.toggle('mk-top', activeMarks[m].y >= 50);
          // Place beside the laptop on wide screens when margin >= 180px; otherwise as an ivory pill inside the window.
          if (!wide.matches) {
            if (activeMkHost && mk.parentElement !== activeMkHost) activeMkHost.append(mk);
            mk.classList.add('mk--pill');
          } else if (atDesk) {
            const macRect = macScreen.getBoundingClientRect();
            const stRect = stage.getBoundingClientRect();
            const rightMargin = stRect.right - macRect.right;
            if (rightMargin >= 180) {
              if (mk.parentElement !== stage) stage.append(mk);
              mk.classList.remove('mk--pill');
              mk.style.setProperty('--mk-x', `${Math.round(macRect.right - stRect.left + 16)}px`);
              mk.style.setProperty('--mk-w', `${Math.round(rightMargin - 28)}px`);
            } else {
              if (activeMkHost && mk.parentElement !== activeMkHost) activeMkHost.append(mk);
              mk.classList.add('mk--pill');
            }
          }
          mk.classList.add('on');
        }
      }
      if (activePlayer.running) mkTimer = requestAnimationFrame(tickInk);
    }

    function syncPlayers() {
      cancelAnimationFrame(mkTimer);
      const canPlay = inStage && !document.hidden;
      deskFan?.run(canPlay && atDesk);
      // Laptop windows: only the front window plays when atDesk
      const frontWin = wins[wins.length - 1];
      wins.forEach((w) => {
        if (!w.player) return;
        const wantWin = canPlay && atDesk && w === frontWin && w.t >= 0.95;
        if (reduce && wantWin && !w.started) { w.started = true; w.player.still(); }
        else if (wantWin && !reduce && !w.running) {
          w.running = true;
          w.player.running = true;
          if (w.started) w.player.resume();
          else { w.started = true; w.player.start(); }
        } else if ((!wantWin || reduce) && w.running) {
          w.running = false;
          w.player.running = false;
          w.player.pause();
        }
      });

      // The keynote plays while it fills the window
      kn?.run(canPlay && atPhone);

      // Drive timed ink notes for whichever player is active
      if (atDesk && frontWin?.player && frontWin.t >= 0.95) {
        setActiveInk(frontWin.player, frontWin.note, frontWin.body, !wide.matches);
        if (frontWin.running) mkTimer = requestAnimationFrame(tickInk);
      } else {
        setActiveInk(null, null, null, false);
      }
    }

    // say-hi.txt opens by the visitor's name when they gave one on the cover
    function greetTxt(el) {
      const first = ($('[data-visitor]')?.value || '').trim().split(/\s+/)[0];
      const line = $('[data-txt-hi]', el);
      if (line) line.textContent = first ? `Hi ${first},` : 'Hi,';
    }

    /* ---------- Window Manager (Desktop Apps & Files) ---------- */

    // apps recorded on a phone open in a phone-shaped window, not full screen
    const PHONE_WIN = new Set(['pathways', 'desk']);
    function winSizeFor(key) {
      if (key === 'ads' || key === 'money-plan' || key === 'gbf') return { w: 0.64, aspect: 1.6 };
      if (PHONE_WIN.has(key)) return { h: 0.96, phone: 720 / 1466 };
      if (key === 'mis' || key === 'ai') return { w: 0.64, h: 0.72 };
      if (key === 'writing') return { w: 0.8, h: 0.86 };
      if (key === 'kit') return { w: 0.48, h: 0.66 };
      if (key === 'toss') return { w: 0.6, h: 0.76 };
      if (key === 'pixis') return { w: 0.56, h: 0.66 };
      return { w: 0.42, h: 0.48 };
    }

    function populateWinBody(key, note, body) {
      if (PHONE_WIN.has(key) && wide.matches) return makePlayer(note, body, false);
      if (note?.dataset.video || note?.dataset.html) {
        const introEl = document.createElement('div');
        introEl.className = 'intro intro--pop';
        introEl.innerHTML = `<div class="intro-card" role="note">${INTRO_HTML}<button class="intro-x" type="button" aria-label="Close the summary">×</button></div>`;
        body.append(introEl);
        const raw = makePlayer(note, body, !wide.matches);
        return summarised(raw, note, introEl);
      }
      if (key === 'toss') return window.Toss?.(body, { deskFan, onScore: () => $('.dt-trash', desktop)?.classList.add('is-full') }) || null;
      body.classList.add('win-body--scroll');
      if (key === 'mis') {
        body.append(tpls.mis.content.cloneNode(true));
        $$('[data-sketch]', body).forEach((el) => sketch(el, series[el.dataset.sketch], { w: 460, h: 200, labels: true }));
        $$('[data-sketch-spark]', body).forEach((el) => sketch(el, series[el.dataset.sketchSpark], { w: 116, h: 42, labels: false }));
      } else if (tpls[key]) {
        body.append(tpls[key].content.cloneNode(true));
        if (key === 'hi') greetTxt(body);
      } else if (key === 'writing') {
        body.classList.remove('win-body--scroll');
        buildReader(body);
      } else if (note?.dataset.article) {
        body.classList.remove('win-body--scroll');
        const iframe = document.createElement('iframe');
        iframe.className = 'win-iframe';
        iframe.src = `${note.dataset.article}?embed=1&v=${BUILD}`;
        iframe.title = note.dataset.title || 'Article';
        iframe.addEventListener('load', () => {
          try { if (iframe.contentDocument) iframe.contentDocument.documentElement.dataset.theme = 'light'; } catch (e) {}
        });
        body.append(iframe);
      }
      return null;
    }

    function focusWin(w) {
      const idx = wins.indexOf(w);
      if (idx < 0) return;
      wins.splice(idx, 1);
      wins.push(w);
      wins.forEach((item, i) => {
        item.el.style.zIndex = String(++zCounter);
        item.el.classList.toggle('is-front', i === wins.length - 1);
      });
      if (dtFront) dtFront.textContent = (w.note?.dataset.title || '').split('·')[0].trim() || 'Finder';
      syncPlayers();
    }

    function measureWinGeom(w) {
      if (!wide.matches) {
        w.box = { left: 0, top: 0, width: innerWidth, height: innerHeight };
        const ir = w.fromEl?.getBoundingClientRect() || { left: innerWidth * 0.5, top: innerHeight * 0.5, width: 48, height: 48 };
        w.fromBox = { left: ir.left, top: ir.top, width: ir.width, height: ir.height };
        return;
      }
      const hostRect = dtWins.getBoundingClientRect();
      const hostW = dtWins.clientWidth || hostRect.width || 800;
      const hostH = dtWins.clientHeight || hostRect.height || 480;
      const scale = hostRect.width / hostW || 1;

      if (w.maximized) {
        w.el.style.left = '0px';
        w.el.style.top = '0px';
        w.el.style.width = `${hostW}px`;
        w.el.style.height = `${hostH}px`;
        w.box = { left: 0, top: 0, width: hostW, height: hostH };
      } else {
        const spec = winSizeFor(w.key);
        const barH = 34;
        const winW = Math.round(spec.phone ? (hostH * spec.h - barH) * spec.phone : hostW * spec.w);
        const winH = spec.aspect ? Math.min(hostH - 20, Math.round(winW / spec.aspect) + barH) : Math.round(hostH * spec.h);
        const off = (w.cascade % 4 - 1) * 16;
        const left = Math.round(clamp((hostW - winW) * 0.5 + off, 10, Math.max(10, hostW - winW - 10)));
        const top = Math.round(clamp((hostH - winH) * 0.14 + off * 0.6, 6, Math.max(6, hostH - winH - 6)));
        w.el.style.left = `${left}px`;
        w.el.style.top = `${top}px`;
        w.el.style.width = `${winW}px`;
        w.el.style.height = `${winH}px`;
        w.box = { left, top, width: winW, height: winH };
      }

      const iconEl = $('.dt-icon, .dt-ficon', w.fromEl) || w.fromEl;
      const ir = iconEl ? iconEl.getBoundingClientRect() : hostRect;
      w.fromBox = {
        left: (ir.left - hostRect.left) / scale,
        top: (ir.top - hostRect.top) / scale,
        width: Math.max(24, ir.width / scale),
        height: Math.max(24, ir.height / scale),
      };
    }

    function syncWinControls(w) {
      w.el.classList.toggle('is-max', !!w.maximized && !w.theater);
      w.el.classList.toggle('is-theater', !!w.theater);
      const fsBtn = $('[data-win-fs]', w.el);
      if (fsBtn) {
        if (w.theater) {
          fsBtn.textContent = 'In laptop ↙';
          fsBtn.setAttribute('aria-label', 'Return window to laptop screen');
        } else if (w.maximized) {
          fsBtn.textContent = 'Windowed';
          fsBtn.setAttribute('aria-label', 'Switch to floating window');
        } else {
          fsBtn.textContent = 'Full screen';
          fsBtn.setAttribute('aria-label', 'Maximize window in laptop screen');
        }
      }
    }

    function toggleWinMax(w, forceMax) {
      if (!wide.matches) return;
      if (w.theater) {
        w.theater = false;
        if (w.el.parentElement !== dtWins) dtWins.append(w.el);
      }
      w.maximized = forceMax !== undefined ? forceMax : !w.maximized;
      syncWinControls(w);
      measureWinGeom(w);
      setWinT(w, 1);
      syncPlayers();
    }

    function toggleWinTheater(w, forceTheater) {
      if (!wide.matches) return;
      w.theater = forceTheater !== undefined ? forceTheater : !w.theater;
      if (w.theater) {
        if (w.el.parentElement !== stage) stage.append(w.el);
        w.el.style.transform = 'none';
        w.el.style.opacity = '1';
      } else {
        if (w.el.parentElement !== dtWins) dtWins.append(w.el);
        measureWinGeom(w);
        setWinT(w, 1);
      }
      syncWinControls(w);
      syncPlayers();
    }

    function setWinT(w, t, dragOffset = null) {
      w.t = clamp(t);
      if (w.theater) {
        w.el.style.transform = 'none';
        w.el.style.opacity = '1';
        return;
      }
      const { left, top, width, height } = w.box;
      const fb = w.fromBox;
      const dx = (fb.left - left) * (1 - w.t) + (dragOffset ? dragOffset.x * (1 - w.t) : 0);
      const dy = (fb.top - top) * (1 - w.t) + (dragOffset ? dragOffset.y * (1 - w.t) : 0);
      const sx = (fb.width / width) + (1 - fb.width / width) * w.t;
      const sy = (fb.height / height) + (1 - fb.height / height) * w.t;
      if (w.t >= 0.999 && !dragOffset) {
        w.el.style.transform = 'none';
        w.el.style.opacity = '1';
      } else {
        w.el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
        w.el.style.opacity = clamp(w.t * 1.6).toFixed(3);
      }
    }

    function animateWinT(w, targetT, onDone) {
      cancelAnimationFrame(w.raf);
      if (reduce) {
        setWinT(w, targetT);
        if (onDone) onDone();
        syncPlayers();
        return;
      }
      const startT = w.t;
      const t0 = performance.now();
      const dur = targetT > startT ? 400 : 280;
      const step = (now) => {
        const p = clamp((now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        setWinT(w, startT + (targetT - startT) * e);
        if (p < 1) w.raf = requestAnimationFrame(step);
        else { setWinT(w, targetT); if (onDone) onDone(); syncPlayers(); }
      };
      w.raf = requestAnimationFrame(step);
    }

    function createWin(key, fromEl) {
      const existing = wins.find((x) => x.key === key);
      if (existing) {
        focusWin(existing);
        return existing;
      }
      if (!wide.matches) closeAllWins(true);
      else if (wins.length >= 3) closeWin(wins[0], true);

      const note = notesByKey[key];
      const titleText = note?.dataset.title || key;
      const el = document.createElement('div');
      el.className = `win is-front is-max${PHONE_WIN.has(key) ? ' is-phoneapp' : ''}`;
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', titleText);

      let extLink = '';
      if (note?.dataset.article) extLink = `<a class="win-ext" href="${note.dataset.article}">Full page ↗</a>`;
      else if (key === 'writing') extLink = `<a class="win-ext" href="${readerArt}" data-reader-ext>Full page ↗</a>`;
      else if (key === 'gbf') extLink = '<a class="win-ext" href="https://www.gbf-blr.com" target="_blank" rel="noopener">Visit ↗</a>';
      else if (key === 'money-plan') extLink = '<a class="win-ext" href="runway/" target="_blank" rel="noopener">Visit ↗</a>';
      else if (key === 'pathways') extLink = '<a class="win-ext" href="https://pathways.borderplus.co" target="_blank" rel="noopener">Visit ↗</a>';

      el.innerHTML = `<div class="win-bar"><div class="win-lights"><button class="win-dot win-dot--close" type="button" data-win-close aria-label="Close ${titleText}">×</button><button class="win-dot win-dot--min" type="button" data-win-mode="window" aria-label="Toggle windowed mode">–</button><button class="win-dot win-dot--full" type="button" data-win-mode="theater" aria-label="Toggle full screen">+</button></div><span class="win-title">${titleText}</span><div class="win-actions"><button class="win-fs" type="button" data-win-fs>Windowed</button>${extLink}</div></div><div class="win-body"></div>`;
      dtWins.append(el);

      const body = $('.win-body', el);
      const player = populateWinBody(key, note, body);
      const w = { key, note, el, body, player, fromEl, cascade: cascadeIdx++, maximized: !(wide.matches && PHONE_WIN.has(key)), theater: false, t: 0, raf: 0, started: false, running: false };
      wins.push(w);
      syncWinControls(w);
      measureWinGeom(w);
      setWinT(w, 0);
      focusWin(w);

      if (!wide.matches) {
        root.classList.add('sheet-open');
        lenis?.stop();
      }

      $('[data-win-close]', el).addEventListener('click', (e) => { e.stopPropagation(); closeWin(w); });
      $('[data-win-mode="window"]', el).addEventListener('click', (e) => { e.stopPropagation(); toggleWinMax(w); });
      $('[data-win-mode="theater"]', el).addEventListener('click', (e) => { e.stopPropagation(); toggleWinTheater(w); });
      $('[data-win-fs]', el).addEventListener('click', (e) => {
        e.stopPropagation();
        if (w.theater) toggleWinTheater(w, false);
        else toggleWinMax(w);
      });
      el.addEventListener('pointerdown', () => focusWin(w));

      // Title-bar double-click toggles full-screen/windowed on wide screens; drag moves windowed windows; swipe-down closes on phones
      const bar = $('.win-bar', el);
      bar.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, a') || !wide.matches) return;
        toggleWinMax(w);
      });
      let dragState = null;
      bar.addEventListener('pointerdown', (e) => {
        if (e.button > 0 || e.target.closest('button, a')) return;
        focusWin(w);
        if (wide.matches && (w.maximized || w.theater)) return;
        dragState = { id: e.pointerId, sx: e.clientX, sy: e.clientY, origL: w.box.left, origT: w.box.top };
        bar.setPointerCapture(e.pointerId);
      });
      bar.addEventListener('pointermove', (e) => {
        if (!dragState || e.pointerId !== dragState.id) return;
        const dx = e.clientX - dragState.sx, dy = e.clientY - dragState.sy;
        if (!wide.matches) {
          if (dy > 0) el.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
          return;
        }
        const hostW = dtWins.clientWidth, hostH = dtWins.clientHeight;
        w.box.left = clamp(dragState.origL + dx, -w.box.width * 0.4, hostW - w.box.width * 0.6);
        w.box.top = clamp(dragState.origT + dy, 0, hostH - 36);
        el.style.left = `${Math.round(w.box.left)}px`;
        el.style.top = `${Math.round(w.box.top)}px`;
      });
      const endBarDrag = (e) => {
        if (!dragState || e.pointerId !== dragState.id) return;
        const dy = e.clientY - dragState.sy;
        dragState = null;
        if (!wide.matches) {
          if (dy > 90) closeWin(w);
          else el.style.transform = 'none';
        }
      };
      bar.addEventListener('pointerup', endBarDrag);
      bar.addEventListener('pointercancel', endBarDrag);

      return w;
    }

    function openWin(key, fromEl) {
      const w = createWin(key, fromEl);
      fromEl?.classList.add('is-opened');
      animateWinT(w, 1, () => {
        $('[data-win-close]', w.el)?.focus({ preventScroll: true });
      });
    }

    function closeWin(w, immediate = false) {
      const idx = wins.indexOf(w);
      if (idx < 0) return;
      wins.splice(idx, 1);
      w.player?.closing?.(immediate);
      if (w.theater) {
        w.theater = false;
        w.el.classList.remove('is-theater');
        if (w.el.parentElement !== dtWins) dtWins.append(w.el);
      }
      if (w.player) { w.player.pause(); w.running = false; }
      const finish = () => {
        w.el.remove();
        if (!wins.length) {
          if (dtFront) dtFront.textContent = 'Finder';
          if (!wide.matches) { root.classList.remove('sheet-open'); lenis?.start(); }
        } else {
          focusWin(wins[wins.length - 1]);
        }
        syncPlayers();
        if (!immediate) w.fromEl?.focus({ preventScroll: true });
      };
      if (immediate) { cancelAnimationFrame(w.raf); finish(); }
      else animateWinT(w, 0, finish);
    }

    function closeAllWins(immediate = false) {
      [...wins].forEach((w) => closeWin(w, immediate));
    }

    // Desktop apps: click opens
    $$('.dt-app', desktop).forEach((btn) => {
      btn.addEventListener('click', () => {
        const launching = !wins.some((x) => x.key === btn.dataset.open);
        if (launching && !reduce && wide.matches) {
          btn.classList.remove('is-launching');
          void btn.offsetWidth;
          btn.classList.add('is-launching');
          setTimeout(() => { btn.classList.remove('is-launching'); openWin(btn.dataset.open, btn); }, 520);
        } else openWin(btn.dataset.open, btn);
      });
    });

    // Files: click, Enter, or slide/drag to open (§6 & §8)
    $$('[data-slide-file]', desktop).forEach((btn) => {
      let slide = null;
      btn.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        slide = { id: e.pointerId, sx: e.clientX, sy: e.clientY, win: null, dragging: false };
        btn.setPointerCapture(e.pointerId);
      });
      btn.addEventListener('pointermove', (e) => {
        if (!slide || e.pointerId !== slide.id) return;
        const dx = e.clientX - slide.sx, dy = e.clientY - slide.sy;
        const dist = wide.matches ? Math.hypot(dx, dy) : Math.max(0, -dy);
        if (!slide.dragging && dist > 6) {
          slide.dragging = true;
          slide.win = createWin(btn.dataset.open, btn);
        }
        if (!slide.dragging || !slide.win) return;
        const threshold = wide.matches ? 200 : innerHeight * 0.35;
        const t = clamp(dist / threshold);
        setWinT(slide.win, t, { x: dx * 0.35, y: dy * 0.35 });
      });
      const endSlide = (e) => {
        if (!slide || e.pointerId !== slide.id) return;
        const s = slide;
        slide = null;
        if (!s.dragging) return; // plain click handler will run
        if (s.win.t > 0.4) {
          btn.classList.add('is-opened');
          animateWinT(s.win, 1, () => $('[data-win-close]', s.win.el)?.focus({ preventScroll: true }));
        } else {
          closeWin(s.win);
        }
      };
      btn.addEventListener('pointerup', endSlide);
      btn.addEventListener('pointercancel', endSlide);
      btn.addEventListener('click', () => {
        const existing = wins.find((x) => x.key === btn.dataset.open);
        if (existing && existing.t > 0.1) return;
        openWin(btn.dataset.open, btn);
      });
    });

    /* ---------- Writing: a Leopard stack that fans out, and a reader app ----------
       The articles are the .note[data-article] entries. Clicking the stack throws them out of the pile into a
       grid (Leopard's Stacks); picking one opens the reader, a source list of every article beside the page. */

    const ARTS = $$('.desk-data .note[data-article]', desk).map((n) => {
      const [title, mins] = (n.dataset.title || '').split('·').map((x) => x.trim());
      return { href: n.dataset.article, title, short: n.dataset.short || title, mins: mins || '', dek: n.dataset.dek || '' };
    });
    let readerArt = ARTS[0]?.href || '';
    const fanBtn = $('[data-fan]', desktop), fan = $('[data-fan-panel]', desktop), fanList = $('.dt-fan-list', fan);
    if (ARTS[0]) { $('[data-fan-k]', desktop).textContent = ARTS[0].mins; $('[data-fan-t]', desktop).textContent = ARTS[0].short; }
    fanList.innerHTML = ARTS.map((a, i) => `<li style="--i:${i}"><button type="button" class="dt-fan-item" data-art="${a.href}"><span class="dt-fan-doc"><b>${a.short}</b><i></i><i></i><i></i><em>${a.mins}</em></span><span class="dt-fan-name">${a.short}</span></button></li>`).join('');
    const fanOpen = () => !fan.hidden;
    function placeFan() {
      const dr = desktop.getBoundingClientRect(), sc = dr.width / desktop.offsetWidth || 1;
      const sr = fanBtn.getBoundingClientRect();
      const sx = (sr.left - dr.left + sr.width / 2) / sc, sy = (sr.top - dr.top + sr.height / 2) / sc;
      const fw = fan.offsetWidth, fh = fan.offsetHeight, W0 = desktop.offsetWidth, H0 = desktop.offsetHeight;
      let left, top;
      if (wide.matches) { left = sx - sr.width / sc - fw; top = Math.min(Math.max(sy - fh * 0.32, 30), H0 - fh - 70); }
      else { left = (W0 - fw) / 2; top = Math.min(Math.max(sy + sr.height / sc * 0.7, 20), H0 - fh - 20); }
      fan.style.left = `${Math.round(left)}px`; fan.style.top = `${Math.round(top)}px`;
      fan.style.setProperty('--ax', `${Math.round(sx - left)}px`);
      fan.style.setProperty('--ay', `${Math.round(sy - top)}px`);
      // each document starts on the pile and flies to its cell
      $$('.dt-fan-doc', fan).forEach((d) => {
        const r = d.getBoundingClientRect();
        d.style.setProperty('--fx', `${Math.round((sr.left + sr.width / 2 - r.left - r.width / 2) / sc)}px`);
        d.style.setProperty('--fy', `${Math.round((sr.top + sr.height / 2 - r.top - r.height / 2) / sc)}px`);
      });
    }
    function setFan(on) {
      if (on === fanOpen() && !fan.classList.contains('is-closing')) return;
      clearTimeout(fan._t);
      fanBtn.setAttribute('aria-expanded', String(on));
      fanBtn.classList.toggle('is-fanned', on);
      if (on) {
        fan.classList.remove('is-open', 'is-closing');
        fan.hidden = false;
        placeFan();
        void fan.offsetWidth;
        fan.classList.add('is-open');
        setTimeout(() => $('.dt-fan-item', fan)?.focus({ preventScroll: true }), 300);
      } else {
        fan.classList.add('is-closing');
        fan.classList.remove('is-open');
        fan._t = setTimeout(() => { fan.hidden = true; fan.classList.remove('is-closing'); }, reduce ? 0 : 420);
      }
    }
    fanBtn.addEventListener('click', (e) => { e.stopPropagation(); setFan(!fanOpen()); });
    fan.addEventListener('click', (e) => {
      const b = e.target.closest('[data-art]');
      if (!b) return;
      setFan(false);
      openReader(b.dataset.art, $('.dt-fan-doc', b));
    });
    document.addEventListener('pointerdown', (e) => { if (fanOpen() && !e.target.closest('[data-fan-panel], [data-fan]')) setFan(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fanOpen()) { setFan(false); fanBtn.focus(); } });

    function openReader(href, fromEl) {
      readerArt = href;
      const w = wins.find((x) => x.key === 'writing');
      if (w) { showArticle(w.body, href); focusWin(w); return; }
      openWin('writing', fromEl || fanBtn);
    }

    function buildReader(body) {
      const rd = document.createElement('div');
      rd.className = 'rd';
      rd.innerHTML = `<aside class="rd-side"><p class="rd-h">Articles</p><ul>${ARTS.map((a) => `<li><button type="button" data-rd="${a.href}"><span class="rd-ico" aria-hidden="true"></span><span class="rd-t"><b>${a.title}</b><i class="rd-short">${a.short}</i><small>${a.mins}</small></span></button></li>`).join('')}</ul><p class="rd-h">Also</p><ul><li><button type="button" data-rd-kit><span class="rd-ico rd-ico--zip" aria-hidden="true"></span><span class="rd-t"><b>agent-files.zip</b><small>The starter kit</small></span></button></li></ul></aside><div class="rd-main"><div class="rd-page"></div></div>`;
      body.append(rd);
      $$('[data-rd]', rd).forEach((b) => b.addEventListener('click', () => showArticle(body, b.dataset.rd)));
      $('[data-rd-kit]', rd).addEventListener('click', () => openWin('kit', $('[data-rd-kit]', rd)));
      showArticle(body, readerArt, true);
    }

    function showArticle(body, href, first = false) {
      const page = $('.rd-page', body);
      if (!page) return;
      readerArt = href;
      $$('[data-rd]', body).forEach((b) => b.classList.toggle('is-on', b.dataset.rd === href));
      $('[data-rd].is-on', body)?.scrollIntoView({ block: 'nearest' });
      const art = ARTS.find((a) => a.href === href);
      const win = body.closest('.win');
      if (win) {
        $('.win-title', win).textContent = art ? (wide.matches ? `Writing — ${art.title}` : art.short) : 'Writing';
        const ext = $('[data-reader-ext]', win);
        if (ext) ext.href = href;
      }
      const old = $('iframe', page);
      if (old && old.dataset.src === href) return;
      const iframe = document.createElement('iframe');
      iframe.className = 'win-iframe rd-frame';
      iframe.title = art?.title || 'Article';
      iframe.dataset.src = href;
      iframe.src = `${href}?embed=1&v=${BUILD}`;
      if (!first && !reduce) iframe.classList.add('is-coming');
      iframe.addEventListener('load', () => {
        try { if (iframe.contentDocument) iframe.contentDocument.documentElement.dataset.theme = 'light'; } catch (e) {}
        requestAnimationFrame(() => iframe.classList.remove('is-coming'));
        if (old) { old.classList.add('is-going'); setTimeout(() => old.remove(), reduce ? 0 : 520); }
      }, { once: true });
      page.append(iframe);
    }

    /* ---------- The keynote (assets/keynote.js): the work after the laptop, one idea per slide ----------
       It reads the same notes as the laptop and plays the same recordings and recreations, through makePlayer. */

    const greetTalk = (el) => {
      const first = ($('[data-visitor]')?.value || '').trim().split(/\s+/)[0];
      const t = $('[data-visitor-talk]', el);
      if (t) t.textContent = first ? `Let's talk, ${first}.` : "Let's talk.";
    };
    kn = window.Keynote?.(knEl, { notes: $$('.desk-data .note', desk), makePlayer, narrow: () => !wide.matches, greet: greetTalk }) || null;
    syncPlayers();

    // Esc closes the front window, or takes it out of theater mode; in the keynote it goes back to the laptop
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !wins.length && atPhone) { e.preventDefault(); $('.desk-step--laptop', desk)?.click(); return; }
      if (e.key !== 'Escape' || !wins.length) return;
      e.preventDefault();
      const front = wins[wins.length - 1];
      if (front.theater) toggleWinTheater(front, false);
      else closeWin(front);
    });

    document.addEventListener('visibilitychange', syncPlayers);
    wide.addEventListener('change', () => { syncBreakpoint(); measure(); });
    addEventListener('resize', () => {
      measure();
      wins.forEach((w) => { measureWinGeom(w); setWinT(w, w.t); });
    });

    syncBreakpoint();
    measure();
    // Safari can run this before the stylesheet arrives, when the stage is as tall as everything in it: measure again
    // whenever the stage changes size, or the cover stays broken and scrolling snaps back to it
    new ResizeObserver(() => requestAnimationFrame(() => { if (stage.clientHeight !== H || stage.clientWidth !== stageW) measure(); })).observe(stage);
  }
  $$('[data-desk]').forEach(setupDesk);

  syncTheme();
  onScroll();
})();

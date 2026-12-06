/* Portfolio interactions (GSAP + Lenis). Read CLAUDE.md before changing this file.
   Animations attach by class / data-attribute, so new content from content/site.json animates automatically:
     [data-split]   heading: letters rise in         [data-reveal]  fades up on enter
     [data-portal]  section opens through a growing circle
     [data-count]   number counts up                 .band__row[data-dir]  marquee
   Rules: every tween animates transform/opacity only; triggers are sorted at the end; nothing is hidden by CSS
   that JavaScript is needed to reveal (the page must read fine with JS off or reduced motion on). */
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const loader = $('.loader');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  $('.year').textContent = new Date().getFullYear();

  /* ---------- Email: "Email me" opens the mail app; the "copy" button next to the address copies it (for laptops with no
     mail app set up). Only the button copies. Runs before the reduced-motion exit below: it is not an animation ---------- */
  const copyBtn = $('.contact__copy'), addrEl = $('.contact__addr');
  if (copyBtn && addrEl) {
    const done = () => { copyBtn.classList.add('is-copied'); clearTimeout(copyBtn.copiedT); copyBtn.copiedT = setTimeout(() => copyBtn.classList.toggle('is-copied', false), 2600); };
    const pick = () => { const r = document.createRange(); r.selectNodeContents(addrEl); const sel = getSelection(); sel.empty(); sel.addRange(r); }; // no clipboard access: select it instead
    copyBtn.addEventListener('click', () => { try { navigator.clipboard.writeText(addrEl.textContent.trim()).then(done, pick); } catch (err) { pick(); } });
  }

  /* ---------- A tap on plain text does nothing. Chrome on Android otherwise treats an unhandled tap on a word as
     "Touch to Search": it selects the word and offers a Google search. Marking the tap as handled stops that; links,
     buttons and form controls are left alone, and long-press selection still works for copying text ---------- */
  document.addEventListener('click', (e) => {
    if (e.target instanceof Element && !e.target.closest('a,button,input,textarea,select,label,summary,[role="button"],[tabindex],[contenteditable]')) e.preventDefault();
  });
  const city = window.createCity ? window.createCity($('.city'), { reduce }) : null;

  if (!window.gsap || !window.ScrollTrigger || reduce) {
    loader && loader.remove();
    buildRoute(true);
    return;
  }
  root.classList.add('anim');
  gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin);
  ScrollTrigger.config({ ignoreMobileResize: true });

  /* ---------- Sound (off until the visitor turns it on; synthesised, no audio files) ---------- */
  let ac = null, sndOn = false;
  const sndBtn = $('.snd');
  const blip = (f = 660, d = 0.08, type = 'sine', vol = 0.05) => {
    if (!sndOn || !ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.5, t + d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
  };
  sndBtn.addEventListener('click', () => {
    sndOn = !sndOn;
    if (sndOn && !ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (sndOn) ac.resume();
    sndBtn.setAttribute('aria-pressed', sndOn); $('b', sndBtn).textContent = sndOn ? 'ON' : 'OFF';
    blip(880, 0.14);
  });
  let diveA = 0, rise = 0, fin = 0; // hero dive progress, the climb back up at Contact, and the finale (the name in rooftops)

  /* ---------- Smooth scroll + anchors ---------- */
  let lenis = null;
  if (window.Lenis) {
    lenis = new Lenis({ lerp: 0.1 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  // #top goes to the very top. A pinned section is measured by its pin spacer: once it has been scrolled past,
  // the section itself sits at the end of its pin, so aiming at it would land at the end of its animation
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href'), t = $(id);
    if (!t) return;
    e.preventDefault();
    const p = t.parentElement, dest = id === '#top' ? 0 : p && p.classList.contains('pin-spacer') ? p : t;
    lenis ? lenis.scrollTo(dest, { duration: id === '#top' ? 1.8 : 1.4 }) : dest === 0 ? scrollTo(0, 0) : dest.scrollIntoView();
  }));

  /* ---------- City: render loop, pause when covered, tap pings ---------- */
  let vel = 0; // smoothed scroll velocity, shared by several effects
  if (city) {
    gsap.ticker.add((t, dt) => { city.vel = vel; city.dive = diveA * (1 - rise); city.fin = fin; city.render(t, dt / 1000); });
    const seen = new Set();
    const io = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target))); city.active = seen.size > 0; });
    $$('.see-through').forEach((el) => io.observe(el));
    let downX = 0, downY = 0, downT = 0; // a ring on a real tap only (not when a finger lands to scroll), and silent
    addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; downT = e.timeStamp; }, { passive: true });
    addEventListener('pointerup', (e) => { if (e.timeStamp - downT < 350 && Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) < 12) city.ping(e.clientX, e.clientY); }, { passive: true });
  }

  /* ---------- Cursor, magnetic buttons, tilt (mouse only) ---------- */
  if (fine) {
    const cur = $('.cursor'), lab = $('span', cur);
    const qx = gsap.quickTo(cur, 'x', { duration: 0.25, ease: 'power3' }), qy = gsap.quickTo(cur, 'y', { duration: 0.25, ease: 'power3' });
    const pad = (n) => String(Math.round(n)).padStart(4, '0');
    addEventListener('pointermove', (e) => { cur.style.opacity = 1; qx(e.clientX); qy(e.clientY); lab.textContent = `X${pad(e.clientX)} Y${pad(e.clientY)}`; }, { passive: true });
    $$('a,button,summary,.card').forEach((el) => {
      el.addEventListener('pointerenter', () => cur.classList.add('is-hover'));
      el.addEventListener('pointerleave', () => cur.classList.remove('is-hover'));
    });
    $$('.magnetic').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * 0.35, y: (e.clientY - r.top - r.height / 2) * 0.45, duration: 0.4, ease: 'power3' });
      });
      el.addEventListener('pointerleave', () => gsap.to(el, { x: 0, y: 0, duration: 0.9, ease: 'elastic.out(1,.35)' }));
    });
    $$('.card').forEach((card) => {
      const a = $('article', card);
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        gsap.to(a, { rotateX: -y * 8, duration: 0.4, ease: 'power3' });
      });
      card.addEventListener('pointerleave', () => gsap.to(a, { rotateX: 0, duration: 0.9, ease: 'elastic.out(1,.5)' }));
    });
  }

  /* ---------- Loader: tiles shatter outward from the centre ---------- */
  const tiles = $('.loader__tiles');
  const cols = innerWidth < 700 ? 5 : 10, rows = innerWidth < 700 ? 9 : 6;
  tiles.style.gridTemplateColumns = `repeat(${cols},1fr)`;
  for (let i = 0; i < cols * rows; i++) tiles.appendChild(document.createElement('i'));
  loader.classList.add('is-tiled');

  /* ---------- Hero intro ---------- */
  const title = new SplitText('.hero__title .line', { type: 'chars' });
  const query = $('.hero__query'), qText = query.textContent;
  query.textContent = '';
  const typed = { n: 0 }, count = { n: 0 }, ln = $('.loader__n');
  gsap.set('.hero__rank', { scale: 0 });
  gsap.timeline({ defaults: { ease: 'power4.out' } })
    .to(count, { n: 100, duration: 0.9, ease: 'power2.inOut', onUpdate: () => { ln.textContent = String(Math.round(count.n)).padStart(3, '0'); } })
    .to('.loader__core', { scale: 0, autoAlpha: 0, duration: 0.3, ease: 'back.in(2)' })
    .to(tiles.children, { scale: 0, rotate: 30, duration: 0.55, ease: 'power3.in', stagger: { grid: [rows, cols], from: 'center', amount: 0.5 },
      onStart: () => { if (city && scrollY < innerHeight * 0.3) city.intro(); }, onComplete: () => loader.remove() }, '<0.05')
    .from('.nav', { y: -80, autoAlpha: 0, duration: 0.8 }, '-=0.35')
    .from('.hero__search', { y: 30, autoAlpha: 0, duration: 0.6 }, '<')
    .to(typed, { n: qText.length, duration: 0.8, ease: `steps(${qText.length})`, onUpdate: () => { query.textContent = qText.slice(0, Math.round(typed.n)); } }, '<0.2')
    .to('.hero__rank', { scale: 1, duration: 0.6, ease: 'back.out(3)' })
    .from(title.chars, { yPercent: -130, rotationX: 95, opacity: 0, transformOrigin: '50% 100%', duration: 1.1, ease: 'back.out(1.5)', stagger: { each: 0.04, from: 'random' } }, '-=0.9')
    .from('.hero__sub,.hero__cta,.hero__meta,.hud', { y: 30, autoAlpha: 0, duration: 0.8, stagger: 0.1 }, '-=0.7');

  /* ---------- Hero dive: pinned. Letters blow apart while the map tilts into a 3D city ---------- */
  const rand = gsap.utils.random;
  const dive = gsap.timeline({ scrollTrigger: { trigger: '.hero', start: 'top top', end: '+=140%', pin: true, scrub: 0.5,
    onUpdate: (s) => { diveA = s.progress; }, onRefresh: (s) => { diveA = s.progress; } } });
  dive
    .to(title.chars, { x: () => rand(-0.7, 0.7) * innerWidth, y: () => rand(-0.9, 0.5) * innerHeight, rotation: () => rand(-220, 220),
      scale: () => rand(0.4, 1.7), ease: 'power2.in', duration: 0.5, stagger: { each: 0.004, from: 'random' } }, 0)
    .to('.hero__title', { opacity: 0, duration: 0.15, ease: 'none' }, 0.4)
    .to('.hero__body', { y: -90, autoAlpha: 0, duration: 0.25, ease: 'power1.in' }, 0) // autoAlpha: once invisible, its buttons stop catching taps
    .fromTo('.hero__dive', { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.22, ease: 'back.out(1.6)' }, 0.5)
    .to('.hero__dive', { autoAlpha: 0, scale: 1.6, duration: 0.18, ease: 'power2.in' }, 0.84);
  if (city) {
    const alt = $('[data-hud="alt"]'), tilt = $('[data-hud="tilt"]');
    let last = '';
    gsap.ticker.add(() => { const k = city.alt + '|' + city.tilt; if (k === last) return; last = k; alt.textContent = city.alt + ' M'; tilt.textContent = city.tilt + '°'; });
  }

  /* ---------- Marquees ---------- */
  const marquees = $$('.band__row').map((row) => {
    const span = $('span', row); row.appendChild(span.cloneNode(true));
    const dir = +row.dataset.dir;
    return gsap.fromTo($$('span', row), { xPercent: dir < 0 ? 0 : -100 }, { xPercent: dir < 0 ? -100 : 0, duration: 28, ease: 'none', repeat: -1 });
  });

  /* ---------- [data-portal]: section opens through a circle that grows from the bottom of the screen ---------- */
  $$('[data-portal]').forEach((sec) => {
    const draw = (p) => {
      const H = innerHeight, R = Math.hypot(innerWidth / 2, H) * 1.06;
      const v = p >= 1 ? 'none' : `circle(${(R * p * p).toFixed(1)}px at 50% ${(p * H).toFixed(1)}px)`;
      sec.style.clipPath = v; sec.style.webkitClipPath = v;
    };
    ScrollTrigger.create({ trigger: sec, start: 'top bottom', end: 'top top', scrub: true, onUpdate: (s) => draw(s.progress), onRefresh: (s) => draw(s.progress) });
  });

  /* ---------- About: portrait swings in, image settles ---------- */
  // The portrait assembles from particles sampled from the photo, then cross-fades into the real image. Tap to shatter it.
  (() => {
    const fig = $('.shot'), frame = $('.shot__frame'), fx = $('.shot__fx'), g = fx.getContext('2d');
    const COLS = 58, ROWS = 70, SHADES = ['#2a2d3a', '#6f7482', '#c4c1b8', '#f3efe6'];
    const state = { p: 0, b: 0 };
    let parts = null, geo = null;
    const measure = () => {
      const d = Math.min(devicePixelRatio || 1, 1.5), c = fx.getBoundingClientRect(), f = frame.getBoundingClientRect();
      fx.width = Math.round(c.width * d); fx.height = Math.round(c.height * d);
      geo = { d, w: c.width, h: c.height, ox: f.left - c.left, oy: f.top - c.top, fw: f.width, fh: f.height };
    };
    const draw = () => {
      if (!parts || !geo) return;
      const { d, w, h, ox, oy, fw, fh } = geo, p = state.p, b = state.b;
      const solid = clamp((p - 0.86) / 0.14, 0, 1) * (1 - clamp(b * 5, 0, 1));
      frame.style.opacity = solid;
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
      if (solid >= 1) return;
      const cell = fw / COLS;
      g.globalAlpha = 1 - solid;
      for (let k = 0; k < 4; k++) {
        g.fillStyle = SHADES[k];
        const list = parts[k];
        for (let n = 0; n < list.length; n++) {
          const q = list[n], t = clamp((p - q.dl) / 0.55, 0, 1), e = 1 - (1 - t) * (1 - t) * (1 - t), r = 1 - e;
          const hx = ox + q.x * fw, hy = oy + q.y * fh;
          const x = hx + (q.sx * w - hx) * r + Math.sin(q.ph + p * 7) * r * 16 + q.vx * b * w * 0.45;
          const y = hy + (q.sy * h - hy) * r + Math.cos(q.ph + p * 7) * r * 16 + q.vy * b * w * 0.45;
          const sz = cell * q.s;
          g.fillRect(x, y, sz, sz);
        }
      }
    };
    const src = new Image();
    src.onload = () => {
      const t = document.createElement('canvas'); t.width = COLS; t.height = ROWS;
      const tc = t.getContext('2d'); tc.drawImage(src, 0, 0, COLS, ROWS);
      const px = tc.getImageData(0, 0, COLS, ROWS).data;
      parts = [[], [], [], []];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const br = px[(y * COLS + x) * 4] / 255, a = Math.random() * 6.283, m = 0.3 + Math.random() * 0.9;
        parts[Math.min(3, Math.floor(br * 4.6))].push({ x: x / COLS, y: y / ROWS, s: 0.45 + br * 0.6, sx: Math.random(), sy: Math.random(), dl: Math.random() * 0.3, ph: a, vx: Math.cos(a) * m, vy: Math.sin(a) * m });
      }
      measure(); draw();
    };
    src.src = $('img', frame).currentSrc && /-400\./.test($('img', frame).currentSrc) ? $('img', frame).currentSrc : $('img', frame).getAttribute('src').replace('.webp', '-400.webp');
    gsap.to(state, { p: 1, ease: 'none', onUpdate: draw, scrollTrigger: { trigger: fig, start: 'top 95%', end: 'top 28%', scrub: 0.6, onRefresh: () => { measure(); draw(); } } });
    frame.addEventListener('click', () => {
      if (state.p < 1 || state.b > 0) return;
      blip(220, 0.25, 'sawtooth', 0.03);
      gsap.to(state, { b: 1, duration: 0.5, ease: 'power3.out', yoyo: true, repeat: 1, repeatDelay: 0.15, onUpdate: draw, onComplete: () => { state.b = 0; draw(); } });
    });
  })();
  gsap.fromTo('.shot__frame img', { scale: 1.3 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.shot', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.from('.stats li', { y: 60, autoAlpha: 0, rotate: () => rand(-8, 8), stagger: 0.1, duration: 0.7, ease: 'back.out(1.6)', scrollTrigger: { trigger: '.stats', start: 'top 92%' } });

  /* ---------- Story: pinned. The sticker slaps on, the lines light up word by word, then it gets stamped ---------- */
  const storyWords = $$('.story__line').map((l) => new SplitText(l, { type: 'words', wordsClass: 'w' }).words);
  const storyFits = $('.story').scrollHeight <= innerHeight + 2;
  const storyTl = gsap.timeline({ scrollTrigger: storyFits
    ? { trigger: '.story', start: 'top top', end: '+=170%', pin: true, scrub: 0.5 }
    : { trigger: '.story', start: 'top 70%', end: 'bottom 70%', scrub: 0.5 } });
  storyTl.from('.sticker', { scale: 0, rotate: -50, duration: 0.3, ease: 'back.out(2.2)' }, 0);
  storyWords.forEach((w, i) => {
    storyTl.to(w, { opacity: 1, stagger: 0.06, duration: 0.12, ease: 'none' }, i ? '>0.25' : 0.25);
    if (i === 1) storyTl.fromTo('.sticker i', { scale: 4, autoAlpha: 0, rotate: 40 }, { scale: 1, autoAlpha: 1, rotate: 14, duration: 0.25, ease: 'power4.in' }, '>');
  });
  storyTl.to({}, { duration: 0.4 });

  /* ---------- Strips that slide sideways (Work, Track record): each item turns to face the centre of the screen as it passes.
     Positions are measured once per refresh, never per frame. update() returns the index of the item nearest the centre ---------- */
  const coverflow = (items) => {
    const last = items.map(() => '');
    const f = {
      mids: [],
      measure(origin) { f.mids = items.map((el) => { let x = el.offsetWidth / 2; for (let e = el; e && e !== origin; e = e.offsetParent) x += e.offsetLeft; return x; }); },
      update(shift, swing = 0) { // swing: degrees every item leans, hanging from its pin
        const half = innerWidth / 2; let best = 0, bd = 1e9;
        for (let i = 0; i < items.length; i++) {
          const px = f.mids[i] + shift - half, d = clamp(px / (half * 1.7), -1, 1), a = Math.abs(d);
          if (Math.abs(px) < bd) { bd = Math.abs(px); best = i; }
          const sw = Math.abs(px) > half * 2.1 ? 0 : swing; // off screen: leave it alone
          const t = a < 0.004 && !sw ? 'none' : `perspective(1100px) rotateZ(${sw.toFixed(2)}deg) rotateY(${(d * -30).toFixed(2)}deg) scale(${(1 - a * 0.13).toFixed(3)})`;
          if (t !== last[i]) { items[i].style.transform = t; last[i] = t; }
        }
        return best;
      },
    };
    return f;
  };
  const light = (items, k) => items.forEach((el, i) => el.classList.toggle('is-on', i === k));
  // Dwell: a strip lingers a touch as each card reaches the centre. Between two centred positions the strip moves a
  // little slower near each one and a little faster between them (slope 0.7 at a card, 1.3 halfway). The curve is smooth
  // and always moving forward, so the strip never snaps, never moves once the visitor stops, and any position can still
  // be stopped at. A fast flick crosses a card in a few frames, so the dwell only shows at slow and medium speeds.
  // stops: strip offsets (px) where a card is centred, ascending
  const DWELL = 0.3;
  const dwell = (x, stops) => {
    if (stops.length < 2 || x <= stops[0] || x >= stops[stops.length - 1]) return x;
    let i = 1; while (x > stops[i]) i++;
    const a = stops[i - 1], b = stops[i], t = (x - a) / (b - a);
    return a + (b - a) * (t - (DWELL / (2 * Math.PI)) * Math.sin(2 * Math.PI * t));
  };
  const centres = (mids, lo, hi) => mids.map((m) => innerWidth / 2 - m).filter((x) => x >= lo - 0.5 && x <= hi + 0.5).sort((a, b) => a - b);

  /* ---------- Demo: pinned. Scrolling plays the real product in the phone, frame by frame (images drawn to a canvas, loaded just before they are needed) ---------- */
  const demoEl = $('.demo'), stageEl = $('.demo__stage'), device = $('.demo__device'), phone = $('.phone'), cv = $('.phone__canvas'), cvx = cv.getContext('2d');
  const steps = $$('.demo__step'), seq = phone.dataset.map.split(',').map(Number), nT = seq.length, nF = seq[nT - 1] + 1; // seq: which image to show at each moment of the recording
  const marks = steps.map((el) => Math.min(nT - 1, Math.round(+el.dataset.at * +phone.dataset.fps))).concat(nT - 1); // the moment each step starts
  const lens = steps.map((_, i) => Math.sqrt(Math.max(1, marks[i + 1] - marks[i]))), lenSum = lens.reduce((a, b) => a + b, 0);
  const cuts = [0]; lens.forEach((l) => cuts.push(cuts[cuts.length - 1] + l / lenSum)); // share of the scroll each step gets, so short steps are not rushed
  const frames = []; let want = 0, shown = -1, curStep = -1, framesAsked = false;
  const paint = () => { let k = want; while (k > 0 && !frames[k]) k--; if (!frames[k] || k === shown) return; cvx.drawImage(frames[k], 0, 0, cv.width, cv.height); shown = k; cv.classList.add('is-live'); };
  const loadFrames = () => {
    if (framesAsked) return; framesAsked = true; let i = 0;
    const next = () => { if (i >= nF) return; const k = i++, im = new Image(); im.onload = () => { frames[k] = im; paint(); next(); }; im.onerror = next; im.src = phone.dataset.src + String(k + 1).padStart(3, '0') + '.webp'; };
    for (let k = 0; k < 4; k++) next();
  };
  const demoBar = gsap.quickSetter('.demo__bar i', 'scaleX');
  const play = (p) => { // p: 0..1 through the pinned scroll. A short hold at both ends
    const q = clamp((p - 0.04) / 0.88, 0, 1); let k = 0; while (k < steps.length - 1 && q >= cuts[k + 1]) k++;
    want = seq[Math.round(marks[k] + ((q - cuts[k]) / (cuts[k + 1] - cuts[k])) * (marks[k + 1] - marks[k]))]; paint(); demoBar(q);
    if (k !== curStep) { light(steps, k); if (curStep >= 0) blip(600 + k * 80, 0.06); curStep = k; }
  };
  const wide = matchMedia('(min-width:861px)').matches;
  root.classList.add('demo-pin');
  const demoOver = () => demoEl.scrollHeight > innerHeight + 2;
  if (wide && demoOver()) root.classList.add('demo-tight'); // a very short laptop screen: drop the intro paragraph so the rest fits
  const demoFits = wide ? !demoOver() : innerHeight >= 440;
  if (!demoFits) root.classList.remove('demo-pin', 'demo-tight');
  const dp = { p: 0 }, side = $('.demo__side');
  const sizePhone = () => demoEl.style.setProperty('--side-h', side.offsetHeight + 'px'); // phone layout: the phone gets the height the step card leaves
  const demoTl = gsap.timeline({ scrollTrigger: demoFits
    ? { trigger: wide ? demoEl : stageEl, start: 'top top', end: wide ? '+=240%' : '+=300%', pin: true, anticipatePin: 1, scrub: 0.4, onRefreshInit: sizePhone }
    : { trigger: stageEl, start: 'top 55%', end: 'bottom 75%', scrub: 0.4 } });
  demoTl.to(dp, { p: 1, ease: 'none', duration: 1, onUpdate: () => play(dp.p) }, 0); // the phone itself stays still and untransformed so the screen is sharp
  play(0);
  ScrollTrigger.create({ trigger: demoEl, start: 'top 350%', once: true, onEnter: loadFrames });
  steps.forEach((el, i) => el.addEventListener('click', () => {
    const st = demoTl.scrollTrigger, y = st.start + (st.end - st.start) * (0.05 + cuts[i] * 0.88);
    lenis ? lenis.scrollTo(y, { duration: 0.8 }) : scrollTo(0, y);
  }));
  gsap.from(device, { y: 120, autoAlpha: 0, duration: 1, ease: 'power3.out', clearProps: 'transform', scrollTrigger: { trigger: device, start: 'top 95%' } });

  /* ---------- Work: pinned. Scrolling down drives the strip sideways; the card nearest the centre lights up ---------- */
  const cards = $$('.deck .card'), n = cards.length, countEl = $('.work__count b'), track = $('.deck');
  root.classList.add('deck-h');
  if (innerHeight < 440) { // too short to pin (a phone on its side): keep the native swipe row
    root.classList.remove('deck-h');
    gsap.from(cards, { x: 120, autoAlpha: 0, duration: 0.8, ease: 'power4.out', stagger: 0.1, scrollTrigger: { trigger: '.work__viewport', start: 'top 85%' } });
  } else {
    if (cards.some((c) => { const a = $('article', c); return a.scrollHeight > a.clientHeight + 1; })) root.classList.add('deck-tight'); // short screen: drop the artwork so the text fits
    cards.forEach((c) => { const art = $('.card__art', c); if (art && art.clientHeight < 70) art.style.display = 'none'; }); // artwork squeezed to a sliver: hide it on that card
    const cf = coverflow(cards), workBar = gsap.quickSetter('.work__bar i', 'scaleX'), wp = { p: 0 };
    let x0 = 0, x1 = 0, onCard = -1, curX = 0, prevX = 0, sway = 0, swayV = 0, workStops = [];
    const measureWork = () => { cf.measure(track); x0 = innerWidth * 0.86 - cf.mids[0]; x1 = innerWidth / 2 - cf.mids[n - 1]; workStops = centres(cf.mids, x1, x0); };
    const moveWork = () => { curX = dwell(x0 + (x1 - x0) * wp.p, workStops); track.style.transform = `translate3d(${curX.toFixed(1)}px,0,0)`; workBar(wp.p); };
    const placeCards = () => {
      const k = cf.update(curX, Math.abs(sway) < 0.02 ? 0 : sway); if (k === onCard) return;
      light(cards, k); countEl.textContent = String(k + 1).padStart(2, '0'); if (onCard >= 0) blip(300, 0.06, 'square', 0.03); onCard = k;
    };
    gsap.to(wp, { p: 1, ease: 'none', onUpdate: moveWork,
      scrollTrigger: { trigger: '.work', start: 'top top', end: () => { measureWork(); return '+=' + Math.round((x0 - x1) * 0.9); }, pin: true, anticipatePin: 1, scrub: 0.5, invalidateOnRefresh: true,
        onRefresh: () => { moveWork(); prevX = curX; placeCards(); } } });
    // the cards hang from the rail: they swing back when the strip moves and settle like pendulums when it stops
    gsap.ticker.add(() => {
      const dx = curX - prevX; prevX = curX;
      if (!dx && Math.abs(sway) < 0.02 && Math.abs(swayV) < 0.02) return; // at rest: nothing to do
      swayV = (swayV + (clamp(dx * 0.32, -7, 7) - sway) * 0.13) * 0.82; sway += swayV;
      placeCards();
    });
  }

  /* ---------- Shout: two giant lines slide in opposite directions with the scroll ---------- */
  $$('.shout p').forEach((p) => {
    const dir = +p.dataset.dir, span = () => -(p.scrollWidth - innerWidth) * 0.6;
    gsap.fromTo(p, { x: () => (dir < 0 ? 0 : span()) }, { x: () => (dir < 0 ? span() : 0), ease: 'none',
      scrollTrigger: { trigger: '.shout', start: 'top bottom', end: 'bottom top', scrub: 0.4, invalidateOnRefresh: true } });
  });

  /* ---------- Journey ---------- */
  buildRoute(false);

  /* ---------- Track record: pinned. One road: the camera travels east along Experience, drops round the bend, then comes back west along Education ---------- */
  const recStage = $('.record__stage'), world = $('.record__world'), lanes = $$('.lane'), laneRows = lanes.map((l) => $$('.row', l));
  root.classList.add('rec-h');
  if (innerHeight < 440 || laneRows.flat().some((el) => el.offsetTop + el.offsetHeight > recStage.offsetHeight - 6)) { // a card is taller than the screen: plain grids
    root.classList.remove('rec-h');
    $$('.rows').forEach((list) => gsap.from($$('.row', list), { y: 50, autoAlpha: 0, duration: 0.7, ease: 'power3.out', stagger: 0.08, scrollTrigger: { trigger: list, start: 'top 88%' } }));
  } else {
    const flows = laneRows.map(coverflow), onRow = [-1, -1], rp = { p: 0 };
    let east = 0, drop = 0, west = 0, vh = 0, eastStops = [], westStops = []; // the three legs of the trip, in pixels
    const measureRec = () => {
      vh = recStage.offsetHeight; east = Math.max(0, world.offsetWidth - innerWidth); drop = vh * 0.7;
      flows.forEach((f) => f.measure(world));
      west = east - clamp(flows[1].mids[laneRows[1].length - 1] - innerWidth / 2, 0, east); // stop with the last education card in the centre
      eastStops = centres(flows[0].mids, -east, 0); westStops = centres(flows[1].mids, -east, -east + west);
    };
    const moveRec = () => {
      const d = rp.p * (east + drop + west); let x = -Math.min(d, east), y = 0;
      if (d > east) { const t = Math.min(1, (d - east) / drop); y = -vh * t * t * (3 - 2 * t); }
      if (d > east + drop) x = dwell(-east + (d - east - drop), westStops); else if (d <= east) x = dwell(x, eastStops);
      world.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      flows.forEach((f, i) => {
        if (i ? y === 0 : y === -vh) return; // that lane is off screen
        const k = f.update(x); if (k === onRow[i]) return;
        light(laneRows[i], k); if (onRow[i] >= 0) blip(i ? 520 : 400, 0.05, 'triangle', 0.03); onRow[i] = k;
      });
    };
    gsap.to(rp, { p: 1, ease: 'none', onUpdate: moveRec,
      scrollTrigger: { trigger: recStage, start: 'top top', end: () => { measureRec(); return '+=' + Math.round((east + drop + west) * 0.85); }, pin: true, anticipatePin: 1, scrub: 0.5, invalidateOnRefresh: true, onRefresh: moveRec } });
  }

  /* ---------- Services: lime wipe + scrambled heading (hover on desktop, scroll position on touch) ---------- */
  $$('.svc__item').forEach((it) => {
    gsap.from(it, { xPercent: -8, autoAlpha: 0, duration: 0.8, ease: 'power4.out', scrollTrigger: { trigger: it, start: 'top 92%' } });
    const h = $('h3', it), txt = h.textContent;
    const scr = () => gsap.to(h, { duration: 0.7, scrambleText: { text: txt, chars: '▲●■◆/\\_#', speed: 0.6 } });
    if (fine) it.addEventListener('pointerenter', scr);
    else ScrollTrigger.create({ trigger: it, start: 'top 50%', end: 'bottom 50%', toggleClass: { targets: it, className: 'is-on' }, onEnter: scr, onEnterBack: scr });
  });

  /* ---------- FAQ ---------- */
  gsap.from('.faq__item', { y: 60, rotationX: -35, autoAlpha: 0, transformOrigin: '50% 0%', duration: 0.8, stagger: 0.1, ease: 'power3.out', scrollTrigger: { trigger: '.faq__list', start: 'top 85%' } });

  /* ---------- Contact: the camera climbs back up to the top-down map, ending where the page began ---------- */
  ScrollTrigger.create({ trigger: '.contact', start: 'top 85%', end: 'top 5%', scrub: true, onUpdate: (s) => { rise = s.progress; }, onRefresh: (s) => { rise = s.progress; } });
  // the finale: from here to the end of the page the camera keeps climbing until lit rooftops spell the name. The city
  // fits the word into the part of the screen the contact text leaves free at the end of the page, measured here
  // (on refresh, never per frame): the right-hand column on a laptop, the band above the footer on a phone
  const nameArea = () => {
    if (!city) return;
    const end = document.documentElement.scrollHeight - innerHeight;
    const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top + scrollY - end, b: r.bottom + scrollY - end }; };
    const text = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); const r = rg.getBoundingClientRect(); return { r: r.right, b: r.bottom + scrollY - end }; };
    const title = box($('.contact__title')), sub = text($('.contact__sub')), mail = text($('.contact__mail')), foot = box($('.foot'));
    const right = Math.max(sub.r, mail.r, ...$$('.contact__links > *').map((el) => el.getBoundingClientRect().right));
    const pad = Math.max(16, innerWidth * 0.04), bottom = foot.t - 28; // clear of the footer band
    city.nameRect = innerWidth > 860
      ? { x: right + pad * 1.5, y: title.b + 24, w: innerWidth - pad - (right + pad * 1.5), h: bottom - title.b - 24 }
      : { x: pad, y: mail.b + 14, w: innerWidth - pad * 2, h: Math.max(110, bottom - mail.b - 14) };
    city.nameRect.end = end; city.nameRect.H0 = innerHeight; // the scroll position and screen height it was measured at
  };
  ScrollTrigger.create({ trigger: '.contact', start: 'top 60%', end: 'max', onUpdate: (s) => { fin = s.progress; }, onRefresh: (s) => { fin = s.progress; nameArea(); } });
  const ctChars = new SplitText('.contact__title span', { type: 'chars' });
  gsap.from(ctChars.chars, { yPercent: 120, rotationX: -90, opacity: 0, transformOrigin: '50% 0%', duration: 0.9, ease: 'back.out(1.7)', stagger: 0.04,
    scrollTrigger: { trigger: '.contact', start: 'top 45%' } });
  gsap.from('.contact__sub,.contact__links,.contact__mail', { y: 40, autoAlpha: 0, stagger: 0.12, duration: 0.7, ease: 'power3.out', scrollTrigger: { trigger: '.contact', start: 'top 35%' } });
  gsap.from('.badge', { y: -520, rotate: -120, duration: 1.5, ease: 'bounce.out', scrollTrigger: { trigger: '.contact', start: 'top 40%' } });
  const spin = gsap.to('.badge__spin', { rotate: 360, duration: 14, ease: 'none', repeat: -1 });

  /* ---------- Footer: name drops in, then keeps rippling ---------- */
  const fn = new SplitText('.foot__name', { type: 'chars' });
  if (!root.classList.contains('name-sky')) gsap.from(fn.chars, { yPercent: 110, stagger: { each: 0.03, from: 'center' }, ease: 'power4.out', duration: 0.9, scrollTrigger: { trigger: '.foot', start: 'top 90%' },
    onComplete: () => gsap.to(fn.chars, { y: -14, duration: 0.9, ease: 'sine.inOut', repeat: -1, yoyo: true, stagger: { each: 0.07, from: 'start' } }) });

  /* ---------- Generic: [data-split], [data-reveal], [data-count] ---------- */
  const heads = $$('[data-split]');
  heads.forEach((h) => {
    const s = new SplitText(h, { type: 'words,chars', mask: 'words' });
    gsap.from(s.chars, { yPercent: 115, rotate: 12, duration: 0.9, ease: 'power4.out', stagger: 0.03, scrollTrigger: { trigger: h, start: 'top 90%' } });
  });
  $$('[data-reveal]').forEach((e) => gsap.from(e, { x: -30, autoAlpha: 0, duration: 0.6, scrollTrigger: { trigger: e, start: 'top 94%' } }));
  $$('[data-count]').forEach((el) => {
    const o = { v: 0 }, end = +el.dataset.count, pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
    gsap.fromTo(o, { v: 0 }, { v: end, duration: 1.4, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 95%' }, onUpdate: () => { el.textContent = pre + Math.round(o.v) + suf; } });
  });

  /* ---------- Progress bar + nav state ---------- */
  gsap.to('.progress i', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });
  $$('.nav__links a').forEach((a) => {
    ScrollTrigger.create({ trigger: a.getAttribute('href'), start: 'top 55%', end: 'bottom 55%', onToggle: (s) => a.classList.toggle('is-active', s.isActive) });
  });

  /* ---------- Scroll velocity drives: heading skew, marquee speed, badge spin, camera roll ---------- */
  let raw = 0;
  /* ---------- Scroll hint: inside a pinned section, tell a visitor who has stopped (or is swiping sideways) to scroll down ---------- */
  const hint = $('.hint'), hintText = $('span', hint), hintSeen = new Map();
  let hintPins = [], hintTimer = 0;
  const hintPin = () => hintPins.find((st) => st.isActive && st.progress < 0.95); // the pinned section on screen that still has more to show
  const hintShow = (st) => { hintText.textContent = st.trigger.dataset.hint; hint.classList.add('is-on'); };
  let hintWaited = false;
  const hintDue = () => { // the visitor has been still: show it, at most twice per section so it never nags
    const st = hintPin(), n = st ? hintSeen.get(st) || 0 : 0;
    if (!st || n >= 2) return;
    if (n && !hintWaited) { hintWaited = true; hintTimer = setTimeout(hintDue, 5200); return; } // the second time needs 8s of stillness, not 2.8s
    hintShow(st); hintSeen.set(st, n + 1);
  };
  const hintIdle = () => { hint.classList.remove('is-on'); clearTimeout(hintTimer); hintWaited = false; hintTimer = setTimeout(hintDue, 2800); }; // called on every scroll
  // a sideways swipe or sideways trackpad scroll in a pinned section: show the hint at once
  let swipeX = 0, swipeY = 0;
  addEventListener('touchstart', (e) => { swipeX = e.touches[0].clientX; swipeY = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchmove', (e) => { const dx = Math.abs(e.touches[0].clientX - swipeX), dy = Math.abs(e.touches[0].clientY - swipeY); if (dx > 28 && dx > dy * 1.6) { const st = hintPin(); if (st) hintShow(st); } }, { passive: true });
  addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > 12 && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.6) { const st = hintPin(); if (st) hintShow(st); } }, { passive: true });

  // the nav slides away while scrolling down and comes back as soon as the visitor scrolls up (or tabs into it)
  let lastY = 0, dirY = 0, turnY = 0, navOff = false;
  const navSet = (off) => { if (off === navOff) return; navOff = off; gsap.to('.nav', { y: off ? -110 : 0, duration: 0.45, ease: 'power3.out', overwrite: 'auto' }); };
  $('.nav').addEventListener('focusin', () => navSet(false));
  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: (s) => {
    raw = s.getVelocity();
    const y = s.scroll(), d = Math.sign(y - lastY);
    if (d && d !== dirY) { dirY = d; turnY = lastY; }
    lastY = y;
    if (y < 140 || (dirY < 0 && turnY - y > 8)) navSet(false); else if (dirY > 0 && y - turnY > 40) navSet(true);
    hintIdle();
  } });
  const skew = gsap.quickSetter(heads, 'skewX', 'deg');
  let lastSkew = 0;
  gsap.ticker.add(() => {
    vel += (raw - vel) * 0.12; raw *= 0.85;
    const boost = 1 + Math.min(9, Math.abs(vel) / 220);
    marquees.forEach((m) => m.timeScale(boost));
    spin.timeScale(boost * (vel < 0 ? -1 : 1));
    const sk = clamp(vel / -260, -9, 9);
    if (Math.abs(sk - lastSkew) > 0.02) { skew(sk); lastSkew = sk; }
  });

  // triggers were created out of page order (some sit below pinned sections), so sort before measuring
  ScrollTrigger.sort(); ScrollTrigger.refresh();
  hintPins = ScrollTrigger.getAll().filter((st) => st.pin && st.trigger && st.trigger.dataset.hint);
  document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
  addEventListener('load', () => ScrollTrigger.refresh());

  /* ---------- Journey route. Shared by the animated and the static (reduced motion / no GSAP) paths ---------- */
  function buildRoute(isStatic) {
    const route = $('.route'), svg = $('.route__svg'), car = $('.route__car');
    const stops = $$('.stop'), NS = 'http://www.w3.org/2000/svg';
    const bg = $('.route__bg'), line = $('.route__line');
    const mask = document.createElementNS(NS, 'mask'), mp = document.createElementNS(NS, 'path'), g = document.createElementNS(NS, 'g');
    mask.id = 'route-mask'; mask.setAttribute('maskUnits', 'userSpaceOnUse');
    mp.setAttribute('fill', 'none'); mp.setAttribute('stroke', '#fff'); mp.setAttribute('stroke-width', '40'); mp.setAttribute('stroke-linecap', 'round');
    mask.appendChild(mp); g.setAttribute('mask', 'url(#route-mask)'); g.append(bg, line); svg.append(mask, g);
    let L = 0, marks = [], prog = isStatic ? 1 : 0;

    function layout() {
      const rr = route.getBoundingClientRect(), w = rr.width, h = rr.height, narrow = innerWidth <= 760;
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      mask.setAttribute('x', -50); mask.setAttribute('y', -50); mask.setAttribute('width', w + 100); mask.setAttribute('height', h + 100);
      const pts = stops.map((s, i) => {
        const el = $('.stop__card', s), sr = s.getBoundingClientRect();
        // offset* ignores transforms, so the layout is right even while cards are mid-animation
        const left = sr.left - rr.left + el.offsetLeft, top = sr.top - rr.top + el.offsetTop, y = top + el.offsetHeight / 2;
        let x;
        if (narrow) x = left - 30 + (i % 2 ? 8 : -8);
        else x = i % 2 ? left - Math.min(90, w * 0.08) : left + el.offsetWidth + Math.min(90, w * 0.08);
        const pin = $('.stop__pin', s);
        pin.style.left = x - (sr.left - rr.left) - 15 + 'px'; pin.style.right = 'auto'; pin.style.top = y - (sr.top - rr.top) - 36 + 'px';
        return { x, y };
      });
      const all = [{ x: pts[0].x, y: 0 }, ...pts, { x: pts[pts.length - 1].x, y: h + 60 }];
      let d = `M${all[0].x} ${all[0].y}`;
      for (let i = 1; i < all.length; i++) { const a = all[i - 1], b = all[i], m = (a.y + b.y) / 2; d += ` C${a.x} ${m} ${b.x} ${m} ${b.x} ${b.y}`; }
      [bg, line, mp].forEach((p) => p.setAttribute('d', d));
      L = mp.getTotalLength();
      mp.style.strokeDasharray = L;
      // path length at which each stop is reached (y is monotonic along the path)
      marks = pts.map((p) => { let lo = 0, hi = L; for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; mp.getPointAtLength(mid).y < p.y ? (lo = mid) : (hi = mid); } return lo / L; });
      render();
    }
    function render() {
      mp.style.strokeDashoffset = L * (1 - prog);
      if (isStatic) return;
      const p = mp.getPointAtLength(L * prog);
      car.style.transform = `translate(${p.x}px,${p.y}px)`;
      stops.forEach((s, i) => {
        const on = prog >= marks[i] - 0.004;
        if (on === !!s._on) return;
        s._on = on;
        const pin = $('.stop__pin', s);
        pin.classList.toggle('is-hit', on); if (on) blip(740, 0.09, 'triangle');
        gsap.to(pin, { scale: on ? 1 : 0, y: on ? 0 : -70, duration: on ? 0.7 : 0.25, ease: on ? 'bounce.out' : 'power2.in', overwrite: true });
        gsap.to($('.stop__card', s), { autoAlpha: on ? 1 : 0, rotationY: on ? 0 : (i % 2 ? -75 : 75), x: on ? 0 : (i % 2 ? 60 : -60), duration: on ? 0.9 : 0.3,
          ease: on ? 'back.out(1.4)' : 'power2.in', overwrite: true });
      });
    }
    if (isStatic) { car.style.display = 'none'; layout(); addEventListener('resize', layout); return; }
    gsap.set('.stop__pin', { scale: 0, y: -70 });
    gsap.set('.stop__card', { autoAlpha: 0, rotationY: (i) => (i % 2 ? -75 : 75), x: (i) => (i % 2 ? 60 : -60), transformPerspective: 1000 });
    layout();
    ScrollTrigger.create({ trigger: route, start: 'top 62%', end: 'bottom 62%', onUpdate: (s) => { prog = s.progress; render(); }, onRefresh: layout });
  }
})();

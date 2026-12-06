/* The background: a procedurally generated city drawn on a 2D canvas with hand-rolled perspective.
   dive = 0 is a top-down map; dive = 1 is a street-level fly-through. main.js drives `dive`, `vel` and `active`.
   No libraries. Everything is derived from a hash, so the city is infinite and costs no memory. */
window.createCity = function (cv, opts) {
  const ctx = cv.getContext('2d');
  const TAU = Math.PI * 2, NEAR = 0.28;
  const RX = 9, ZB = 6, ZF = 22;                 // visible window of cells around the camera
  const LIME = '200,255,61', BLUE = '77,124,255', CORAL = '255,90,60';
  const st = { dive: 0, vel: 0, active: true, alt: 900, tilt: 90 };
  let W = 0, H = 0, dpr = 1, F = 1, wide = true;
  let camX = 0, camY = 9, camZ = 0, zSmooth = 0, drift = 0, sn = 1, cs = 0, roll = 0;
  let px = 0, py = 0, tx = 0, ty = 0;
  const pings = [];
  const LABELS = ['CAFE', 'CLINIC', 'SALON', 'BAKERY', 'GYM', 'DENTIST', 'BOOKS', 'CHAI'];
  let curE = 0, lastFs = 0;
  let quality = 1, slow = 0.016, frames = 0; // adaptive resolution: drops when frames run long

  const frac = (n) => n - Math.floor(n);
  const hash = (i, j) => frac(Math.sin(i * 127.1 + j * 311.7) * 43758.5453);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => t * t * (3 - 2 * t);

  // painter's order: cells furthest from the camera first
  const order = [];
  for (let dx = -RX; dx < RX; dx++) for (let dz = -ZB; dz < ZF; dz++) order.push([dx, dz, Math.abs(dx + 0.5) + Math.abs(dz + 0.5)]);
  order.sort((a, b) => b[2] - a[2]);

  const signals = Array.from({ length: 18 }, (_, k) => ({
    along: k % 3 ? 'z' : 'x', line: Math.round(hash(k, 3) * 12 - 6), pos: hash(k, 9) * 28,
    v: (1.2 + hash(k, 5) * 3) * (hash(k, 7) < 0.5 ? -1 : 1), c: k % 5 === 0 ? CORAL : k % 4 === 0 ? BLUE : LIME,
  }));
  const stars = Array.from({ length: 70 }, (_, k) => [hash(k, 1), hash(k, 2), 0.3 + hash(k, 3) * 0.7]);

  function resize() {
    W = innerWidth; H = innerHeight; wide = W > 860;
    // cap the pixel count (a background does not need retina sharpness), then apply the adaptive quality factor
    dpr = Math.min(devicePixelRatio || 1, wide ? 1.5 : 1.25, Math.sqrt(1.7e6 / (W * H))) * quality;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    F = 0.75 * Math.max(W, H);
  }

  // world -> screen. Returns null when the point is behind the camera.
  function P(x, y, z) {
    const dx = x - camX, dy = y - camY, dz = z - camZ;
    const d = -dy * sn + dz * cs;
    if (d < NEAR) return null;
    const k = F / d;
    return [W / 2 + dx * k + tx, H / 2 - (dy * cs + dz * sn) * k + ty, d];
  }
  function poly(a, b, c2, d) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); }
  function line(a, b) { if (!a || !b) return; ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }

  function building(i, j, far) {
    const h0 = hash(i, j);
    if (h0 < 0.16) return;                                   // empty lot
    const t = hash(i + 7.3, j - 3.1);
    const h = t > 0.9 ? 2.4 + t * 2.4 : 0.35 + t * 1.6;
    const cx = i + 0.5, cz = j + 0.5;
    const c0 = P(cx, 0, cz);
    if (c0) { const m = (F / c0[2]) * 1.2; if (c0[0] < -m || c0[0] > W + m || c0[1] > H + m * (1 + h)) return; }
    const x0 = i + 0.2, x1 = i + 0.8, z0 = j + 0.2, z1 = j + 0.8;
    const a = P(x0, h, z0), b = P(x1, h, z0), c2 = P(x1, h, z1), d = P(x0, h, z1);
    const e = P(x0, 0, z0), f = P(x1, 0, z0), g = P(x1, 0, z1), k = P(x0, 0, z1);
    if (!a || !b || !c2 || !d || !e || !f || !g || !k) return;
    const fog = clamp((far - (c0 ? c0[2] : far)) / (far * 0.55), 0, 1);
    if (fog <= 0.01) return;
    const accent = hash(i - 1.7, j + 9.2);
    const col = accent < 0.07 ? LIME : accent < 0.11 ? BLUE : accent < 0.14 ? CORAL : null;
    ctx.globalAlpha = fog;
    // faces that point at the camera
    if (camZ < z0) { ctx.fillStyle = '#0c0e15'; ctx.beginPath(); poly(a, b, f, e); ctx.fill(); }
    else if (camZ > z1) { ctx.fillStyle = '#0c0e15'; ctx.beginPath(); poly(d, c2, g, k); ctx.fill(); }
    if (camX < x0) { ctx.fillStyle = '#10121b'; ctx.beginPath(); poly(a, d, k, e); ctx.fill(); }
    else if (camX > x1) { ctx.fillStyle = '#10121b'; ctx.beginPath(); poly(b, c2, g, f); ctx.fill(); }
    if (camY > h) { ctx.fillStyle = col ? `rgba(${col},.16)` : '#151824'; ctx.beginPath(); poly(a, b, c2, d); ctx.fill(); }
    ctx.strokeStyle = col ? `rgba(${col},.9)` : '#2b3046';
    ctx.lineWidth = col ? 1.4 : 1;
    ctx.beginPath(); poly(a, b, c2, d);
    if (camZ < z0) { line(a, e); line(b, f); line(e, f); } else if (camZ > z1) { line(d, k); line(c2, g); line(k, g); }
    if (camX < x0) { line(d, k); line(e, k); line(a, e); } else if (camX > x1) { line(c2, g); line(f, g); line(b, f); }
    ctx.stroke();
    // local shops light up with a label once the camera is down among them
    if (col && curE > 0.3 && c0 && c0[2] < 12 && c0[2] > 1.2) {
      const top = P(cx, h + 0.22, cz);
      if (top) {
        const fs = top[2] < 4 ? 18 : top[2] < 8 ? 13 : 10;
        if (fs !== lastFs) { ctx.font = `500 ${fs}px "JetBrains Mono",monospace`; lastFs = fs; }
        ctx.textAlign = 'center'; ctx.fillStyle = `rgb(${col})`; ctx.globalAlpha = fog * clamp((curE - 0.3) * 3, 0, 1);
        ctx.fillText('\u25c9 ' + LABELS[Math.floor(hash(i + 3.3, j + 1.1) * LABELS.length)], top[0], top[1]);
      }
    }
  }

  function render(time, dt) {
    if (!st.active && !opts.reduce) return;
    // if the device cannot hold ~40fps, lower the canvas resolution a step (never below ~half)
    if (dt > 0 && time > 3) {
      slow += (Math.min(dt, 0.1) - slow) * 0.06;
      if (++frames > 50 && slow > 0.021 && quality > 0.5) { quality *= 0.8; frames = 0; slow = 0.016; resize(); }
    }
    dt = Math.min(dt || 0, 0.05);
    const e = ease(clamp(st.dive, 0, 1)); curE = e;
    const pitch = lerp(Math.PI / 2, 0.25, e);
    sn = Math.sin(pitch); cs = Math.cos(pitch);
    camY = lerp(9, 1.15, e);
    drift += dt * (0.12 + 0.55 * e);
    const target = scrollY * 0.0045 + drift;
    zSmooth += (target - zSmooth) * Math.min(1, dt * 6 || 1);
    camZ = zSmooth;
    tx += (px * 22 - tx) * 0.06; ty += (py * 22 - ty) * 0.06;
    camX = Math.sin(time * 0.35) * 0.05 * e;
    roll += (clamp(st.vel / 9000, -0.05, 0.05) * e - roll) * 0.08;
    st.alt = Math.round(camY * 100); st.tilt = Math.round((pitch * 180) / Math.PI);

    lastFs = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0a0b10'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.rotate(roll); ctx.scale(1 + Math.abs(roll) * 2, 1 + Math.abs(roll) * 2); ctx.translate(-W / 2, -H / 2);

    // sky: horizon haze + stars (only once the camera has tilted up enough to see it)
    const hz = H / 2 - F * Math.tan(pitch) + ty;
    if (cs > 0.2 && hz > -200) {
      const g = ctx.createLinearGradient(0, hz - 220, 0, hz + 90);
      g.addColorStop(0, 'rgba(77,124,255,0)'); g.addColorStop(0.72, 'rgba(77,124,255,.26)'); g.addColorStop(0.86, 'rgba(200,255,61,.16)'); g.addColorStop(1, 'rgba(200,255,61,0)');
      ctx.fillStyle = g; ctx.fillRect(0, hz - 220, W, 310);
      ctx.fillStyle = '#f3efe6';
      for (const s of stars) { const y = s[1] * (hz - 30); if (y < 0) continue; ctx.globalAlpha = s[2] * (0.5 + 0.5 * Math.sin(time * 2 + s[0] * 40)) * e; ctx.fillRect(s[0] * W, y, 1.6, 1.6); }
      ctx.globalAlpha = 1;
    }

    // street grid on the ground
    const far = lerp(14, 21, e);
    const dzMin = cs > 0.001 ? Math.max(-ZB, (NEAR - camY * sn) / cs + 0.02) : -ZB;
    const bi = Math.floor(camX), bj = Math.floor(camZ);
    ctx.strokeStyle = '#1b1f2e'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = bi - RX; x <= bi + RX; x++) line(P(x, 0, camZ + dzMin), P(x, 0, camZ + ZF));
    for (let z = bj - ZB; z <= bj + ZF; z++) { if (z - camZ < dzMin) continue; line(P(bi - RX, 0, z), P(bi + RX, 0, z)); }
    ctx.stroke();

    // traffic: light trails running along the streets
    ctx.lineCap = 'round';
    for (const s of signals) {
      s.pos += s.v * dt;
      let a, b;
      if (s.along === 'z') {
        const rel = ((((s.pos - camZ + ZB) % 28) + 28) % 28) - ZB, z = camZ + rel;
        if (rel < dzMin + 1 || rel > ZF - 1) continue;
        a = P(bi + s.line, 0.02, z); b = P(bi + s.line, 0.02, z - Math.sign(s.v) * 0.9);
      } else {
        const zl = bj + ((((s.line * 3 - bj + ZB) % 26) + 26) % 26) - ZB;
        if (zl - camZ < dzMin + 0.5) continue;
        const x = bi + ((((s.pos % 16) + 16) % 16) - 8);
        a = P(x, 0.02, zl); b = P(x - Math.sign(s.v) * 0.9, 0.02, zl);
      }
      if (!a || !b) continue;
      const g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
      g.addColorStop(0, `rgba(${s.c},1)`); g.addColorStop(1, `rgba(${s.c},0)`);
      ctx.strokeStyle = g; ctx.lineWidth = clamp((F / a[2]) * 0.035, 1.2, 7);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }

    // buildings, far to near
    ctx.lineJoin = 'round';
    for (let n = 0; n < order.length; n++) { const o = order[n]; if (o[1] + 1 < dzMin) continue; building(bi + o[0], bj + o[1], far); }
    ctx.globalAlpha = 1;

    // the beacon: "you are here". Sits on a street, always a little ahead of the camera.
    const bx = wide ? 3 : 2, bz = camZ + lerp(wide ? 1 : 4, 9, e);
    ctx.globalCompositeOperation = 'lighter';
    for (let r = 0; r < 3; r++) {
      const t = frac(time * 0.28 + r / 3), rad = t * 3;
      ctx.strokeStyle = `rgba(${LIME},${(1 - t) * 0.6})`; ctx.lineWidth = 1.6; ctx.beginPath();
      let started = false;
      for (let s = 0; s <= 48; s++) { const p = P(bx + Math.cos((s / 48) * TAU) * rad, 0.03, bz + Math.sin((s / 48) * TAU) * rad); if (!p) { started = false; continue; } started ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); started = true; }
      ctx.stroke();
    }
    const b0 = P(bx, 0, bz), b1 = P(bx, 7 * e, bz);
    if (b0) {
      if (b1 && e > 0.02) {
        const g = ctx.createLinearGradient(b0[0], b0[1], b1[0], b1[1]);
        g.addColorStop(0, `rgba(${LIME},.9)`); g.addColorStop(1, `rgba(${LIME},0)`);
        ctx.strokeStyle = g; ctx.lineWidth = clamp((F / b0[2]) * 0.22, 4, 60); ctx.globalAlpha = 0.18;
        ctx.beginPath(); ctx.moveTo(b0[0], b0[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke();
        ctx.globalAlpha = 1; ctx.lineWidth = clamp((F / b0[2]) * 0.03, 1.5, 8);
        ctx.beginPath(); ctx.moveTo(b0[0], b0[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke();
      }
      const rr = clamp((F / b0[2]) * 0.09, 5, 26);
      const g2 = ctx.createRadialGradient(b0[0], b0[1], 0, b0[0], b0[1], rr * 3);
      g2.addColorStop(0, `rgba(${LIME},1)`); g2.addColorStop(0.25, `rgba(${LIME},.5)`); g2.addColorStop(1, `rgba(${LIME},0)`);
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(b0[0], b0[1], rr * 3, 0, TAU); ctx.fill();
    }
    ctx.restore();

    // taps / clicks send out a ping
    for (let n = pings.length - 1; n >= 0; n--) {
      const p = pings[n]; p.t += dt * 1.3;
      if (p.t >= 1) { pings.splice(n, 1); continue; }
      for (let r = 0; r < 2; r++) {
        const t = p.t - r * 0.18; if (t <= 0) continue;
        ctx.strokeStyle = `rgba(${LIME},${(1 - t) * 0.8})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, t * 150, 0, TAU); ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  resize();
  addEventListener('resize', () => { resize(); if (opts.reduce) render(0, 0); });
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('pointermove', (ev) => { px = 0.5 - ev.clientX / innerWidth; py = 0.5 - ev.clientY / innerHeight; }, { passive: true });
  }
  if (opts.reduce) render(0, 0);
  return Object.assign(st, { render, ping: (x, y) => { if (pings.length < 6) pings.push({ x, y, t: 0 }); } });
};

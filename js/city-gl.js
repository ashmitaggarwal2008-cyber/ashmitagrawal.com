/* The background city, drawn with WebGL2 (no libraries). Same city, same camera and the same inputs as js/city.js
   (main.js writes dive, vel, active, fin, nameRect and reads alt, tilt), plus what the 2D canvas could not do cheaply:
   a depth buffer (nothing shows through walls, the beacon hides behind towers), solid fog that fades into the sky,
   lines anti-aliased at the screen's full sharpness, lit windows, and a city that reaches the horizon.
   The moments only this engine has:
     intro()      a radar sweep around the pin builds the city when the loader opens
     dive end     a dolly zoom: the camera pushes in while the lens widens
     fast scroll  a hyperlapse: wider lens, stretched traffic, window lights smeared into streaks
     ping(x, y)   a tap on the street sends a sonar ripple through the city; the shops it reaches show their names
     fin          at Contact the camera climbs until lit rooftops spell the name, and the pin lands on the T
   js/city.js is kept as the fallback: it runs when WebGL2 is missing or fails, and with ?city=classic in the URL.
   This file wraps window.createCity, so it must load after city.js and before main.js. */
(() => {
  const classic = window.createCity;
  if (!classic) return;

  const TAU = Math.PI * 2, NEAR = 0.28, FARP = 400;
  const RX = 20, ZB = 8, ZF = 40;                // visible window of cells around the camera (2D: 9, 6, 22)
  const RXM = 52, ZM = 56;                       // the largest window, for the climb at the end
  const STREET_FAR = 34;                         // fog distance at street level (2D: 21)
  const OMEGA = TAU / 1.5;                       // radar sweep: one turn in 1.5s
  const PUSH = 2.2, D0 = 9;                      // dolly zoom: how far the camera pushes in, and the pin's distance it holds
  const LABELS = ['CAFE', 'CLINIC', 'SALON', 'BAKERY', 'GYM', 'DENTIST', 'BOOKS', 'CHAI'];
  const RGB = { lime: [200, 255, 61], blue: [77, 124, 255], coral: [255, 90, 60] };
  const ACC = [null, RGB.lime, RGB.blue, RGB.coral].map((c) => c && c.map((v) => v / 255));
  // 5x7 letters for the name in rooftops
  const GLYPH = {
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
    H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
    I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
    T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  };

  const frac = (n) => n - Math.floor(n);
  const hash = (i, j) => frac(Math.sin(i * 127.1 + j * 311.7) * 43758.5453); // identical to city.js: same city
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => t * t * (3 - 2 * t);
  const mod = (a, n) => ((a % n) + n) % n;

  /* ---------- GLSL ---------- */
  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const COMMON = `
uniform vec3 uCam; uniform vec2 uSC; uniform float uF; uniform vec2 uHalf; uniform vec2 uT; uniform vec2 uRoll;
uniform vec2 uZ; uniform vec3 uPix; uniform float uHz; uniform float uHaze; uniform float uFar;
uniform vec4 uSon;    // sonar ripple: centre x, z, radius, strength
uniform vec4 uSweep;  // radar intro: centre x, z, angle swept so far, on
uniform vec4 uFin;    // finale: letters lit so far, dim the rest, clear the plaza, -
uniform float uSmear; // hyperlapse, 0..1
const vec3 BG = vec3(10., 11., 16.) / 255.;
const vec3 LIME = vec3(200., 255., 61.) / 255.;
const vec3 BLUE = vec3(77., 124., 255.) / 255.;
const vec3 CORAL = vec3(255., 90., 60.) / 255.;
const vec3 PAPER = vec3(243., 239., 230.) / 255.;
const float OMEGA = ${OMEGA.toFixed(6)};
vec3 accent(float k) { return k < 1.5 ? LIME : k < 2.5 ? BLUE : CORAL; }
float fogAt(float d) { return clamp((uFar - d) / (uFar * .55), 0., 1.); }
float sonarAt(vec2 p) { if (uSon.w <= 0.) return 0.; float w = .7 + uSon.z * .06, d = (length(p - uSon.xy) - uSon.z) / w; return exp(-d * d) * uSon.w; }
// seconds since the radar line passed this point (negative: not yet). Clockwise on the map, starting at 12 o'clock
float sweepAge(vec2 p) { vec2 d = p - uSweep.xy; float a = atan(d.x, d.y); if (a < 0.) a += 6.2831853; return (uSweep.z - a) / OMEGA; }
`;
  // camera: x right, y up, z forward. view() returns (right, up, depth); px() is CSS pixels from the screen centre, y up,
  // after the mouse parallax and the scroll roll (the 2D canvas did the same with translate/rotate/scale)
  const VCOMMON = `
const float NEAR = ${NEAR};
vec3 view(vec3 p) { vec3 d = p - uCam; return vec3(d.x, d.y * uSC.y + d.z * uSC.x, -d.y * uSC.x + d.z * uSC.y); }
vec2 rollv(vec2 u) { return vec2(u.x * uRoll.x + u.y * uRoll.y, -u.x * uRoll.y + u.y * uRoll.x); }
vec4 clipOf(vec3 v) { return vec4(rollv(vec2(v.x * uF + uT.x * v.z, v.y * uF - uT.y * v.z)) / uHalf, uZ.x * v.z + uZ.y, v.z); }
vec2 px(vec3 v) { return rollv(vec2(v.x * uF / v.z + uT.x, v.y * uF / v.z - uT.y)); }
float zndc(float d, float bias) { return uZ.x + uZ.y * bias / d; }
float backOut(float t) { t -= 1.; return 1. + 2.70158 * t * t * t + 1.70158 * t * t; }
// one building as it is right now: rising in the radar intro, lit as a letter of the name, or sinking to clear the plaza
struct Bld { vec4 box; float h; float lit; float glow; bool hide; };
Bld building(vec4 box, vec4 meta) {
  Bld b; b.box = box; b.h = meta.x; b.lit = 0.; b.glow = 0.; b.hide = false;
  vec2 c = (box.xy + box.zw) * .5;
  if (meta.w > -.5) {
    b.lit = clamp((uFin.x - meta.w) / .6, 0., 1.);
    float l = b.lit * b.lit * (3. - 2. * b.lit);
    vec2 cell = floor(c);
    b.box = mix(box, vec4(cell + .04, cell + .96), l);
    b.h = mix(b.h, .06, l); // flat tiles: crisp from above, no 3D smear
  } else if (meta.w < -1.5) b.h *= 1. - uFin.z;
  else b.h = mix(b.h, .05, uFin.z); // high above the map the city flattens into tiles, so a wave lights a clean grid, not smeared towers
  if (uSweep.w > .5) {
    float age = sweepAge(c);
    if (age < 0.) b.hide = true;
    else { b.h *= age < .45 ? backOut(age / .45) : 1.; b.glow = exp(-age * 3.5) * .8; }
  }
  b.glow += sonarAt(c);
  if (b.h < .002 || b.box.z - b.box.x < .002) b.hide = true;
  return b;
}
`;
  const FCOMMON = `
out vec4 o;
vec2 unroll(vec2 fc) { vec2 u = (fc - uPix.xy) / uPix.z; return vec2(u.x * uRoll.x - u.y * uRoll.y, u.x * uRoll.y + u.y * uRoll.x) / dot(uRoll, uRoll); }
// background + the horizon haze (blue into lime), exactly where the 2D version painted its gradient
vec3 sky(vec2 fc) {
  vec3 c = BG;
  if (uHaze > .5) {
    float yd = uHalf.y - unroll(fc).y, f = (yd - uHz + 220.) / 310.;
    if (f > 0. && f < 1.) {
      vec4 g = f < .72 ? vec4(BLUE, .26 * f / .72) : f < .86 ? mix(vec4(BLUE, .26), vec4(LIME, .16), (f - .72) / .14) : vec4(LIME, .16 * (1. - (f - .86) / .14));
      c = mix(c, g.rgb, g.a);
    }
  }
  return c;
}
float h21(vec2 p) { uvec2 q = uvec2(ivec2(p) + 4096); uint h = q.x * 1597334673u ^ q.y * 3812015801u; h ^= h >> 16; h *= 2246822519u; h ^= h >> 13; return float(h) * (1. / 4294967295.); }
`;
  // a screen-space line between two world points: clipped to the near plane, constant pixel width, 1 device px of AA
  const SEG = `
out vec2 vP; out float vHw; out float vLen; out float vD;
void seg(vec3 a, vec3 b, float w, vec2 q, float bias) {
  float n = NEAR + .02;
  if (a.z < n && b.z < n) { gl_Position = vec4(2., 2., 2., 1.); vP = vec2(0.); vHw = 0.; vLen = 0.; vD = 0.; return; }
  if (a.z < n) a = mix(a, b, (n - a.z) / (b.z - a.z)); else if (b.z < n) b = mix(b, a, (n - b.z) / (a.z - b.z));
  vec2 sa = px(a), sb = px(b), d = sb - sa; float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(1., 0.), nr = vec2(-dir.y, dir.x);
  float hw = w * .5 + 1. / uPix.z;
  bool end = q.x > .5; vec3 v = end ? b : a;
  vec2 s = (end ? sb + dir * hw : sa - dir * hw) + nr * q.y * hw;
  gl_Position = vec4(s / uHalf, zndc(v.z, bias), 1.);
  vP = vec2(q.y * hw, end ? len + hw : -hw) * uPix.z; vHw = w * .5 * uPix.z; vLen = len * uPix.z; vD = v.z;
}
`;
  const SEG_FS = `
in vec2 vP; in float vHw; in float vLen; in float vD; in vec4 vCol; in vec2 vGrad; flat in float vMode; uniform float uFog; uniform float uK;
void main() {
  float da = max(max(-vP.y, vP.y - vLen), 0.);
  float dist = vMode > .5 ? length(vec2(vP.x, da)) : max(abs(vP.x), da);
  float hw = max(vHw, .5);
  float cov = clamp(hw + .5 - dist, 0., 1.) * min(vHw * 2., 1.);
  float a = vCol.a * mix(vGrad.x, vGrad.y, vLen > 0. ? clamp(vP.y / vLen, 0., 1.) : 0.);
  if (vMode > 1.5 && vMode < 2.5) { float x = clamp(abs(vP.x) / hw, 0., 1.); cov *= 1. - x * x; }
  else if (vMode > 2.5) { float r = clamp(dist / hw, 0., 1.); cov = r < .25 ? mix(1., .5, r / .25) : mix(.5, 0., (r - .25) / .75); }
  vec3 c = vCol.rgb; if (uFog > .5) c = mix(sky(gl_FragCoord.xy), c, fogAt(vD));
  o = vec4(c, cov * a * uK); if (o.a < .002) discard;
}
`;

  const SRC = {
    sky: [`void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }`,
      `
void main() {
  vec3 c = sky(gl_FragCoord.xy);
  // the street grid: cast this pixel's ray onto the ground plane
  vec2 u = unroll(gl_FragCoord.xy);
  float r = (u.x - uT.x) / uF, q = (u.y + uT.y) / uF;
  vec3 dir = vec3(r, q * uSC.y - uSC.x, q * uSC.x + uSC.y);
  bool hit = dir.y < -1e-5;
  float t = hit ? -uCam.y / dir.y : 1e4;
  vec2 w = uCam.xz + t * dir.xz;
  vec2 fw = max(fwidth(w), vec2(1e-6));
  float rr = length(w - uSon.xy), fr = max(fwidth(rr), 1e-5); // derivatives outside any branch
  vec2 dist = (.5 - abs(fract(w) - .5)) / fw;
  vec2 a = clamp(uPix.z * .5 + .5 - dist, 0., 1.) * clamp((1. / fw - 5.) / 6., 0., 1.);
  float g = max(a.x, a.y) * clamp((uFar * 1.25 - t) / (uFar * .5), 0., 1.) * (1. - .45 * uFin.z);
  if (hit) {
    float sb = min(sonarAt(w), 1.);
    if (uSweep.w > .5) {
      float age = sweepAge(w);
      g *= step(0., age);
      c += LIME * (age >= 0. ? exp(-age * 5.) : 0.) * .2 * (1. - smoothstep(1.5, 8., length(w - uSweep.xy))); // a short trail behind the line
    }
    c = mix(c, mix(vec3(27., 31., 46.) / 255., LIME, sb), max(g, sb * .2));
    if (uSon.w > 0.) { c += LIME * clamp(uPix.z + .5 - abs(rr - uSon.z) / fr, 0., 1.) * uSon.w * .75; }
  }
  o = vec4(c, 1.);
}`],
    stars: [`
layout(location = 0) in vec3 aS; uniform float uTime; uniform float uE; out float vA;
void main() {
  float yd = aS.y * (uHz - 30.);
  vec2 u = rollv(vec2(aS.x * 2. * uHalf.x - uHalf.x, uHalf.y - yd));
  gl_Position = vec4(u / uHalf, 0., 1.); gl_PointSize = 1.6 * uPix.z;
  vA = yd < 0. ? 0. : aS.z * (.5 + .5 * sin(uTime * 2. + aS.x * 40.)) * uE;
}`, `in float vA; void main() { o = vec4(PAPER, vA); }`],
    fill: [`
layout(location = 0) in vec3 aP; layout(location = 1) in float aFace; layout(location = 2) in vec4 iBox; layout(location = 3) in vec4 iMeta;
out float vD; out vec3 vBase; out vec2 vUV; flat out vec4 vInfo; out float vLit; out float vGlow;
void main() {
  Bld b = building(iBox, iMeta);
  vLit = b.lit; vGlow = b.glow;
  if (b.hide) { gl_Position = vec4(2., 2., 2., 1.); vD = 0.; vBase = vec3(0.); vUV = vec2(0.); vInfo = vec4(0.); return; }
  vec3 p = vec3(mix(b.box.x, b.box.z, aP.x), aP.y * b.h, mix(b.box.y, b.box.w, aP.z));
  vec3 v = view(p); gl_Position = clipOf(v); vD = v.z;
  bool acc = iMeta.y > .5;
  vBase = aFace < 1.5 ? vec3(12., 14., 21.) / 255. : aFace < 3.5 ? vec3(16., 18., 27.) / 255. : (acc ? mix(BG, accent(iMeta.y), .16) : vec3(21., 24., 36.) / 255.);
  vUV = vec2(aFace < 1.5 ? p.x - b.box.x : p.z - b.box.y, p.y);
  vInfo = vec4(iMeta.z, aFace < 1.5 ? 1. : aFace < 3.5 ? 2. : 0., b.h, iMeta.y); // y: 1 faces the camera's road, 2 runs along it, 0 roof
}`, `
in float vD; in vec3 vBase; in vec2 vUV; flat in vec4 vInfo; in float vLit; in float vGlow; uniform float uWin;
void main() {
  vec3 c = vBase;
  bool roof = vInfo.y < .5, along = vInfo.y > 1.5;
  // windows: 5 columns per face, a floor every .15; about one in seven lit; they fade out before they get small enough to
  // shimmer, and close up (where they would read as grey tiles). In a hyperlapse the ones along the road smear into streaks
  vec2 g = vUV / vec2(.12, .15), fw = max(fwidth(g), vec2(1e-5)), cell = floor(g), f = fract(g);
  float small = 1. / max(fw.x, fw.y), big = 1. / min(fw.x, fw.y);
  float vis = clamp(small * .25 - 1., 0., 1.) * clamp((44. - big) / 20., 0., 1.) * uWin * (roof ? 0. : 1.);
  if (vis > 0.) {
    vec2 seed = cell + floor(vInfo.x * 4093.);
    float s = along ? uSmear * .55 : 0.;
    float on = step(h21(seed), .14);
    if (s > .01) on = max(on, max(step(h21(seed - vec2(1., 0.)), .14), step(h21(seed + vec2(1., 0.)), .14)) * s * 1.6); // streaks borrow light from the next window
    float lit = on * step(1., cell.y) * step(vUV.y, vInfo.z - .08);
    vec2 lo = smoothstep(vec2(.25 - s, .3) - fw, vec2(.25 - s, .3) + fw, f), hi = 1. - smoothstep(vec2(.75 + s, .72) - fw, vec2(.75 + s, .72) + fw, f);
    float k = (.28 + .4 * h21(seed.yx + 17.)) * (1. - .3 * s);
    c = mix(c, vInfo.w > .5 ? accent(vInfo.w) : PAPER, lo.x * lo.y * hi.x * hi.y * lit * k * vis);
  }
  c = mix(c, LIME * (roof ? 1. : .6), vLit);
  c += (vInfo.w > .5 ? accent(vInfo.w) : LIME) * min(vGlow, 1.) * (roof ? .45 : .2);
  // uFin.y: 1 at the top of the climb, where only the name is left; a sonar wave lights the city back up as it passes
  float fog = max(max(fogAt(vD) * (1. - uFin.y * (1. - vLit)), vLit), min(vGlow, 1.) * fogAt(vD) * uFin.y);
  o = vec4(mix(sky(gl_FragCoord.xy), c, fog), 1.);
}`],
    edge: [`
layout(location = 0) in vec3 aA; layout(location = 1) in vec3 aB; layout(location = 2) in vec2 aQ; layout(location = 3) in vec4 iBox; layout(location = 4) in vec4 iMeta;
out vec4 vCol; out vec2 vGrad; flat out float vMode;
${SEG}
void main() {
  Bld b = building(iBox, iMeta);
  vGrad = vec2(1.); vMode = 0.;
  if (b.hide) { gl_Position = vec4(2., 2., 2., 1.); vP = vec2(0.); vHw = 0.; vLen = 0.; vD = 0.; vCol = vec4(0.); return; }
  bool acc = iMeta.y > .5;
  vec3 hue = acc ? accent(iMeta.y) : LIME;
  vec4 col = acc ? vec4(hue, .9) : vec4(43., 48., 70., 255.) / 255.;
  float gw = min(b.glow, 1.);
  col = vec4(mix(col.rgb, hue, gw), max(col.a, gw));
  // high above the map: outlines fade once a building is only a few pixels wide, and shop colours turn grey, so the
  // only colour left is the name (otherwise thousands of tiny outlines read as confetti behind the contact text)
  vec2 c = (b.box.xy + b.box.zw) * .5;
  float sizePx = (b.box.z - b.box.x) * uF / max(view(vec3(c.x, b.h * .5, c.y)).z, NEAR);
  float keep = max(b.lit, gw);
  col.a *= mix(clamp((sizePx - 4.) / 10., 0., 1.), 1., keep);
  col.rgb = mix(col.rgb, vec3(43., 48., 70.) / 255., clamp(uFin.y / .6, 0., 1.) * (1. - keep));
  col.a = max(col.a * (1. - uFin.y), gw) * (1. - b.lit); // the city fades out as the camera climbs (a wave lights it back up); letters have no outline
  vCol = col;
  vec3 A = vec3(mix(b.box.x, b.box.z, aA.x), aA.y * b.h, mix(b.box.y, b.box.w, aA.z));
  vec3 B = vec3(mix(b.box.x, b.box.z, aB.x), aB.y * b.h, mix(b.box.y, b.box.w, aB.z));
  seg(view(A), view(B), mix(acc ? 1.4 : 1., 1.6, max(b.lit, gw)), aQ, 1.004);
  vD = mix(vD, 0., b.lit); // the name is never fogged
}`, SEG_FS],
    seg: [`
layout(location = 0) in vec2 aQ; layout(location = 1) in vec3 iP0; layout(location = 2) in vec3 iP1; layout(location = 3) in vec3 iCol;
layout(location = 4) in vec2 iA; layout(location = 5) in vec4 iW;
out vec4 vCol; out vec2 vGrad; flat out float vMode;
${SEG}
void main() {
  vec3 a = view(iP0), b = view(iP1);
  seg(a, b, clamp(uF / max(a.z, NEAR) * iW.x, iW.y, iW.z), aQ, 1.002);
  vCol = vec4(iCol, 1.); vGrad = iA; vMode = iW.w;
}`, SEG_FS],
    ring: [`
layout(location = 0) in vec2 aQ; uniform vec3 uB; uniform float uR; out vec3 vW;
void main() { vec3 p = vec3(uB.x + aQ.x * uR, .03, uB.z + aQ.y * uR); vW = p; gl_Position = clipOf(view(p)); }`, `
in vec3 vW; uniform vec3 uB; uniform vec3 uRad; uniform vec3 uAlp; uniform float uK;
void main() {
  float r = length(vW.xz - uB.xz), fw = max(fwidth(r), 1e-5), a = 0.;
  for (int k = 0; k < 3; k++) a += clamp(.8 * uPix.z + .5 - abs(r - uRad[k]) / fw, 0., 1.) * uAlp[k];
  o = vec4(LIME, a * uK); if (a * uK < .002) discard;
}`],
    label: [`
layout(location = 0) in vec2 aQ; layout(location = 1) in vec4 iPos; layout(location = 2) in vec4 iUV; layout(location = 3) in vec4 iSz; layout(location = 4) in vec3 iCol;
out vec2 vUV; out vec4 vC;
void main() {
  vec3 v = view(iPos.xyz); vUV = vec2(0.); vC = vec4(0.);
  if (v.z < NEAR + .02) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float fs = iPos.w;
  vec2 s = px(v) + rollv(vec2((aQ.x - .5) * iSz.x * fs, (iSz.z - aQ.y * iSz.y) * fs));
  gl_Position = vec4(s / uHalf, zndc(v.z, 1.004), 1.);
  vUV = mix(iUV.xy, iUV.zw, aQ); vC = vec4(iCol, iSz.w);
}`, `
in vec2 vUV; in vec4 vC; uniform sampler2D uTex;
void main() { o = vec4(vC.rgb, texture(uTex, vUV).a * vC.a); if (o.a < .002) discard; }`],
    ping: [`
layout(location = 0) in vec2 aQ; layout(location = 1) in vec3 iPing; out vec2 vL; flat out float vT;
void main() { vec2 s = iPing.xy + aQ * 155.; gl_Position = vec4(s.x / uHalf.x - 1., 1. - s.y / uHalf.y, 0., 1.); vL = aQ * 155.; vT = iPing.z; }`, `
in vec2 vL; flat in float vT;
void main() {
  float r = length(vL), a = 0.;
  for (int k = 0; k < 2; k++) { float t = vT - float(k) * .18; if (t > 0.) a += clamp(uPix.z + .5 - abs(r - t * 150.) * uPix.z, 0., 1.) * (1. - t) * .8; }
  o = vec4(LIME, a); if (a < .002) discard;
}`],
  };

  function createCityGL(cv, opts, force) {
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
    if (!gl) return null;
    // a software WebGL (no usable GPU) is slower than the 2D canvas: use the 2D city there
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (!force && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) throw new Error('software renderer: ' + renderer);

    const st = { dive: 0, vel: 0, active: true, alt: 900, tilt: 90, fin: 0, nameRect: null };
    let W = 0, H = 0, dpr = 1, F = 1, Fe = 1, wide = true, lastW = -1, Href = 0;
    let camX = 0, camY = 9, camZ = 0, zSmooth = 0, drift = 0, sn = 1, cs = 0, roll = 0, pitch = Math.PI / 2;
    let px = 0, py = 0, tx = 0, ty = 0, nowT = 0, hyper = 0;
    const pings = [];
    const sonar = { x: 0, z: 0, t: -1, R: 16, cz: 0 };
    const waveNames = new Map(); // shop -> how visible its name is (eased), while a wave passes
    let sweepT = -1, sweepC = null;   // radar intro: start time and centre (the pin)
    let word = null;                  // the name in rooftops, while the finale runs
    // adaptive resolution: steps down when frames run long, and may step back up once if it was a one-off
    let quality = 1, slow = 1 / 60, frames = 0, good = 0, raised = false, locked = false;

    /* ---------- programs ---------- */
    function shader(type, src) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    function program([vs, fs]) {
      const p = gl.createProgram();
      gl.attachShader(p, shader(gl.VERTEX_SHADER, HEAD + COMMON + VCOMMON + vs));
      gl.attachShader(p, shader(gl.FRAGMENT_SHADER, HEAD + COMMON + FCOMMON + fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
        const n = gl.getActiveUniform(p, i).name; u[n.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, n);
      }
      return { p, u };
    }
    const P = {}; for (const k in SRC) P[k] = program(SRC[k]);

    /* ---------- geometry ---------- */
    const buf = (data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; };
    // attribute layout: [location, size, stride (floats), offset (floats), divisor]
    function vao(vbo, ibo) {
      const a = gl.createVertexArray(); gl.bindVertexArray(a);
      for (const [b, list] of vbo) {
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        for (const [loc, size, stride, off, div] of list) {
          gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, div);
        }
      }
      if (ibo) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bindVertexArray(null);
      return a;
    }

    // a box without a floor: faces z0, z1, x0, x1, top. Unit corners, scaled per instance in the shader
    const FACES = [[[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]]];
    const boxV = [], boxI = [];
    FACES.forEach((f, k) => { f.forEach((c) => boxV.push(...c, k)); boxI.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); });
    const EDGES = [['000', '100'], ['100', '101'], ['101', '001'], ['001', '000'], ['010', '110'], ['110', '111'], ['111', '011'], ['011', '010'], ['000', '010'], ['100', '110'], ['101', '111'], ['001', '011']];
    const edgeV = [], edgeI = [];
    const bits = (s) => [...s].map(Number);
    EDGES.forEach(([a, b], k) => { for (const [t, sd] of [[0, -1], [0, 1], [1, -1], [1, 1]]) edgeV.push(...bits(a), ...bits(b), t, sd); edgeI.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3); });

    const MAXB = RXM * 2 * ZM * 2;
    const boxData = new Float32Array(MAXB * 8);
    const boxBuf = buf(boxData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    const inst = [[2, 4, 8, 0, 1], [3, 4, 8, 4, 1]];
    const fillVao = vao([[buf(new Float32Array(boxV)), [[0, 3, 4, 0, 0], [1, 1, 4, 3, 0]]], [boxBuf, inst]], buf(new Uint16Array(boxI), gl.ELEMENT_ARRAY_BUFFER));
    const edgeVao = vao([[buf(new Float32Array(edgeV)), [[0, 3, 8, 0, 0], [1, 3, 8, 3, 0], [2, 2, 8, 6, 0]]], [boxBuf, inst.map(([l, ...r]) => [l + 1, ...r])]], buf(new Uint16Array(edgeI), gl.ELEMENT_ARRAY_BUFFER));

    const quadIdx = buf(new Uint16Array([0, 1, 2, 2, 1, 3]), gl.ELEMENT_ARRAY_BUFFER);
    const MAXS = 64, segData = new Float32Array(MAXS * 16), segBuf = buf(segData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    // slots 0..47 hold traffic, 48.. the beacon (WebGL2 cannot start an instanced draw part-way into a buffer)
    const BEACON = 48, segCorner = buf(new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]));
    const segAt = (base) => vao([[segCorner, [[0, 2, 2, 0, 0]]],
      [segBuf, [[1, 3, 16, base, 1], [2, 3, 16, base + 3, 1], [3, 3, 16, base + 6, 1], [4, 2, 16, base + 9, 1], [5, 4, 16, base + 11, 1]]]], quadIdx);
    const segVao = segAt(0), beaconVao = segAt(BEACON * 16);
    const ringVao = vao([[buf(new Float32Array([-1, -1, -1, 1, 1, -1, 1, 1])), [[0, 2, 2, 0, 0]]]], quadIdx);
    const pingData = new Float32Array(6 * 3), pingBuf = buf(pingData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    const pingVao = vao([[buf(new Float32Array([-1, -1, -1, 1, 1, -1, 1, 1])), [[0, 2, 2, 0, 0]]], [pingBuf, [[1, 3, 3, 0, 1]]]], quadIdx);
    const MAXL = 160, labData = new Float32Array(MAXL * 16), labBuf = buf(labData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    const labVao = vao([[buf(new Float32Array([0, 0, 0, 1, 1, 0, 1, 1])), [[0, 2, 2, 0, 0]]],
      [labBuf, [[1, 4, 16, 0, 1], [2, 4, 16, 4, 1], [3, 4, 16, 8, 1], [4, 3, 16, 12, 1]]]], quadIdx);
    const stars = new Float32Array(70 * 3);
    for (let k = 0; k < 70; k++) stars.set([hash(k, 1), hash(k, 2), 0.3 + hash(k, 3) * 0.7], k * 3);
    const starVao = vao([[buf(stars), [[0, 3, 3, 0, 0]]]]);
    const skyVao = gl.createVertexArray();

    // traffic: more of it than the 2D city, over the longer view (same rules: hashed lanes, colours, speeds)
    const PZ = ZB + 34, PXW = 32;
    const signals = Array.from({ length: 36 }, (_, k) => ({
      along: k % 3 ? 'z' : 'x', line: Math.round(hash(k, 3) * 20 - 10), pos: hash(k, 9) * PZ,
      v: (1.2 + hash(k, 5) * 3) * (hash(k, 7) < 0.5 ? -1 : 1), c: ACC[k % 5 === 0 ? 3 : k % 4 === 0 ? 2 : 1],
    }));

    // near cells first, so the depth test throws away hidden walls before shading them
    const order = [];
    for (let dx = -RXM; dx < RXM; dx++) for (let dz = -ZM; dz < ZM; dz++) order.push([dx, dz, Math.abs(dx + 0.5) + Math.abs(dz + 0.5)]);
    order.sort((a, b) => a[2] - b[2]);

    let wKey = '', nBox = 0, nLetters = 0;
    const shops = []; // accent buildings in the window: [cx, cz, h, colour, label]
    function rebuild(bi, bj, rx, zb, zf) {
      nBox = 0; shops.length = 0;
      const wb = word && word.box;
      if (word) for (const [i, j, o] of word.list) { // the letters first, so they can be drawn on their own
        if (hash(i, j) < 0.16) boxData.set([i + 0.5, j + 0.5, i + 0.5, j + 0.5, 0, 0, 0, o], nBox * 8);
        else boxData.set([i + 0.2, j + 0.2, i + 0.8, j + 0.8, 0.35 + hash(i + 7.3, j - 3.1) * 1.6, 0, 0, o], nBox * 8);
        nBox++;
      }
      nLetters = nBox;
      for (const [dx, dz] of order) {
        if (dx < -rx || dx >= rx || dz < -zb || dz >= zf) continue;
        const i = bi + dx, j = bj + dz;
        const inWord = wb && i >= wb[0] && i <= wb[1] && j >= wb[2] && j <= wb[3];
        if (inWord && word.cells.has(i * 65536 + j)) continue; // a letter: already in
        if (hash(i, j) < 0.16) continue;                       // empty lot
        const tag = inWord ? -2 : -1;
        const t = hash(i + 7.3, j - 3.1), h = t > 0.9 ? 2.4 + t * 2.4 : 0.35 + t * 1.6;
        const accent = hash(i - 1.7, j + 9.2), col = accent < 0.07 ? 1 : accent < 0.11 ? 2 : accent < 0.14 ? 3 : 0;
        boxData.set([i + 0.2, j + 0.2, i + 0.8, j + 0.8, h, col, hash(i * 0.37 + 1.3, j * 0.71 - 0.2), tag], nBox * 8);
        nBox++;
        if (col && tag === -1) shops.push([i + 0.5, j + 0.5, h, col, Math.floor(hash(i + 3.3, j + 1.1) * LABELS.length)]);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, boxBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, boxData, 0, nBox * 8);
    }

    /* ---------- the finale: the name in rooftops, fitted into the free part of the screen at the end of the page ---------- */
    function makeWord(camZw) {
      const r = st.nameRect;
      const fit = (lines) => { const cols = Math.max(...lines.map((l) => l.length * 6 - 1)), rows = lines.length * 8 - 1; return { lines, cols, rows, cell: Math.min((0.86 * r.w) / cols, (0.8 * r.h) / rows) }; };
      const one = fit(['ASHMIT']), two = fit(['ASH', 'MIT']);
      const L = one.cell >= two.cell * 0.8 ? one : two;          // one line unless stacking makes it much bigger
      const Y = clamp(F / Math.max(L.cell, 1), 12, 90);         // altitude where one cell is that many pixels
      const cy = H - ((r.H0 || H) - (r.y + r.h / 2)); // centre of the area, measured from the bottom of the screen
      const ox = ((r.x + r.w / 2 - W / 2) * Y) / F, oz = ((H / 2 - cy) * Y) / F;
      const x0 = Math.round(ox - L.cols / 2), zTop = Math.round(camZw + oz + L.rows / 2);
      const cells = new Map(), list = [];
      let n = 0, pin = null;
      L.lines.forEach((line, li) => [...line].forEach((ch, k) => {
        GLYPH[ch].forEach((row, ry) => [...row].forEach((on, cx) => {
          if (on === '#') { const i = x0 + k * 6 + cx, j = zTop - li * 8 - ry, o = n + (ry / 7) * 0.5 + cx * 0.04; cells.set(i * 65536 + j, o); list.push([i, j, o]); }
        }));
        pin = [x0 + k * 6 + 2.5, zTop - li * 8 + 0.5]; // ends on the top of the last letter: the T
        n++;
      }));
      word = { rect: r, H, F, Y, camZ: camZw, cells, list, n, pin, box: [x0 - 1, x0 + L.cols, zTop - L.rows, zTop + 1] };
      wKey = '';
    }

    /* ---------- shop labels: one texture with every label, tinted per shop ---------- */
    const FP = 44;
    let labTex = null, labInfo = null;
    function buildAtlas() {
      const c = document.createElement('canvas'), x = c.getContext('2d');
      const font = `500 ${FP}px "JetBrains Mono",monospace`;
      x.font = font;
      const texts = LABELS.map((l) => '◉ ' + l), ws = texts.map((t) => Math.ceil(x.measureText(t).width) + 8);
      const cw = Math.max(...ws) + 4, ch = Math.ceil(FP * 1.5);
      c.width = cw; c.height = ch * texts.length;
      x.font = font; x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      texts.forEach((t, k) => x.fillText(t, cw / 2, k * ch + FP * 1.1));
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      labInfo = ws.map((w, k) => [(cw - w) / 2 / cw, (k * ch) / c.height, (cw + w) / 2 / cw, ((k + 1) * ch) / c.height, w / FP, ch / FP, 1.1]);
      labTex = tex;
    }
    if (document.fonts && document.fonts.load) document.fonts.load(`500 ${FP}px "JetBrains Mono"`).then(buildAtlas, buildAtlas); else buildAtlas();

    /* ---------- size ---------- */
    function resize() {
      W = innerWidth; H = innerHeight; wide = W > 860;
      // full sharpness up to 2x (lines stay crisp on phones), capped at ~4.2M pixels, then the adaptive factor
      dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (W * H))) * quality;
      cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
      if (W !== lastW) { lastW = W; Href = H; } else Href = Math.max(Href, H); // the address bar hiding must not re-zoom the city
      F = 0.75 * Math.max(W, Href); Fe = F;
    }

    /* ---------- per frame ---------- */
    let uni = { rc: 1, rs: 0, hz: 0, haze: 0, far: 14, son: new Float32Array(4), sweep: new Float32Array(4), fin: new Float32Array(4), smear: 0 };
    function use(prog) {
      gl.useProgram(prog.p); const u = prog.u;
      if (u.uCam) gl.uniform3f(u.uCam, camX, camY, camZ);
      if (u.uSC) gl.uniform2f(u.uSC, sn, cs);
      if (u.uF) gl.uniform1f(u.uF, Fe);
      if (u.uHalf) gl.uniform2f(u.uHalf, W / 2, H / 2);
      if (u.uT) gl.uniform2f(u.uT, tx, ty);
      if (u.uRoll) gl.uniform2f(u.uRoll, uni.rc, uni.rs);
      if (u.uZ) gl.uniform2f(u.uZ, (FARP + NEAR) / (FARP - NEAR), (-2 * FARP * NEAR) / (FARP - NEAR));
      if (u.uPix) gl.uniform3f(u.uPix, cv.width / 2, cv.height / 2, cv.width / W);
      if (u.uHz) gl.uniform1f(u.uHz, uni.hz);
      if (u.uHaze) gl.uniform1f(u.uHaze, uni.haze);
      if (u.uFar) gl.uniform1f(u.uFar, uni.far);
      if (u.uSon) gl.uniform4fv(u.uSon, uni.son);
      if (u.uSweep) gl.uniform4fv(u.uSweep, uni.sweep);
      if (u.uFin) gl.uniform4fv(u.uFin, uni.fin);
      if (u.uSmear) gl.uniform1f(u.uSmear, uni.smear);
      return u;
    }
    const blend = (mode) => { if (!mode) return gl.disable(gl.BLEND); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, mode === 'add' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); };
    const depth = (test, write) => { test ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST); gl.depthMask(write); };

    function render(time, dt) {
      if (!st.active && !opts.reduce) return;
      if (dt > 0 && time > 3 && !force) {
        slow += (Math.min(dt, 0.1) - slow) * 0.06;
        if (++frames > 50 && slow > 0.022 && quality > 0.55) {
          quality *= 0.8; frames = 0; good = 0; slow = 1 / 60; if (raised) locked = true; resize();
        } else if (quality < 1 && !locked) {
          good = slow < 0.0175 ? good + 1 : 0;
          if (good > 300) { quality = Math.min(1, quality / 0.8); good = 0; frames = 0; raised = true; resize(); }
        }
      }
      dt = Math.min(dt || 0, 0.05);
      nowT = time;

      // camera: the same as city.js, then the dolly zoom, the hyperlapse and the finale on top
      const e = ease(clamp(st.dive, 0, 1));
      pitch = lerp(Math.PI / 2, 0.25, e);
      sn = Math.sin(pitch); cs = Math.cos(pitch);
      camY = lerp(9, 1.15, e);
      drift += dt * (0.12 + 0.55 * e);
      const target = scrollY * 0.0045 + drift;
      zSmooth += (target - zSmooth) * Math.min(1, dt * 6 || 1);
      // fast scrolling turns into a hyperlapse; below a medium pace nothing changes
      const hv = clamp((Math.abs(st.vel) - 900) / 3200, 0, 1);
      hyper += (ease(hv) - hyper) * (1 - Math.exp(-dt * 5));
      // the end of the dive is a dolly zoom: the camera pushes in while the lens widens, so the pin keeps its size and
      // the street stretches away behind it
      const dolly = ease(clamp((e - 0.72) / 0.28, 0, 1));
      camZ = zSmooth + PUSH * dolly;
      Fe = F * ((D0 - PUSH * dolly) / D0) * (1 - 0.14 * hyper);
      tx += (px * 22 - tx) * 0.06; ty += (py * 22 - ty) * 0.06;
      camX = Math.sin(time * 0.35) * 0.05 * e;

      // the finale: past the map view the camera keeps climbing and locks over the name
      const fin = clamp(st.fin || 0, 0, 1);
      if (fin > 0 && st.nameRect && (!word || word.rect !== st.nameRect || word.H !== H || word.F !== F)) makeWord(word ? word.camZ : Math.round(zSmooth));
      else if (fin <= 0 && word) { word = null; wKey = ''; }
      let climb = 0, lp = 0;
      if (word) {
        climb = ease(clamp((fin - 0.12) / 0.6, 0, 1)) * (1 - e);
        camY = lerp(camY, word.Y, climb);
        // the word is glued to the page: the camera tracks the scroll so the name moves up with the contact text, pixel for
        // pixel, and ends in the free space it was fitted to. It can never slide under the text
        const endNow = (word.rect.end || 0) + (word.rect.H0 || H) - H; // the end of the page moves when the screen height changes
        const glued = word.camZ + (Math.max(0, endNow - scrollY) * camY) / Fe;
        camZ = lerp(camZ, glued, ease(clamp(fin / 0.5, 0, 1)));
        lp = clamp((fin - 0.55) / 0.4, 0, 1);
      }

      roll += (clamp(st.vel / 9000, -0.05, 0.05) * e - roll) * 0.08;
      st.alt = Math.round(camY * 100); st.tilt = Math.round((pitch * 180) / Math.PI);
      const sc = 1 + Math.abs(roll) * 2, far = lerp((14 * Math.max(camY, 9)) / 9, STREET_FAR, e);
      const hz = H / 2 - Fe * Math.tan(pitch) + ty;
      uni.rc = Math.cos(roll) * sc; uni.rs = Math.sin(roll) * sc; uni.hz = hz; uni.haze = cs > 0.2 && hz > -200 ? 1 : 0; uni.far = far;
      uni.smear = hyper * e;
      uni.fin[0] = word ? lp * (word.n + 0.4) : 0; uni.fin[1] = climb; uni.fin[2] = climb; uni.fin[3] = 0;

      // the beacon: "you are here". Sits on a street, a little ahead of the camera; in the finale it lands on the T
      let bx = wide ? 3 : 2, bz = camZ - PUSH * dolly + lerp(wide ? 1 : 4, 9, e);
      if (word) { const t = ease(clamp((lp - 0.78) / 0.22, 0, 1)); bx = lerp(bx, word.pin[0], t); bz = lerp(bz, word.pin[1], t); }

      // radar intro: the line sweeps once round the pin; each building rises as it passes
      uni.sweep[3] = 0;
      let trafficK = 1;
      if (sweepT >= 0) {
        if (!sweepC) sweepC = [bx, bz];
        const a = (time - sweepT) * OMEGA;
        if (a > TAU + OMEGA * 1.5) sweepT = -1;
        else { uni.sweep[0] = sweepC[0]; uni.sweep[1] = sweepC[1]; uni.sweep[2] = a; uni.sweep[3] = 1; trafficK = clamp((a - TAU) / OMEGA / 0.6, 0, 1); }
      }

      // sonar ripple from a tap
      uni.son[3] = 0;
      if (sonar.t >= 0) {
        const u = (time - sonar.t) / 1.9;
        if (u >= 1 || u < 0) sonar.t = -1;
        else {
          const away = clamp(1.5 - Math.abs(camZ - sonar.cz) / (6 * Math.max(1, camY / 9)), 0, 1); // fades if the camera travels far from it
          uni.son[0] = sonar.x; uni.son[1] = sonar.z; uni.son[2] = sonar.R * (1 - Math.pow(1 - u, 3)); uni.son[3] = Math.pow(1 - u, 1.3) * away;
          if (away <= 0) sonar.t = -1;
        }
      }

      // the window of cells: wider while the camera is high above the map
      const bi = Math.round(camX), bj = Math.floor(camZ);
      let rx = RX, zb = ZB, zf = ZF;
      if (e < 0.5) {
        const k = camY / Fe, q4 = (v) => Math.ceil(v / 4) * 4;
        rx = Math.min(RXM, Math.max(RX, q4((W / 2) * k + 2))); zb = Math.min(ZM, Math.max(ZB, q4((H / 2) * k + 2))); zf = Math.min(ZM, Math.max(ZF, zb));
      }
      const key = bi + ',' + bj + ',' + rx + ',' + zb + ',' + zf;
      if (key !== wKey) { wKey = key; rebuild(bi, bj, rx, zb, zf); }
      const depthOf = (x, y, z) => -(y - camY) * sn + (z - camZ) * cs;

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cv.width, cv.height);
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); // the last pass of the previous frame left depth writes off, which also blocks the clear

      // sky, haze and street grid in one full-screen pass
      depth(false, false); blend(null);
      use(P.sky); gl.bindVertexArray(skyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (uni.haze && hz > 30 && e > 0) {
        const u = use(P.stars); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uE, e);
        blend('alpha'); gl.bindVertexArray(starVao); gl.drawArrays(gl.POINTS, 0, 70);
      }

      // buildings (opaque, write depth), then their outlines
      depth(true, true); gl.depthFunc(gl.LEQUAL); blend(null);
      { const u = use(P.fill); gl.uniform1f(u.uWin, clamp((e - 0.35) / 0.45, 0, 1)); }
      const nDraw = climb > 0.98 && uni.son[3] <= 0 ? nLetters : nBox; // at the top of the climb the faded city is skipped, unless a wave lights it
      gl.bindVertexArray(fillVao); gl.drawElementsInstanced(gl.TRIANGLES, 30, gl.UNSIGNED_SHORT, 0, nDraw);
      depth(true, false); blend('alpha');
      { const u = use(P.edge); gl.uniform1f(u.uFog, 1); gl.uniform1f(u.uK, 1); }
      if (nDraw === nBox) { gl.bindVertexArray(edgeVao); gl.drawElementsInstanced(gl.TRIANGLES, 72, gl.UNSIGNED_SHORT, 0, nBox); }

      // traffic (longer trails in a hyperlapse), then the beacon (additive, like the 2D 'lighter' pass)
      let n = 0;
      const pushSeg = (a, b, c, a0, a1, w, mode) => segData.set([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], a0, a1, w[0], w[1], w[2], mode, 0], 16 * n++);
      const trail = 0.9 * (1 + 5 * hyper);
      for (const s of signals) {
        s.pos += s.v * dt;
        if (trafficK <= 0) continue;
        let a, b;
        if (s.along === 'z') {
          const rel = mod(s.pos - camZ + ZB, PZ) - ZB, z = camZ + rel;
          if (rel > PZ - ZB - 1) continue;
          a = [bi + s.line, 0.02, z]; b = [bi + s.line, 0.02, z - Math.sign(s.v) * trail];
        } else {
          const zl = bj + mod(s.line * 3 - bj + ZB, PZ) - ZB, x = bi + mod(s.pos, PXW) - PXW / 2;
          a = [x, 0.02, zl]; b = [x - Math.sign(s.v) * trail, 0.02, zl];
        }
        pushSeg(a, b, s.c, trafficK * (1 - 0.6 * climb), 0, [0.035, 1.2, 7], 1);
      }
      const nTraffic = n;
      n = BEACON;
      if (e > 0.02) {
        pushSeg([bx, 0, bz], [bx, 7 * e, bz], ACC[1], 0.9 * 0.24, 0, [0.22, 4, 60], 2); // soft glow
        pushSeg([bx, 0, bz], [bx, 7 * e, bz], ACC[1], 0.9, 0, [0.03, 1.5, 8], 0);       // core
      }
      pushSeg([bx, 0, bz], [bx, 0, bz], ACC[1], 1, 1, [0.54, 30, 156], 3);              // glow where it meets the street
      const nBeacon = n - BEACON;
      gl.bindBuffer(gl.ARRAY_BUFFER, segBuf);
      if (nTraffic) gl.bufferSubData(gl.ARRAY_BUFFER, 0, segData, 0, nTraffic * 16);
      gl.bufferSubData(gl.ARRAY_BUFFER, BEACON * 64, segData, BEACON * 16, nBeacon * 16);
      if (nTraffic) {
        const u = use(P.seg); gl.uniform1f(u.uFog, 0); gl.uniform1f(u.uK, 1);
        gl.bindVertexArray(segVao); gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, nTraffic);
      }

      // shop labels: once the camera is down among them, or when a sonar ripple reaches them
      const son = uni.son;
      if (labTex && (e > 0.3 || son[3] > 0 || waveNames.size)) {
        let m = 0;
        const fade = clamp((e - 0.3) * 3, 0, 1);
        // the wave names the shops it is passing: a name fades in as the ring reaches its shop and out soon after, so a band
        // of names travels outward with the ring. Never two on top of one another, at most 12 at once, every name eased
        const want = new Map(), placed = [];
        const screen = (s) => { const d = depthOf(s[0], s[2], s[1]); return d < NEAR + 0.05 ? null : [(s[0] - camX) * Fe / d, (-(s[2] - camY) * cs - (s[1] - camZ) * sn) * Fe / d]; };
        const free = (p) => !placed.some(([x, y]) => Math.abs(x - p[0]) < 92 && Math.abs(y - p[1]) < 24);
        for (const s of shops) { const v = waveNames.get(s[0] * 65536 + s[1]); if (v > 0.25) { const p = screen(s); if (p) placed.push(p); } } // names already up keep their place
        if (son[3] > 0) {
          const band = Math.max(1.6, son[2] * 0.14), cand = [];
          for (const s of shops) { const passed = son[2] - Math.hypot(s[0] - son[0], s[1] - son[1]); if (passed > 0 && passed < band * 1.6 && depthOf(s[0], 0, s[1]) > 1.2) cand.push([passed, s]); }
          cand.sort((p, q) => q[0] - p[0]); // nearest the tap first, so the choice is stable from frame to frame
          for (const [passed, s] of cand) {
            if (want.size >= 12) break;
            const key = s[0] * 65536 + s[1], up = (waveNames.get(key) || 0) > 0.25, p = up || screen(s);
            if (!p || (!up && !free(p))) continue;
            if (!up) placed.push(p);
            want.set(key, clamp(passed / 0.6, 0, 1) * clamp(1 - (passed - band) / (band * 0.6), 0, 1) * Math.min(1, son[3] * 1.6));
          }
        }
        for (const s of shops) {
          const key = s[0] * 65536 + s[1], v = waveNames.get(key) || 0, t = want.get(key) || 0;
          if (!v && !t) continue;
          const nv = v + (t - v) * Math.min(1, dt * 9);
          if (nv < 0.01 && !t) waveNames.delete(key); else waveNames.set(key, nv);
        }
        for (const shop of shops) {
          const [cx, cz, h, col, li] = shop;
          if (m >= MAXL) break;
          const d = depthOf(cx, 0, cz);
          if (d < 1.2) continue;
          let a = 0;
          if (e > 0.3 && d <= 14) a = fade * clamp((far - d) / (far * 0.55), 0, 1) * clamp((14 - d) / 4, 0, 1) * clamp((d - 1.2) / 0.6, 0, 1);
          a = Math.max(a, waveNames.get(cx * 65536 + cz) || 0);
          if (a < 0.01) continue;
          const dt2 = depthOf(cx, h + 0.22, cz);
          if (dt2 < NEAR + 0.05) continue;
          const L = labInfo[li], c = ACC[col];
          labData.set([cx, h + 0.22, cz, clamp(58 / dt2, 10, 18), L[0], L[1], L[2], L[3], L[4], L[5], L[6], a, c[0], c[1], c[2], 0], 16 * m++);
        }
        if (m) {
          gl.bindBuffer(gl.ARRAY_BUFFER, labBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, labData, 0, m * 16);
          const u = use(P.label); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, labTex); gl.uniform1i(u.uTex, 0);
          gl.bindVertexArray(labVao); gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, m);
        }
      }

      // the beacon is the page's 'you are here', so it never disappears: on the map it sits on top like a map pin;
      // at street level the parts behind towers show as a faint ghost (an objective marker), the rest at full strength
      blend('add');
      const rs = lerp(1, Math.max(1, (camY / 9) * 0.55), climb), rad = [], alp = [];
      for (let r = 0; r < 3; r++) { const t = frac(time * 0.28 + r / 3); rad.push(t * 3 * rs); alp.push((1 - t) * 0.6 * (1 - 0.5 * climb)); }
      const xray = lerp(1, 0.3, clamp((e - 0.35) / 0.4, 0, 1));
      for (const [test, k] of [[true, 1 - xray], [false, xray]]) {
        if (k < 0.01) continue;
        depth(test, false);
        let u = use(P.ring); gl.uniform1f(u.uK, k);
        gl.uniform3f(u.uB, bx, 0, bz); gl.uniform1f(u.uR, 3.3 * rs); gl.uniform3fv(u.uRad, rad); gl.uniform3fv(u.uAlp, alp);
        gl.bindVertexArray(ringVao); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        u = use(P.seg); gl.uniform1f(u.uFog, 0); gl.uniform1f(u.uK, k);
        gl.bindVertexArray(beaconVao); gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, nBeacon);
      }

      // taps / clicks also send out a ring at the finger (screen space, no roll)
      let k = 0;
      for (let q = pings.length - 1; q >= 0; q--) { const p = pings[q]; p.t += dt * 1.3; if (p.t >= 1) pings.splice(q, 1); }
      for (const p of pings) pingData.set([p.x, p.y, p.t], 3 * k++);
      if (k) {
        depth(false, false);
        gl.bindBuffer(gl.ARRAY_BUFFER, pingBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pingData, 0, k * 3);
        use(P.ping); gl.bindVertexArray(pingVao); gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, k);
      }
      gl.bindVertexArray(null);
    }

    // a tap: a ring at the finger, and if the finger is over the street, a sonar ripple from that spot in the city
    function ping(x, y) {
      if (pings.length < 6) pings.push({ x, y, t: 0 });
      const k2 = uni.rc * uni.rc + uni.rs * uni.rs || 1, ux = x - W / 2, uy = H / 2 - y;
      const vx = (ux * uni.rc - uy * uni.rs) / k2, vy = (ux * uni.rs + uy * uni.rc) / k2;
      // every tap starts a wave. A tap that misses the street (the sky, or road beyond the fog) starts it at the furthest
      // visible point of street in that direction
      const r = (vx - tx) / Fe, q = (vy + ty) / Fe, dy = q * cs - sn, dz = q * sn + cs;
      const reach = uni.far * 0.8, flat = Math.hypot(r, dz) || 1;
      let gx, gz, t;
      if (dy < -0.02 && camY / -dy <= reach) { t = camY / -dy; gx = camX + t * r; gz = camZ + t * dz; }
      else { t = Math.min(reach, Math.max(4, camY * 1.2)); gx = camX + (t * r) / flat; gz = camZ + (t * dz) / flat; }
      Object.assign(sonar, { x: gx, z: gz, t: nowT, R: clamp(t * 1.6, 10, 44), cz: camZ });
    }

    resize();
    addEventListener('resize', () => { resize(); if (opts.reduce) render(0, 0); });
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      addEventListener('pointermove', (ev) => { px = 0.5 - ev.clientX / innerWidth; py = 0.5 - ev.clientY / innerHeight; }, { passive: true });
    }
    render(0, 0);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw new Error('webgl city failed its first frame');
    const stats = () => ({ nBox, wKey, sonar: sonar.t >= 0 ? [+sonar.x.toFixed(1), +sonar.z.toFixed(1)] : null, first: Array.from(boxData.slice(0, 16)) });
    return Object.assign(st, { render, ping, stats, intro: () => { if (!opts.reduce) { sweepT = nowT; sweepC = null; } }, gl });
  }

  /* ---------- pick the renderer; fall back to the 2D city on any WebGL trouble ---------- */
  window.createCity = function (cv, opts) {
    const api = { dive: 0, vel: 0, active: true, alt: 900, tilt: 90, fin: 0, nameRect: null, engine: 'classic' };
    let impl = null;
    const toClassic = () => {
      const fresh = cv.cloneNode(false); cv.replaceWith(fresh); cv = fresh; // a canvas that had a WebGL context cannot draw 2D
      impl = classic(fresh, opts); api.engine = 'classic';
      document.documentElement.classList.remove('name-sky'); // the 2D city does not spell the name: the footer shows it again
    };
    // ?city=classic forces the 2D city; ?city=gl forces WebGL at full resolution, even on a software renderer (for testing)
    const pick = (location.search.match(/[?&]city=(classic|gl)(&|$)/) || [])[1];
    if (pick === 'classic') impl = classic(cv, opts);
    else {
      try { impl = createCityGL(cv, opts, pick === 'gl'); if (!impl) api.fallback = 'no WebGL2'; } catch (err) { impl = null; api.fallback = String(err && err.message || err); }
      if (impl) {
        api.engine = 'webgl';
        cv.addEventListener('webglcontextlost', () => { if (api.engine === 'webgl') toClassic(); });
      } else toClassic();
    }
    api.render = (t, dt) => {
      impl.dive = api.dive; impl.vel = api.vel; impl.active = api.active; impl.fin = api.fin; impl.nameRect = api.nameRect;
      try { impl.render(t, dt); } catch (err) { if (api.engine !== 'webgl') throw err; api.fallback = String(err && err.message || err); toClassic(); impl.render(t, dt); }
      api.alt = impl.alt; api.tilt = impl.tilt;
    };
    api.ping = (x, y) => impl.ping(x, y);
    api.intro = () => { if (impl.intro) impl.intro(); };
    api.stats = () => (impl.stats ? impl.stats() : null);
    const mark = () => document.documentElement.classList.toggle('name-sky', api.engine === 'webgl' && !opts.reduce);
    mark();
    window.__city = api; // for debugging: __city.engine, __city.fallback
    return api;
  };
})();

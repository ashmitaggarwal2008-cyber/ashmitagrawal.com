#!/usr/bin/env node
/* Quality gate. Run after every change:  node check.mjs
   1. content/site.json is valid and index.html is up to date with it
   2. SEO basics (one h1, title/description length, canonical, structured data, image alt text)
   3. If Playwright is installed: loads the page on desktop and phone, fails on console errors or sideways
      overflow, and saves screenshots to .check/ so you can LOOK at the result before committing. */
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const problems = [];
const bad = (m) => problems.push(m);

try { execFileSync(process.execPath, [join(root, 'build.mjs'), '--check'], { stdio: 'pipe' }); }
catch (e) { bad((e.stderr || e.stdout || e.message).toString().trim()); }

const html = readFileSync(join(root, 'index.html'), 'utf8');
const count = (re) => (html.match(re) || []).length;
if (count(/<h1[\s>]/g) !== 1) bad(`expected exactly one <h1>, found ${count(/<h1[\s>]/g)}`);
const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
if (title.length < 20 || title.length > 65) bad(`<title> is ${title.length} characters; keep it between 20 and 65`);
const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
if (desc.length < 70 || desc.length > 170) bad(`meta description is ${desc.length} characters; keep it between 70 and 170`);
if (!/<link rel="canonical" href="https:\/\/[^"]+\/">/.test(html)) bad('missing canonical link');
try {
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const types = ld['@graph'].map((x) => x['@type']);
  for (const t of ['Person', 'WebSite', 'ProfilePage', 'FAQPage']) if (!types.includes(t)) bad(`structured data is missing ${t}`);
} catch { bad('structured data (JSON-LD) does not parse'); }
for (const img of html.match(/<img\b[^>]*>/g) || []) if (!/\balt="[^"]+"/.test(img)) bad(`image without alt text: ${img}`);
for (const f of ['assets/og-image.png', 'assets/favicon.svg', 'sitemap.xml', 'robots.txt', 'site.webmanifest']) if (!existsSync(join(root, f))) bad(`missing ${f}`);

/* ---------- browser pass (optional) ---------- */
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { console.log('Playwright not installed: skipped the browser pass (static checks still ran).'); }
if (chromium) {
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
  const server = createServer((req, res) => {
    let p = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^([/\\]|\.\.)+/, '');
    let file = join(root, p || 'index.html');
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const out = join(root, '.check'); mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, viewport, shots] of [['desktop', { width: 1440, height: 900 }, 14], ['phone', { width: 390, height: 844 }, 14], ['small-phone', { width: 360, height: 640 }, 10]]) {
    const page = await browser.newPage({ viewport });
    page.on('console', (m) => { if (m.type() === 'error') bad(`${name}: console error: ${m.text()}`); });
    page.on('pageerror', (e) => bad(`${name}: script error: ${e.message}`));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(3500);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let i = 0; i < shots; i++) {
      const y = Math.round((i * (height - viewport.height)) / (shots - 1));
      await page.evaluate(async (to) => { const from = scrollY; for (let k = 1; k <= 10; k++) { scrollTo(0, from + ((to - from) * k) / 10); await new Promise((r) => setTimeout(r, 50)); } }, y);
      await page.waitForTimeout(1100);
      await page.screenshot({ path: join(out, `${name}-${String(i).padStart(2, '0')}.png`) });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 1) bad(`${name}: page scrolls sideways by ${over}px at scroll position ${y}`);
    }
    await page.close();
  }
  // reduced motion: all text must be visible without any animation
  const rm = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await rm.goto(url, { waitUntil: 'load' }); await rm.waitForTimeout(800);
  const hidden = await rm.evaluate(() => [...document.querySelectorAll('main h1, main h2, main h3, main p')].filter((el) => {
    if (el.closest('[aria-hidden="true"], details:not([open])')) return false; // decorative or deliberately collapsed
    const s = getComputedStyle(el); return s.visibility === 'hidden' || +s.opacity < 0.9 || el.getBoundingClientRect().height === 0;
  }).length);
  if (hidden) bad(`reduced motion: ${hidden} text elements are hidden; content must not depend on animation`);
  await rm.screenshot({ path: join(out, 'reduced-motion.png'), fullPage: true });
  await browser.close(); server.close();
  console.log(`Screenshots saved to ${out}. Open a few and check them by eye.`);
}

if (problems.length) { console.error('\nFAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('All checks passed.');

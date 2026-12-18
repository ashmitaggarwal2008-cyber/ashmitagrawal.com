#!/usr/bin/env node
/* Builds index.html, sitemap.xml, robots.txt and site.webmanifest from content/site.json.
   No dependencies.   node build.mjs            write the files
                      node build.mjs --check    exit 1 if the files on disk are stale
                      node build.mjs --preview out.html   single-file copy (CSS + fonts inlined) for a phone preview */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const c = JSON.parse(readFileSync(join(root, 'content/site.json'), 'utf8'));

const COLORS = ['lime', 'blue', 'coral', 'paper'];
const ARTS = ['radar', 'rows', 'bars', 'orbit', 'open'];

/* ---------- validation: fail loudly with a fixable message ---------- */
const fail = (m) => { console.error('content/site.json: ' + m); process.exit(1); };
const need = (o, keys, where) => keys.forEach((k) => { if (o[k] === undefined || o[k] === '') fail(`${where} is missing "${k}"`); });
need(c.site, ['url', 'name', 'firstName', 'lastName', 'role', 'title', 'description', 'email'], 'site');
if (c.site.url.endsWith('/')) fail('site.url must not end with a slash');
c.projects.forEach((p, i) => {
  need(p, ['title', 'kind', 'description', 'color', 'art'], `projects[${i}]`);
  if (!COLORS.includes(p.color)) fail(`projects[${i}].color must be one of ${COLORS.join(', ')}`);
  if (!p.image && !ARTS.includes(p.art)) fail(`projects[${i}].art must be one of ${ARTS.join(', ')}`);
  if (p.image && !existsSync(join(root, p.image))) fail(`projects[${i}].image "${p.image}" does not exist`);
  if (p.image && !p.imageAlt) fail(`projects[${i}] has an image but no "imageAlt"`);
});
c.journey.forEach((s, i) => need(s, ['when', 'title', 'text'], `journey[${i}]`));
c.record.experience.forEach((s, i) => need(s, ['role', 'org', 'when', 'text'], `record.experience[${i}]`));
c.record.education.forEach((s, i) => need(s, ['title', 'when', 'text'], `record.education[${i}]`));
c.demo.steps.forEach((s, i) => need(s, ['title', 'text'], `demo.steps[${i}]`));
c.demo.steps.forEach((x, i) => { if (typeof x.at !== 'number') fail(`demo.steps[${i}] needs "at": the second in the demo recording where this step starts`); });
const framesFile = join(root, 'assets/demo/frames.json');
if (!existsSync(framesFile)) fail('assets/demo/frames.json is missing. Create the demo frames with tools/demo-frames.py (see "Findable demo" in CLAUDE.md)');
const demoFrames = JSON.parse(readFileSync(framesFile, 'utf8')); // { fps, width, height, map: which image to show at each moment }
for (let k = 1; k <= Math.max(...demoFrames.map) + 1; k++) if (!existsSync(join(root, `assets/demo/f${String(k).padStart(3, '0')}.webp`))) fail(`assets/demo is missing frame ${k}. Run tools/demo-frames.py again`);
if (c.demo.steps.some((x) => x.at * demoFrames.fps >= demoFrames.map.length)) fail('a demo step starts after the end of the recording: check the "at" values in demo.steps');
if (JSON.stringify(c).includes('Truvoca')) fail('the product is called Findable; remove "Truvoca"');
// Other spellings are allowed only in site.alternateNames (structured data),
// which exists so misspelled searches still find him.
if (/Aggarwal(?!2008@)|Agarwal|Aggrawal/.test(JSON.stringify({ ...c, site: { ...c.site, alternateNames: [] } }))) fail('the surname is spelled "Agrawal" (other spellings only in site.alternateNames and the email address)');
c.services.forEach((s, i) => need(s, ['title', 'text'], `services[${i}]`));
c.faq.forEach((s, i) => need(s, ['q', 'a'], `faq[${i}]`));

/* ---------- helpers ---------- */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>'); // *word* becomes highlighted
const plain = (s) => String(s).replace(/\*/g, '');
const ext = (url) => (/^https?:/.test(url) ? ' target="_blank" rel="noopener"' : '');
const s = c.site, U = s.url;
let sectionNo = 0;
const eyebrow = (label) => `<p class="eyebrow mono" data-reveal>${String(++sectionNo).padStart(2, '0')} — ${esc(label)}</p>`;
const pinIcon = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z" fill="currentColor"/><circle cx="12" cy="9" r="2.6" fill="#0a0b10"/></svg>';

/* ---------- structured data ---------- */
const jsonld = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "ProfilePage",
      "@id": "https://ashmitagrawal.com/#profilepage",
      "url": "https://ashmitagrawal.com",
      "name": "Ashmit Agrawal — Founder of Findable",
      "mainEntity": {
        "@id": "https://ashmitagrawal.com/#person"
      }
    },
    {
      "@type": "Person",
      "@id": "https://ashmitagrawal.com/#person",
      "name": "Ashmit Agrawal",
      "url": "https://ashmitagrawal.com",
      "image": "https://ashmitagrawal.com/assets/ashmit-agrawal-photo.jpg",
      "jobTitle": "Founder",
      "description": "Ashmit Agrawal is an entrepreneur and product builder based in Delhi, India, and the founder of Findable (findable.in), a B2B SaaS platform that helps local businesses collect genuine Google reviews.",
      "disambiguatingDescription": "Founder of Findable (findable.in), based in New Delhi, India",
      "worksFor": [
        {
          "@id": "https://www.findable.in/#organization"
        },
        {
          "@type": "Organization",
          "name": "Divergent Classes",
          "url": "https://www.divergentclasses.com"
        }
      ],
      "affiliation": {
        "@type": "CollegeOrUniversity",
        "name": "Sri Aurobindo College, University of Delhi"
      },
      "address": {
        "@type": "PostalAddress",
        "addressLocality": "New Delhi",
        "addressRegion": "Delhi",
        "addressCountry": "IN"
      },
      "knowsAbout": [
        "B2B SaaS",
        "Local SEO",
        "Product Development",
        "Growth Marketing",
        "Performance Marketing"
      ],
      "sameAs": [
        "https://www.crunchbase.com/person/ashmit-agrawal-9475",
        "https://wellfound.com/u/ashmit-agrawal",
        "https://www.producthunt.com/@ashmit_agrawal",
        "https://peerlist.io/ashmitagrawal",
        "https://www.linkedin.com/in/ashmit1807/",
        "https://www.instagram.com/ashmit_agrawal_18",
        "https://github.com/ashmitaggarwal2008-cyber"
      ]
    },
    {
      "@type": "Organization",
      "@id": "https://www.findable.in/#organization",
      "name": "Findable",
      "url": "https://www.findable.in",
      "founder": {
        "@id": "https://ashmitagrawal.com/#person"
      }
    }
  ]
};

/* Merge back the fields the pasted graph does not carry, reusing its @ids and URL form so nothing conflicts. */
{
  const g = jsonld['@graph'], person = g.find((n) => n['@type'] === 'Person'), org = g.find((n) => n['@type'] === 'Organization'), page = g.find((n) => n['@type'] === 'ProfilePage');
  const base = person.url, personId = person['@id'];
  Object.assign(person, { givenName: s.firstName, familyName: s.lastName, email: `mailto:${s.email}`, ...(s.alternateNames?.length ? { alternateName: s.alternateNames } : {}) });
  { const seen = new Set(); person.knowsAbout = [...person.knowsAbout, ...(s.knowsAbout || [])].filter((k) => !seen.has(k.toLowerCase()) && seen.add(k.toLowerCase())); }
  { const seen = new Set(person.sameAs.map((u) => u.replace(/\/$/, ''))); person.sameAs.push(...c.socials.map((x) => x.url).filter((u) => !seen.has(u.replace(/\/$/, '')))); }
  if (s.companyLogo) org.logo = `${base}/${s.companyLogo}`;
  if (s.companySameAs?.length) org.sameAs = s.companySameAs;
  page.isPartOf = { '@id': `${base}/#website` }; page.about = { '@id': personId };
  g.push(
    ...(s.company && s.companyUrl ? [{ '@type': 'SoftwareApplication', '@id': `${base}/#product`, name: s.company, url: org.url, applicationCategory: 'BusinessApplication', operatingSystem: 'Web',
      description: c.demo.intro, creator: { '@id': personId }, publisher: { '@id': org['@id'] } }] : []),
    { '@type': 'WebSite', '@id': `${base}/#website`, url: base, name: s.name, inLanguage: 'en', publisher: { '@id': personId } },
    { '@type': 'FAQPage', '@id': `${base}/#faq`, mainEntity: c.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  );
}

/* ---------- sections ---------- */
const head = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.title)}</title>
<meta name="description" content="${esc(s.description)}">
<meta name="author" content="${esc(s.name)}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta name="theme-color" content="#0a0b10">
<link rel="canonical" href="${U}/">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="${esc(s.name)}">
<meta property="og:locale" content="en_IN">
<meta property="og:title" content="${esc(s.title)}">
<meta property="og:description" content="${esc(s.shareLine || s.description)}">
<meta property="og:url" content="${U}/">
<meta property="og:image" content="${U}/assets/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(s.name)} — ${esc(s.role)}">
<meta property="profile:first_name" content="${esc(s.firstName)}">
<meta property="profile:last_name" content="${esc(s.lastName)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(s.title)}">
<meta name="twitter:description" content="${esc(s.shareLine || s.description)}">
<meta name="twitter:image" content="${U}/assets/og-image.png">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
<link rel="manifest" href="site.webmanifest">
<link rel="preload" href="fonts/unbounded-latin-900-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/space-grotesk-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>`;

const chrome = `<a class="skip" href="#main">Skip to content</a>
<div class="loader" aria-hidden="true">
  <div class="loader__tiles"></div>
  <div class="loader__core">
    <div class="loader__radar"><i></i><i></i><i></i><b></b></div>
    <p class="loader__txt mono">LOCATING <span class="loader__n">000</span>%</p>
  </div>
</div>
<canvas class="city" aria-hidden="true"></canvas>
<div class="grain" aria-hidden="true"></div>
<div class="progress" aria-hidden="true"><i></i></div>
<div class="hint mono" aria-hidden="true"><span></span><i>↓</i></div>
<div class="cursor" aria-hidden="true"><i></i><span class="mono"></span></div>
<header class="nav">
  <a class="nav__logo" href="#top" aria-label="${esc(s.name)} — home">${pinIcon}<span>${esc(s.firstName.toUpperCase())}</span></a>
  <nav aria-label="Primary"><ul class="nav__links">
    <li><a href="#about">About</a></li><li><a href="#findable">Findable</a></li><li><a href="#work">Work</a></li><li><a href="#journey">Journey</a></li><li><a href="#record">Experience</a></li>
  </ul></nav>
  <button class="snd mono" type="button" aria-pressed="false" aria-label="Sound effects">SOUND <b>OFF</b></button>
  <a class="btn btn--sm magnetic" href="#contact"><span class="dot"></span>Available</a>
</header>`;

const hero = `<section class="hero see-through" id="top">
  <div class="hero__body">
    <div class="hero__search" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
      <span class="hero__query mono">${esc(c.hero.query)}</span><span class="hero__caret"></span>
      <span class="hero__rank mono">#1 RESULT</span>
    </div>
  </div>
  <h1 class="hero__title"><span class="line">${esc(s.firstName)}</span> <span class="line line--accent">${esc(s.lastName)}</span></h1>
  <div class="hero__body">
    <p class="hero__sub">${rich(c.hero.tagline)}</p>
    <div class="hero__cta">
      <a class="btn btn--lime magnetic" href="#work">See the work <span aria-hidden="true">↗</span></a>
      <a class="btn btn--ghost magnetic" href="#contact">Get in touch</a>
    </div>
    <ul class="hero__meta mono" aria-label="Quick facts">
      ${c.hero.meta.map(([k, v]) => `<li><b>${esc(k)}</b> ${esc(v)}</li>`).join('\n      ')}
    </ul>
  </div>
  <p class="hero__dive"><span>${rich(c.hero.dive)}</span></p>
  <dl class="hud mono" aria-hidden="true">
    <div><dt>ALT</dt><dd data-hud="alt">900 M</dd></div>
    <div><dt>TILT</dt><dd data-hud="tilt">90°</dd></div>
    <div><dt>SCROLL</dt><dd>TO ZOOM IN ↓</dd></div>
  </dl>
</section>`;

const bandText = (c.band.join(' ✦ ') + ' ✦ ').repeat(3);
const bands = `<div class="bands see-through" aria-hidden="true">
  <div class="band band--b"><div class="band__row" data-dir="1"><span>${esc(bandText)}</span></div></div>
  <div class="band band--a"><div class="band__row" data-dir="-1"><span>${esc(bandText)}</span></div></div>
</div>`;

const about = `<section class="about" id="about" data-portal>
  <div class="about__grid">
    <figure class="shot">
      <canvas class="shot__fx" aria-hidden="true"></canvas>
      <div class="shot__frame">
        <img src="${esc(s.photo)}" srcset="${esc(s.photo.replace('.webp', '-400.webp'))} 400w, ${esc(s.photo)} 800w" sizes="(max-width: 860px) 70vw, 420px" width="800" height="960" alt="Portrait of ${esc(s.name)}, founder of ${esc(s.company)}" loading="lazy" decoding="async">
        <i class="shot__scan" aria-hidden="true"></i>
      </div>
      <figcaption class="mono"><span>◉ ${esc(c.about.label)}</span><span>${esc(s.name.toUpperCase())} · ${esc(s.location.toUpperCase())}</span></figcaption>
    </figure>
    <div class="about__copy">
      ${eyebrow('ABOUT')}
      <h2 class="about__heading" data-split>${esc(c.about.heading)}</h2>
      ${c.about.bio.map((p) => `<p class="about__bio" data-reveal>${rich(p)}</p>`).join('\n      ')}
      <ul class="stats">
        ${c.about.stats.map((x) => `<li><span class="stats__n" data-count="${x.value}"${x.prefix ? ` data-prefix="${esc(x.prefix)}"` : ''}${x.suffix ? ` data-suffix="${esc(x.suffix)}"` : ''}>${esc((x.prefix || '') + x.value + (x.suffix || ''))}</span><span class="stats__l">${esc(x.label)}</span></li>`).join('\n        ')}
      </ul>
    </div>
  </div>
</section>`;

const story = `<section class="story" id="story" data-hint="${esc(c.hints.story)}">
  <div class="story__inner">
    ${eyebrow(c.story.label)}
    <div class="sticker" aria-hidden="true"><b>${esc(c.story.sticker[0])}</b><span>${esc(c.story.sticker[1])}</span><i>NOT OK</i></div>
    <div class="story__lines">
      ${c.story.lines.map((l) => `<p class="story__line">${rich(l)}</p>`).join('\n      ')}
    </div>
  </div>
</section>`;

const d = c.demo;
const demo = `<section class="demo" id="findable" data-hint="${esc(c.hints.demo)}">
  <div class="demo__head">
    ${eyebrow(d.label)}
    <h2 class="h2 h2--sm" data-split>${esc(d.heading)}</h2>
    <p class="demo__intro">${rich(d.intro)}</p>
  </div>
  <div class="demo__stage" data-hint="${esc(c.hints.demo)}">
    <div class="demo__side">
      <ol class="demo__steps">
        ${d.steps.map((x, i) => `<li class="demo__step" data-at="${x.at}"><span class="mono">${String(i + 1).padStart(2, '0')}</span><div><h3>${esc(x.title)}</h3><p>${rich(x.text)}</p></div></li>`).join('\n        ')}
      </ol>
      <div class="demo__bar" aria-hidden="true"><i></i></div>
    </div>
    <div class="demo__device">
      <div class="phone" data-fps="${demoFrames.fps}" data-map="${demoFrames.map.join(',')}" data-src="assets/demo/f">
        <img class="phone__screen" src="${esc(d.poster)}" alt="${esc(d.videoAlt)}" width="${demoFrames.width}" height="${demoFrames.height}" loading="lazy" decoding="async">
        <canvas class="phone__canvas" width="${demoFrames.width}" height="${demoFrames.height}" aria-hidden="true"></canvas>
        <i class="phone__cam" aria-hidden="true"></i>
      </div>
    </div>
  </div>
  <p class="demo__cta"><a class="btn btn--ink magnetic" href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.cta)} <span aria-hidden="true">↗</span></a><span class="demo__note">${esc(d.note)}</span></p>
</section>`;

const card = (p, i) => `<li class="card card--${p.color}${p.open ? ' card--open' : ''}">
        <article>
          <header class="card__top mono"><span>RESULT #${i + 1}</span><span>${esc(p.kind)}</span></header>
          ${p.image
    ? `<div class="card__art card__art--img${p.imageFit === 'contain' ? ' card__art--contain' : ''}"><img src="${esc(p.image)}" alt="${esc(p.imageAlt)}" loading="lazy" decoding="async"></div>`
    : `<div class="card__art art--${p.art}" aria-hidden="true"><i></i><i></i><i></i><b></b></div>`}
          <div class="card__body">
            <h3 class="card__title">${esc(p.title)}</h3>
            <p class="card__desc">${rich(p.description)}</p>
            ${p.tags && p.tags.length ? `<ul class="tags mono">${p.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
            ${p.url ? `<a class="btn btn--lime btn--sm" href="${esc(p.url)}"${ext(p.url)}>${esc(p.cta || 'Visit')} ↗</a>` : ''}
          </div>
        </article>
      </li>`;

const work = `<section class="work" id="work" data-hint="${esc(c.hints.work)}">
  <div class="work__head">
    <div>${eyebrow('SELECTED WORK')}<h2 class="h2" data-split>Top results</h2></div>
    <p class="work__count mono" aria-hidden="true"><b>01</b> / ${String(c.projects.length).padStart(2, '0')}<span class="cue">Scroll <i>↓</i></span></p>
  </div>
  <div class="work__viewport"><ul class="deck">
      ${c.projects.map(card).join('\n      ')}
  </ul></div>
  <div class="work__bar" aria-hidden="true"><i></i></div>
</section>`;

const shoutText = (esc(c.shout) + ' ◉ ').repeat(8);
const shout = `<div class="shout see-through" aria-hidden="true"><p data-dir="-1">${shoutText}</p><p data-dir="1">${shoutText}</p></div>`;

const journey = `<section class="journey" id="journey" data-portal>
  <div class="journey__head">${eyebrow('THE ROUTE SO FAR')}<h2 class="h2" data-split>My journey</h2></div>
  <div class="route">
    <svg class="route__svg" aria-hidden="true"><path class="route__bg"/><path class="route__line"/></svg>
    <div class="route__car" aria-hidden="true"><i></i></div>
    <ol class="route__stops">
      ${c.journey.map((x) => `<li class="stop${x.next ? ' stop--next' : ''}"><span class="stop__pin" aria-hidden="true"></span>
        <div class="stop__card"><p class="stop__when mono">${esc(x.when)}</p><h3>${esc(x.title)}</h3><p>${rich(x.text)}</p></div></li>`).join('\n      ')}
    </ol>
  </div>
</section>`;

const r = c.record;
const nn = (i) => String(i + 1).padStart(2, '0');
const record = `<section class="record" id="record">
  <div class="record__stage" data-hint="${esc(c.hints.record)}"><div class="record__world">
    <div class="lane lane--exp">
      <div class="lane__intro">
        ${eyebrow(r.label)}
        <h2 class="h2 h2--sm" data-split>${esc(r.heading)}</h2>
        <h3 class="lane__title">Experience <i aria-hidden="true">→</i></h3>
        <p class="lane__meta mono">${nn(r.experience.length - 1)} roles · newest first<span class="cue"> · scroll <i>↓</i></span></p>
      </div>
      <span class="lane__ghost" aria-hidden="true">${'Experience · '.repeat(8)}</span>
      <ol class="rows">
        ${r.experience.map((x, i) => `<li class="row"><span class="row__n" aria-hidden="true">${nn(i)}</span><p class="row__when mono">${esc(x.when)}</p><h4>${esc(x.role)}</h4><p class="row__org">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.org)} ↗</a>` : esc(x.org)}</p><p class="row__text">${rich(x.text)}</p></li>`).join('\n        ')}
      </ol>
    </div>
    <div class="lane lane--edu">
      <div class="lane__intro">
        <h3 class="lane__title"><i aria-hidden="true">←</i> Education</h3>
        <p class="lane__meta mono">${nn(r.education.length - 1)} entries · newest first<span class="cue"> · scroll <i>↓</i></span></p>
      </div>
      <span class="lane__ghost" aria-hidden="true">${'Education · '.repeat(8)}</span>
      <ol class="rows">
        ${r.education.map((x, i) => `<li class="row"><span class="row__n" aria-hidden="true">${nn(i)}</span><p class="row__when mono">${esc(x.when)}</p><h4>${esc(x.title)}</h4><p class="row__text">${rich(x.text)}</p></li>`).join('\n        ')}
      </ol>
    </div>
    <span class="bend" aria-hidden="true"></span>
  </div></div>
</section>`;

const stackText = (c.stack.join(' · ') + ' · ').repeat(2);
const services = `<section class="services see-through" id="services">
  <div class="services__head">${eyebrow('WHAT I BRING')}<h2 class="h2" data-split>Skills</h2></div>
  <ul class="svc">
    ${c.services.map((x, i) => `<li class="svc__item"><span class="svc__n mono">${String(i + 1).padStart(2, '0')}</span><h3>${esc(x.title)}</h3><p>${rich(x.text)}</p></li>`).join('\n    ')}
  </ul>
  <div class="stack" aria-label="Tools I work with"><div class="band__row band__row--sm" data-dir="1"><span>${esc(stackText)}</span></div></div>
</section>`;

const faq = `<section class="faq see-through" id="faq">
  <div class="faq__head">${eyebrow('PEOPLE ALSO ASK')}<h2 class="h2" data-split>FAQ</h2></div>
  <div class="faq__list">
    ${c.faq.map((f, i) => `<details class="faq__item"${i === 0 ? ' open' : ''}>
      <summary><h3>${esc(f.q)}</h3><span aria-hidden="true">+</span></summary>
      <p>${esc(f.a)}</p>
    </details>`).join('\n    ')}
  </div>
</section>`;

const contact = `<section class="contact see-through" id="contact">
  <svg class="badge" viewBox="0 0 200 200" aria-hidden="true">
    <defs><path id="badge-c" d="M100,100 m-78,0 a78,78 0 1,1 156,0 a78,78 0 1,1 -156,0"/></defs>
    <g class="badge__spin"><text><textPath href="#badge-c" textLength="486">${esc(c.contact.badge.repeat(2))}</textPath></text></g>
    <g transform="translate(0 8)"><path d="M100 62c-17 0-30 13-30 29 0 22 30 50 30 50s30-28 30-50c0-16-13-29-30-29z"/><circle cx="100" cy="91" r="10"/></g><!-- optical centre: a pin's head reads as the pin, so it sits a little low -->
  </svg>
  ${eyebrow('CONTACT')}
  <h2 class="contact__title"><span>${esc(c.contact.line1)}</span> <span class="line--accent">${esc(c.contact.line2)}</span></h2>
  <p class="contact__sub">${rich(c.contact.sub)}</p>
  <div class="contact__links">
    <a class="btn btn--lime btn--xl magnetic" href="mailto:${esc(s.email)}">Email me <span aria-hidden="true">↗</span></a>
    ${c.socials.map((x) => `<a class="btn btn--ghost magnetic" href="${esc(x.url)}" rel="me noopener" target="_blank">${esc(x.label)}</a>`).join('\n    ')}
  </div>
  <p class="contact__mail mono"><span class="contact__addr">${esc(s.email)}</span> <span aria-hidden="true">·</span> <button class="contact__copy" type="button" aria-label="Copy email address"><span class="contact__copy-do">copy</span><span class="contact__copy-done">copied</span></button></p>
</section>`;

const foot = `<footer class="foot see-through">
  <div class="foot__row mono">
    <span>© <span class="year">${new Date().getFullYear()}</span> ${esc(s.name)}</span>
    <span class="foot__coords">◉ YOU FOUND ME</span>
    <a href="#top">Back to top ↑</a>
  </div>
  <p class="foot__name" aria-hidden="true">${esc(s.name.toUpperCase())}</p>
</footer>`;

const scripts = ['vendor/gsap.min.js', 'vendor/ScrollTrigger.min.js', 'vendor/SplitText.min.js', 'vendor/ScrambleTextPlugin.min.js', 'vendor/lenis.min.js', 'js/city.js', 'js/city-gl.js', 'js/main.js']
  .map((f) => `<script src="${f}" defer></script>`).join('\n');
const jsFlag = `<script>document.documentElement.classList.add('js')</script>`;
const body = `${chrome}
<main id="main">
${hero}
${bands}
${about}
${story}
${demo}
${work}
${shout}
${journey}
${record}
${services}
${faq}
${contact}
</main>
${foot}
${scripts}`;

const html = `<!doctype html>
<!-- GENERATED by build.mjs from content/site.json. Do not edit by hand: edit the JSON or build.mjs, then run "node build.mjs". -->
<html lang="en">
<head>
${head}
<link rel="stylesheet" href="css/style.css">
${jsFlag}
<script type="application/ld+json">
${JSON.stringify(jsonld, null, 2)}
</script>
</head>
<body>
${body}
</body>
</html>
`;

const robots = `User-agent: *\nAllow: /\n\nSitemap: ${U}/sitemap.xml\n`;
const sitemapFor = (date) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${U}/</loc>
    <lastmod>${date}</lastmod>
  </url>
</urlset>
`;

const manifest = JSON.stringify({ name: `${s.name} — ${s.role}`, short_name: s.firstName, start_url: '/', display: 'browser', background_color: '#0a0b10', theme_color: '#0a0b10',
  icons: [{ src: 'assets/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'assets/icon-512.png', sizes: '512x512', type: 'image/png' }] }, null, 2) + '\n';

/* ---------- output ---------- */
const arg = process.argv[2];
const read = (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : '');
if (arg === '--check') {
  const stale = [['index.html', html], ['robots.txt', robots], ['site.webmanifest', manifest]].filter(([f, v]) => read(f) !== v).map(([f]) => f);
  if (stale.length) { console.error(`Stale: ${stale.join(', ')}. Run "node build.mjs".`); process.exit(1); }
  console.log('Build output is up to date.');
} else if (arg === '--preview') {
  const out = process.argv[3]; if (!out) fail('usage: node build.mjs --preview <out.html>');
  const css = read('css/style.css').replace(/url\(\.\.\/fonts\/([^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${readFileSync(join(root, 'fonts', f)).toString('base64')})`);
  writeFileSync(out, `<title>${esc(s.name)} Portfolio</title>\n<style>:root{color-scheme:dark}\n${css}</style>\n${jsFlag}\n${body}\n`);
  console.log('Preview written to ' + out);
} else {
  // only bump the sitemap date when the page itself changed
  if (read('index.html') !== html || !read('sitemap.xml')) writeFileSync(join(root, 'sitemap.xml'), sitemapFor(new Date().toISOString().slice(0, 10)));
  writeFileSync(join(root, 'index.html'), html);
  writeFileSync(join(root, 'robots.txt'), robots);
  writeFileSync(join(root, 'site.webmanifest'), manifest);
  console.log(`Built index.html (${c.projects.length} projects, ${c.journey.length} journey stops, ${c.faq.length} FAQs).`);
}
void plain;

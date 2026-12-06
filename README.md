# ashmitagrawal.com

Source for [ashmitagrawal.com](https://ashmitagrawal.com), the personal site of Ashmit Agrawal, founder of [Findable](https://findable.in) (Delhi, India).

A static, framework-free page: no bundler, no runtime dependencies, no third-party requests. Fonts and scripts are self-hosted, and all text is in the HTML, so it reads with JavaScript off.

## How the SEO and JSON-LD setup works

All content lives in one file, `content/site.json`. `build.mjs` turns it into the generated files, so the visible page and the structured data cannot drift apart:

| Generated | Contains |
| --- | --- |
| `index.html` | The page, plus one JSON-LD `@graph` in a `<script type="application/ld+json">` tag |
| `sitemap.xml`, `robots.txt`, `site.webmanifest` | Built from `site.url` |

**JSON-LD graph** (linked by `@id`, so each entity is defined once):

- `Person`: name, given and family name, job title, location, `knowsAbout`, `sameAs` (profile links), and common misspellings in `alternateName`. Education becomes `alumniOf` (`CollegeOrUniversity`).
- `Organization` and `SoftwareApplication`: Findable, with the person as founder and creator.
- `ProfilePage` and `WebSite`: tie the page to the person.
- `FAQPage`: generated from the same `faq` entries that are rendered as visible text on the page, so the markup always matches what a visitor sees.

**Page basics** are generated too: one `<h1>`, a canonical URL, Open Graph and Twitter cards, descriptive image alt text, and a title and meta description kept within length limits.

**`check.mjs` is the quality gate.** It fails if `index.html` is out of date with `site.json`, if there is not exactly one `<h1>`, if the title or description length is off, if the canonical link or an image alt is missing, or if the JSON-LD does not parse or lacks `Person`, `WebSite`, `ProfilePage` or `FAQPage`. If [Playwright](https://playwright.dev) is installed, it also loads the page at desktop and phone sizes, fails on console errors or sideways overflow, and saves screenshots to `.check/`.

Structured data makes a page eligible for rich results; it does not guarantee rankings.

## Run it

```bash
node build.mjs                 # regenerate index.html, sitemap.xml, robots.txt, site.webmanifest
node check.mjs                 # validate content and SEO
python3 -m http.server 8000    # then open http://localhost:8000
```

Requires Node 18 or later. To change content, edit `content/site.json`, then run the two commands above. Don't edit the generated files by hand.

## Deploy

Hosted on Vercel as a static site: no framework preset and no build command, because the generated `index.html` is committed. Set the Root Directory to the repo root.

## License

The code is MIT licensed (see `LICENSE`). The personal photo, written content and the Findable name and logo are © Ashmit Agrawal, all rights reserved.

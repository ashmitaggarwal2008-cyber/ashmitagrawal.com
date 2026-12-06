#!/usr/bin/env python3
"""Turns a screen recording of Findable into the frames the phone demo scrolls through.

    python3 tools/demo-frames.py <recording.mp4> [--start 0.3] [--length 19.04] [--crop 720:1330:0:186] [--fps 5]

Needs ffmpeg and Pillow. Run it from the portfolio folder.

--crop is ffmpeg's width:height:x:y. Crop to the Findable screens only: no browser bar, no system bars,
and stop (--length) before Google's own page, which shows the account name.

Writes:
  assets/demo/f001.webp ...   one image per moment where the screen actually changed, at full sharpness
  assets/demo/frames.json     frames per second + which image to show at each moment
  assets/findable-demo.webp   the first frame (shown before the frames load, and with JavaScript off)
  .check/demo-times.png       every moment with its time in seconds. Open it to choose each step's "at"
                              value in content/site.json (demo.steps)
Then run: node build.mjs && node check.mjs
"""
import argparse, glob, json, os, shutil, subprocess, sys, tempfile
from PIL import Image, ImageChops, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument('video')
ap.add_argument('--start', type=float, default=0.0)
ap.add_argument('--length', type=float, default=None)
ap.add_argument('--crop', default=None)
ap.add_argument('--fps', type=int, default=5)
ap.add_argument('--quality', type=int, default=78)
a = ap.parse_args()

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(root, 'assets', 'demo')
tmp = tempfile.mkdtemp()
vf = (f'crop={a.crop},' if a.crop else '') + f'fps={a.fps}'
cmd = ['ffmpeg', '-v', 'error', '-ss', str(a.start)] + (['-t', str(a.length)] if a.length else []) + ['-i', a.video, '-an', '-vf', vf, os.path.join(tmp, 'p%04d.png')]
subprocess.run(cmd, check=True)
shots = sorted(glob.glob(os.path.join(tmp, 'p*.png')))
if len(shots) < 2: sys.exit('ffmpeg produced no frames: check the path, --start and --length')

# keep a frame only when the screen visibly changed since the last frame that was kept
kept, order, last = [], [], None
for f in shots:
    small = Image.open(f).convert('L').resize((180, 332))
    if last is None or sum(ImageChops.difference(small, last).histogram()[14:]) > 40:
        kept.append(f); last = small
    order.append(len(kept) - 1)

shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
total = 0
for i, f in enumerate(kept):
    p = os.path.join(out, f'f{i + 1:03d}.webp')
    Image.open(f).convert('RGB').save(p, 'WEBP', quality=a.quality, method=6)
    total += os.path.getsize(p)
first = Image.open(kept[0]).convert('RGB')
first.save(os.path.join(root, 'assets', 'findable-demo.webp'), 'WEBP', quality=82, method=6)
json.dump({'fps': a.fps, 'width': first.width, 'height': first.height, 'map': order}, open(os.path.join(out, 'frames.json'), 'w'))

# contact sheet with times, for choosing the "at" values
os.makedirs(os.path.join(root, '.check'), exist_ok=True)
tw = 150; th = round(tw * first.height / first.width); cols = 12; rows = -(-len(shots) // cols)
sheet = Image.new('RGB', (cols * tw, rows * (th + 16)), (10, 11, 16)); d = ImageDraw.Draw(sheet)
for i, f in enumerate(shots):
    x, y = (i % cols) * tw, (i // cols) * (th + 16)
    sheet.paste(Image.open(f).convert('RGB').resize((tw, th)), (x, y + 16))
    d.text((x + 4, y + 2), f'{i / a.fps:.1f}s', fill=(200, 255, 61))
sheet.save(os.path.join(root, '.check', 'demo-times.png'))
shutil.rmtree(tmp)
print(f'{len(shots)} moments, {len(kept)} images, {total // 1024} KB, {first.width}x{first.height}. Times: .check/demo-times.png')

# tools/zip-dist.py — 把 dist/ 打成 house-viewer-v29.2.1.zip
import os, zipfile, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
ZIP = os.path.join(ROOT, 'house-viewer-v29.2.1.zip')

if not os.path.isdir(DIST):
    sys.exit('dist/ 不存在，先跑 node tools/build-dist.js')

n = 0
with zipfile.ZipFile(ZIP, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for base, dirs, files in os.walk(DIST):
        for f in files:
            p = os.path.join(base, f)
            rel = os.path.relpath(p, DIST)
            z.write(p, os.path.join('house-viewer', rel))
            n += 1

print('zip files:', n)
print('zip MB:', round(os.path.getsize(ZIP) / 1048576, 2))

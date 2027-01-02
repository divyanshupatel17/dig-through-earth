"""Builds public/tex/*.webp from raw NASA and NOAA images.
Usage: python scripts/build-textures.py <raw folder>. Put these in the folder:
  day.jpg            https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x21600x10800.jpg
  night.jpg          https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg
  viirs.jpg          NASA GIBS WMS, VIIRS_NOAA20_CorrectedReflectance_TrueColor, 2023-09-20, whole world at 4096x2048
  viirs2.jpg         the same with VIIRS_SNPP_CorrectedReflectance_TrueColor, to fill gaps
  demW.tif demE.tif  NOAA DEM_global_mosaic exportImage, one hemisphere each, 2048x2048, F32
  lakes.json         Natural Earth ne_50m_lakes.geojson
Run build-geo.mjs first: the ocean mask is drawn from public/data/land.json."""
import json, os, sys
import numpy as np
from seam import close_seam
from PIL import Image, ImageDraw, ImageFile
from scipy.ndimage import gaussian_filter, minimum_filter
Image.MAX_IMAGE_PIXELS = None
ImageFile.LOAD_TRUNCATED_IMAGES = True
RAW = sys.argv[1] if len(sys.argv) > 1 else 'raw'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'tex'); os.makedirs(OUT, exist_ok=True)
L = Image.LANCZOS

def save(img, name, q):
    p = os.path.join(OUT, name + '.webp'); img.save(p, 'WEBP', quality=q, method=4)
    print(f'{name}: {img.size} {os.path.getsize(p)//1024} KB', flush=True)

day = Image.open(f'{RAW}/day.jpg').convert('RGB'); day.draft('RGB', (10800, 5400))
d8 = day.resize((8192, 4096), L)
save(d8, 'day-8k', 74)
d4 = d8.resize((4096, 2048), L); save(d4, 'day-4k', 78)
save(d8.resize((2048, 1024), L), 'day-2k', 74)
save(d8.resize((512, 256), L), 'day-tiny', 60)

night = Image.open(f'{RAW}/night.jpg').convert('RGB').resize((4096, 2048), L)
n = np.asarray(night).astype(float)
# Keep only the lights: subtract the moonlit blue ground.
lum = np.clip((n[..., 0] * .6 + n[..., 1] * .4 - 30) / 150, 0, 1)
night = Image.fromarray((lum * 255).astype('uint8'))

# Ocean mask from the same polygons the app uses for its land check.
mask = Image.new('L', (4096, 2048), 255); dr = ImageDraw.Draw(mask)
def draw(polys, fill):
    for p in polys:
        for i, r in enumerate(p):
            pts = [((r[k] / 100 + 180) / 360 * 4096, (90 - r[k + 1] / 100) / 180 * 2048) for k in range(0, len(r), 2)]
            dr.polygon(pts, fill=fill if i == 0 else 255 - fill)
draw(json.load(open(f'{ROOT}/public/data/land.json')), 0)
for f in json.load(open(f'{RAW}/lakes.json', encoding='utf8'))['features']:
    g = f['geometry']
    for p in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']):
        draw([[[v * 100 for xy in r for v in xy[:2]] for r in p[:1]]], 255)

# Elevation -> normal map. Sea floor is flat because we see the water surface.
dem = np.hstack([np.asarray(Image.open(f'{RAW}/dem{s}.tif')).astype(float) for s in 'WE'])
print('elevation', dem.shape, dem.min(), dem.max())
h = np.clip(dem, 0, 9000)
h = gaussian_filter(h, .7, mode=['nearest', 'wrap'])
lat = np.linspace(90, -90, h.shape[0])[:, None]
sx = np.clip(1 / np.maximum(np.cos(np.radians(lat)), .2), 1, 5)
dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * sx; dy = np.gradient(h, axis=0) * 2
k = 1 / 1500
nx, ny = -dx * k, dy * k
ln = np.sqrt(nx ** 2 + ny ** 2 + 1)
# Packed map: R,G = normal xy, B = ocean mask. One download for two layers.
packed = np.dstack([(nx / ln * .5 + .5) * 255, (ny / ln * .5 + .5) * 255, np.asarray(mask)]).clip(0, 255).astype('uint8')
packed = Image.fromarray(packed)
save(packed, 'surface-4k', 82); save(packed.resize((2048, 1024), L), 'surface-2k', 80)

# Clouds: one real day seen by NOAA-20 VIIRS. Cloud = bright and colourless.
v = np.asarray(Image.open(f'{RAW}/viirs.jpg').convert('RGB')).astype(float) / 255
v2 = np.asarray(Image.open(f'{RAW}/viirs2.jpg').convert('RGB')).astype(float) / 255
def white(a): return a.min(2) - .6 * (a.max(2) - a.min(2))
gap = v.max(2) < .03
w = np.where(gap, white(v2), white(v))
base = np.asarray(d4).astype(float) / 255
ground = gaussian_filter(white(base), 3)
c = np.clip((w - .22 - np.clip(ground, 0, .6) * .75) / .78, 0, 1)
# Sun glare on tropical water is a smooth haze with no dark gaps; real cloud is not. Take the haze out.
haze = gaussian_filter(minimum_filter(c, 15, mode=['nearest', 'wrap']), 14, mode=['nearest', 'wrap'])
c = np.clip(c - haze * 1.5 * (np.abs(lat) < 36) * np.clip((.9 - haze) / .6, 0, 1), 0, 1)
fade = np.clip((70 - np.abs(lat)) / 14, 0, 1)   # snow and sea ice look like cloud near the poles
c = gaussian_filter(c, .6, mode=['nearest', 'wrap']) * (fade * .92 + .08 * np.clip((82 - np.abs(lat)) / 10, 0, 1))
cloud = Image.fromarray((close_seam(c) * 255).clip(0, 255).astype('uint8'))
# Packed map: R = clouds, G = night lights.
sky = Image.merge('RGB', (cloud, night, Image.new('L', cloud.size)))
save(sky, 'sky-4k', 78); save(sky.resize((2048, 1024), L), 'sky-2k', 74)

s = Image.new('RGB', (2000, 1000))
for i, m in enumerate([d4, packed, cloud.convert('RGB'), night.convert('RGB')]): s.paste(m.resize((1000, 500)), (i % 2 * 1000, i // 2 * 500))
s.save(f'{RAW}/sheet.jpg')

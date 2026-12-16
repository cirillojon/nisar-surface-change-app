"""Prepare regional context from the earlier MapSPAM 2020 and GEM study exports.

Usage: python scripts/market_land.py path/to/prepared/markets
The two projections match the map engines. See docs/markets.md for attribution.
"""
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw

source = Path(sys.argv[1])
out = Path('frontend/public/markets')
out.mkdir(exist_ok=True, parents=True)
layers = {'sugar':['sugc'], 'coffee':['coff','rcof'], 'palm':['oilp'], 'cotton':['cott'],
          'rice':['rice'], 'soybeans':['soyb'], 'wheat':['whea'], 'cocoa':['coco']}
width = 4320
# Output Mercator rows sample geographic source cells at pixel centers.
lat = np.degrees(np.arctan(np.sinh(np.pi*(1-2*(np.arange(width)+0.5)/width))))
rows = ((90-lat)*12).astype(int)


def save(name, pixels):
    for projection, grid in [('3d', pixels), ('2d', pixels[rows])]:
        img = Image.fromarray(grid)
        img.putpalette([255, 193, 89]*256)
        img.save(out / f'land-{name}-{projection}.png', transparency=bytes(range(256)))


with np.load(source/'crops.npz') as data:
    for crop, keys in layers.items():
        total = np.zeros((2160,width),dtype='float32')
        for key in keys:
            idx,ha = data[key].T
            total.flat[idx] += ha
        # Five arc-minute cells. Logarithmic emphasis, never an estimate of yield.
        save(crop, np.clip(32*np.log1p(total),0,239).astype('uint8'))

image = Image.new("L", (width,2160))
draw = ImageDraw.Draw(image)
for field in json.loads((source/'oil.json').read_bytes()):
    x,y = (field['lon']+180)*12,(90-field['lat'])*12
    draw.ellipse((x-1,y-1,x+1,y+1), fill=235)
save('oil',np.asarray(image))

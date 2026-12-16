"""Prepare dated public Earth observations for the local Markets replays.

Run from the project root. Only resamples via the providers' own map services.
Retains item IDs and acquisition dates. Needs Pillow with WebP and requests.
"""
import io
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import requests
from PIL import Image

ROOT = Path('frontend/src/workspace/markets')
OUT = Path("frontend/public/markets")
OUT.mkdir(parents=True, exist_ok=True)
events = json.loads((ROOT / "events.json").read_bytes())
gibs = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi"
pc = "https://planetarycomputer.microsoft.com/api/stac/v1"
rgb = "VIIRS_NOAA20_CorrectedReflectance_TrueColor"
layers = {"visible": rgb, "fires": rgb+",VIIRS_NOAA20_Thermal_Anomalies_375m_All",
          "rain": "IMERG_Precipitation_Rate", "moisture": "SMAP_L4_Analyzed_Root_Zone_Soil_Moisture",
          "heat": "MODIS_Terra_Land_Surface_Temp_Day"}
instruments = {"s1":"sentinel-1-rtc", "s2":"sentinel-2-l2a", "landsat":"landsat-c2-l2"}


def offset(e, n):
    return str(date.fromisoformat(e['day']) + timedelta(days=n))


def fetch(url, params=None):
    r = requests.get(url, params=params, timeout=35)
    r.raise_for_status()
    return r


def picture(url, target, params=None):
    if target.exists():
        return True
    raw = fetch(url, params).content
    with Image.open(io.BytesIO(raw)) as img:
        rgba = img.convert("RGBA")
        if not rgba.getbbox() or len(rgba.getcolors(8) or []) == 1:
            return False
        rgba.save(target, quality=86)
    return True


def data(e, kind):
    slug, bbox = e['id'], e['bbox']
    items = {}
    try:
        if kind=='radar':
            site = e['source'].split('site=')[1].split('&')[0]
            bbox = next(s['bbox'] for s in json.loads(Path("app/data/sites.json").read_bytes())['sites'] if s['slug']==site)
            scenes = json.loads(Path("app/data/nisar_observations.json").read_bytes())['sites'][site]['scenes']
            items = {s['date']:s['image'] for s in scenes}
        elif kind in instruments:
            lon, lat = e["focus"]
            bbox = [round(v,4) for v in [lon-.16,lat-.1,lon+.16,lat+.1]]
            box = ','.join(map(str,bbox))
            catalog = fetch(pc+"/search",dict(collections=instruments[kind],bbox=box,limit=65,
                         datetime=f"{offset(e,-32)}T00:00:00Z/{offset(e,32)}T23:59:59Z")).json()
            choices = [item for item in catalog['features'] if all(a<=b for a,b in zip(
                item['bbox'][:2]+bbox[2:],bbox[:2]+item['bbox'][2:]))]
            choices.sort(key=lambda a:a['properties'].get('eo:cloud_cover',0))
            for before in [True,False]:
                for item in choices:
                    day = item['properties']['datetime'][:10]
                    if (day<e['day']) != before: continue
                    url = item['assets']['rendered_preview']['href'].replace('preview.png',f'bbox/{box}/800x500.png')
                    if picture(url,OUT/f"{slug}-{kind}-{day}.webp"):
                        items[day] = item['id']
                        break
        else:
            steps = [-10,-3,-1,0,1,3,10] if slug!="cane-fires" else [-10,-3,-1,0,1,2,3,4,7,14]
            if kind!=e['layer'] and kind!='visible':
                steps=[-7,-1,0,1,7]
            for step in steps:
                day=offset(e,step)
                if picture(gibs,OUT/f"{slug}-{kind}-{day}.webp",dict(SERVICE="WMS",REQUEST="GetMap",
                    VERSION="1.1.1",LAYERS=layers[kind],FORMAT="image/png",SRS="EPSG:4326",
                    WIDTH=800,HEIGHT=544,BBOX=','.join(map(str,bbox)),TIME=day,STYLES="",TRANSPARENT="TRUE")):
                    items[day]=layers[kind]
    except (requests.RequestException,ValueError,KeyError,OSError) as err:
        print(slug,kind,str(err)[:110],flush=True)
    return slug,kind,dict(box=bbox,items=dict(sorted(items.items())))


def weather(e, views):
    w,s,x,n=e['bbox']
    dates = {d.replace('-', '') for view in views.values() for d in view["items"]}
    url='https://power.larc.nasa.gov/api/temporal/daily/point'
    try:
        values = fetch(url,dict(longitude=(w+x)/2,latitude=(s+n)/2,community="AG",
            parameters="PRECTOTCORR,T2M",start=min(dates),end=max(dates),
            format="JSON")).json()['properties']['parameter']
        # Historical daily climatology for the same day of year, at the same point.
        normals=fetch('https://power.larc.nasa.gov/api/temporal/daily/point',dict(
            longitude=(w+x)/2,latitude=(s+n)/2,community="AG",parameters="PRECTOTCORR,T2M",
            start="20120101",end="20211231",format="JSON")).json()['properties']['parameter']
        readings={}
        for d in values["T2M"]:
            if d not in dates:
                continue
            row=[]
            for var in ['PRECTOTCORR','T2M']:
                v=values[var][d]
                prev=[k for key,k in normals[var].items() if key[4:]==d[4:] and k!=-999]
                if v==-999 or len(prev)<9:break
                row.extend([v,round(v-sum(prev)/len(prev),1)])
            if len(row)==4:readings[d[:4]+'-'+d[4:6]+'-'+d[6:]]=row
        return e['id'],readings
    except (requests.RequestException, ValueError, KeyError) as ex:
        print('weather',e['id'],ex,flush=True)
        return e['id'],{}


if __name__=="__main__":
    jobs=[]
    for e in events:
        kinds=[e['layer'],'visible','rain']
        if e['id'] in ['cane-fires','dry-coffee','kansas','cocoa']:kinds.extend(['heat','moisture'])
        if e.get('focus'):kinds.extend(instruments)
        jobs.extend((e,k) for k in dict.fromkeys(kinds))
    result={}
    with ThreadPoolExecutor(max_workers=5) as pool:
        for slug,kind,view in pool.map(lambda pair:data(*pair),jobs):
            print(slug,kind,len(view['items']),flush=True)
            if view['items']:result.setdefault(slug,{})[kind]=view
        for e in events:
            if e["day"] not in result.get(e["id"], {}).get(e["layer"], {}).get("items", {}):
                raise ValueError("Missing the primary observation for "+e["id"])
        climates=dict(pool.map(lambda e: weather(e,result[e["id"]]),events))
        if not all(climates.values()):
            raise ValueError("Check POWER response before replacing the weather archive")
        (ROOT/'frames.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
        (ROOT/'weather.json').write_text(json.dumps(climates,separators=(',',':'))+'\n')

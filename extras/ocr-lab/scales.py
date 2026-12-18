# Usage: python3 -I scales.py <captura.png> <outdir>  -> outdir/v_*.png + outdir/cases.json (mode client)
# Genera 24 variantes (67 %-300 %, Lanczos y bilineal, JPEG q70). No guardar capturas reales en el proyecto.
import sys, json, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
im = Image.open(src).convert('RGB'); cs = []
for s in [0.67,0.75,0.8,0.9,1.0,1.1,1.25,1.5,1.75,2,2.5,3]:
    for rs, nm in [(Image.LANCZOS,'lz'),(Image.BILINEAR,'bl')]:
        if s == 1.0 and nm == 'bl': continue
        f = f'{out}/v_{s}_{nm}.png'; im.resize((round(im.width*s), round(im.height*s)), rs).save(f); cs.append({'file': f, 'mode': 'client'})
im.save(f'{out}/v_1_jpg.jpg', quality=70); cs.append({'file': f'{out}/v_1_jpg.jpg', 'mode': 'client'})
json.dump(cs, open(f'{out}/cases.json', 'w'))
print(len(cs), 'variantes')

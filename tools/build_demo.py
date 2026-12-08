#!/usr/bin/env python3
"""Build index.html (the static demo) from src/index.template.html + tools/demo_data.json.

    python3 tools/build_demo.py

The template has a `/*DEMO_SEED*/` marker. Without the seed the page runs as the
Claude-hosted version (shared db); with it, it runs as the offline demo.
Row format in demo_data.json: [brand, model, year, storage, condition, battery, price,
colour, sellerId, minutesAgo, unlocked, box].
"""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
data = json.loads((root / 'tools' / 'demo_data.json').read_text())
tpl = (root / 'src' / 'index.template.html').read_text()
assert tpl.count('/*DEMO_SEED*/') == 1, 'template marker missing'
dump = lambda x: json.dumps(x, separators=(',', ':'))
seed = f"""window.DEMO_PROFILES={dump(data['profiles'])};
window.DEMO_ROWS={dump(data['rows'])};
window.DEMO_REVIEWS={dump(data['reviews'])};
function seedDemo(){{const now=Date.now();return DEMO_ROWS.map((r,i)=>({{id:'demo-'+(i+1),brand:r[0],model:r[1],year:r[2],storage:r[3],condition:r[4],battery:r[5],price:r[6],color:r[7],sellerId:r[8],seller:(DEMO_PROFILES[r[8]]||{{}}).name||'Seller',contact:'Viber 0900 000 0000 (demo)',notes:'Demo listing \\u2013 not a real phone.',tested:true,unlocked:!!r[10],box:!!r[11],status:'active',createdAt:now-r[9]*60000,demo:true}}))}}
"""
(root / 'index.html').write_text(tpl.replace('/*DEMO_SEED*/', seed))
print('wrote index.html')

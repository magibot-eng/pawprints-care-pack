"""Recolor theme, generate editable SVGs, optionally rasterize with Inkscape."""
from pathlib import Path
from xml.sax.saxutils import escape
import argparse, json, re, subprocess
root=Path(__file__).resolve().parent
p=argparse.ArgumentParser()
p.add_argument("--svg-only",action="store_true")
args=p.parse_args()
t=json.loads((root/"theme.json").read_text())
for k in ("forestLight","forest","forestDark","goldLight","gold","cream"):
    if not re.fullmatch(r"#[0-9a-fA-F]{6}",t[k]): raise SystemExit(f"{k} must be a #RRGGBB color")
def tx(k): return escape(t[k])
def txt(value,x,y,size,color,serif=False,space=0):
    family="Georgia, DejaVu Serif, serif" if serif else "DejaVu Sans, sans-serif"
    return f'<text x="{x}" y="{y}" fill="{color}" font-family="{family}" font-size="{size}" text-anchor="middle" letter-spacing="{space}">{value}</text>'
head=f'''<defs>
 <linearGradient id="forest" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{t["forestLight"]}"/><stop offset=".58" stop-color="{t["forest"]}"/><stop offset="1" stop-color="{t["forestDark"]}"/></linearGradient>
 <linearGradient id="gold" x1="0" y1="0" x2=".2" y2="1"><stop stop-color="{t["goldLight"]}"/><stop offset=".45" stop-color="{t["gold"]}"/><stop offset="1" stop-color="{t["goldLight"]}"/></linearGradient>
 <pattern id="grain" width="17" height="17" patternUnits="userSpaceOnUse" patternTransform="rotate(34)"><path d="M2 0v17 M8 0v17" stroke="{t["cream"]}" stroke-opacity=".09" stroke-width="1"/></pattern>
 </defs>'''
# Both panels share one print-safe frame, including bleed bands at the bottom.
base=f'''{head}<rect width="1024" height="1536" fill="url(#forest)"/><rect width="1024" height="1536" fill="url(#grain)"/>
 <rect x="45" y="55" width="934" height="1320" rx="33" fill="none" stroke="{t["gold"]}" stroke-width="3"/>
 <rect x="63" y="73" width="898" height="1284" rx="28" fill="none" stroke="{t["goldLight"]}" opacity=".36" stroke-width="2"/>
 <path d="M0 1445h1024v91H0z" fill="url(#gold)"/><path d="M0 1461h1024M0 1517h1024" stroke="{t["forest"]}" stroke-opacity=".45" stroke-width="4"/>'''
motif=f'''<g transform="translate(161 275) scale(2.92)">
 <circle cx="120" cy="111" r="95" fill="{t["forestDark"]}" opacity=".48" stroke="{t["gold"]}" stroke-width=".75"/>
 <path fill="{t["gold"]}" d="M20 133Q40 55 95 77T158 114Q157 172 98 185Q38 193 20 133Z"/>
 <path fill="{t["gold"]}" d="M39 102Q11 120 12 88T51 68L63 95M97 77q25-17 34 6 7 24-16 28l-16-5"/>
 <path fill="{t["cream"]}" d="M102 112q17-30 22-69l29 28q23-8 48 6l25-26 4 60q-3 63-68 65-57-4-60-64Z"/>
 <g fill="{t["forestDark"]}"><circle cx="56" cy="117" r="5"/><circle cx="89" cy="114" r="5"/><circle cx="147" cy="104" r="5"/><circle cx="192" cy="106" r="5"/><path d="m66 128 18 0-9 10Z M163 117l16 0-8 9Z"/></g>
 <path d="M126 122l-24-4m25 13-27 5m96-15 27-3m-26 12 27 5" fill="none" stroke="{t["forestDark"]}" stroke-width="2"/>
 </g>'''
paw=f'''<g transform="translate(332 331) scale(6)" fill="url(#gold)"><ellipse cx="9" cy="16" rx="5" ry="7" transform="rotate(-20 9 16)"/><ellipse cx="19" cy="9" rx="5" ry="7"/><ellipse cx="29" cy="9" rx="5" ry="7"/><ellipse cx="39" cy="16" rx="5" ry="7" transform="rotate(20 39 16)"/><path d="M10 33c0-6 7-14 14-14s14 8 14 14c0 8-8 7-14 5-5 2-14 3-14-5z"/></g>'''
front=base+txt(tx("eyebrow"),512,188,28,t["goldLight"],space=6)+motif+txt(tx("titleTop"),512,971,103,t["cream"],True,2)+txt(tx("titleBottom"),512,1089,119,t["cream"],True,6)+txt(tx("edition"),512,1253,25,t["goldLight"],space=7)
back=base+txt("FIELD COLLECTION",512,190,26,t["goldLight"],space=8)+paw+txt(tx("backTitle"),512,745,86,t["cream"],True,2)+txt(tx("backCopy"),512,831,23,t["goldLight"],space=4)
for i in range(27):
    back+=f'<rect x="{332+i*13}" y="1030" width="{3+(i*17)%9}" height="{85+i%3*4}" fill="{t["goldLight"]}" opacity=".61"/>'
back+=txt("C A R E   P A C K   /   0 1",512,1184,21,t["goldLight"],space=4)
peel=head+f'<rect width="1024" height="128" fill="url(#gold)"/><path d="M0 12h1024M0 116h1024" stroke="{t["forest"]}" opacity=".5" stroke-width="3"/>'+txt("‹    "+tx("peelLabel")+"    ›",512,83,45,t["forestDark"],space=9)
guide='''<rect width="1024" height="1536" fill="#f5f1e6"/><rect x="45" y="55" width="934" height="1320" rx="33" fill="none" stroke="#254237" stroke-dasharray="14 8" stroke-width="4"/><path d="M0 1445h1024v91H0z" fill="#ddad66"/><path d="M0 768h1024M512 0v1536" stroke="#4a806f" stroke-width="2" stroke-dasharray="10 8"/>'''+txt("72 × 108 mm FACE UV",512,280,36,'#254237')+txt("Keep critical artwork inside dashed guide",512,840,25,'#254237')+txt("Bottom crimp / bleed",512,1503,27,'#254237')
for name,body,w,h in [("front",front,1024,1536),("back",back,1024,1536),("peel",peel,1024,128),("uv-template",guide,1024,1536)]:
    dest=root/f"{name}.svg"
    dest.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">\n{body}\n</svg>\n')
    if not args.svg_only:
        subprocess.run(["inkscape",str(dest),f"--export-filename={root/f'{name}.png'}"],check=True)

"""Standalone review sheet for an agent-generated pack. No external assets."""
import html
from .fetch import canonical
def preview(pack):
    esc=lambda s:html.escape(str(s),quote=True)
    card=[]
    for item in pack['cards']:
        source=esc(canonical(item['source_url']))
        image=canonical(item['image_reference']) if item.get('image_reference') else None
        refs=f'<br><a href="{esc(image)}" target="_blank" rel="noopener noreferrer">Source image reference</a>' if image else ''
        card.append(f"""<article><p class="label">CARD {len(card)+1:02}</p><h2>{esc(item['title'])}</h2><p>{esc(item['story'])}</p><details><summary>Check the evidence</summary><blockquote>{esc(item['evidence_quote'])}</blockquote><a href="{source}" target="_blank" rel="noopener noreferrer">Read the original page</a>{refs}</details></article>""")
    return f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{esc(pack['title'])}</title><style>body{{margin:auto;max-width:920px;padding:28px;background:#ecf1e6;color:#233a31;font:16px/1.5 system-ui}}h1,h2{{font-family:Georgia,serif;line-height:1.05}}h1{{font-size:clamp(38px,7vw,78px);margin:.2em 0}}h2{{font-size:27px}}.label{{font-size:12px;letter-spacing:.13em;font-weight:750}}main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-top:28px}}article{{background:#f9f8ef;border:1px solid #9dae9f;border-radius:14px;padding:18px}}a{{color:#254f3a}}summary{{cursor:pointer}}blockquote{{margin:12px 0;border-left:2px solid #ad6435;padding-left:12px}}</style><p class="label">PAWPRINTS / PACK STUDIO / REVIEW DRAFT</p><h1>{esc(pack['title'])}</h1><p>{len(card)} cards from {esc(pack['source_pages'])} public pages. No card has been published or linked to a donation.</p><main>{''.join(card)}</main></html>"""

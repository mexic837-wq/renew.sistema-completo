# Genera orden_trabajo_oficial_v2.pdf: el PDF oficial sin "Términos de instalación previos",
# "Agua Alcalina", "Tipo de línea" ni "Especifique el producto", con los equipos reacomodados.
# Uso: python3 scripts/build_orden_oficial_v2.py   (requiere: pip install pymupdf)
# Después: node scripts/build_molde_orden_v5.js
from pathlib import Path
import pymupdf

ROOT = Path(__file__).resolve().parent.parent
doc = pymupdf.open(ROOT / 'orden_trabajo_oficial.pdf')
page = doc[0]

# Borra la lista de equipos completa (textos, casillas y líneas)
page.add_redact_annot(pymupdf.Rect(20, 221, 575, 320), fill=False)
page.apply_redactions(graphics=pymupdf.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED)

def casilla(x, top):
    page.draw_rect(pymupdf.Rect(x, top + 1.9, x + 8, top + 9.9), color=(0, 0, 0), width=0.8)

def texto(x, top, s):
    page.insert_text((x, top + 8.9), s, fontname='hebo', fontsize=8.3)

# (posición superior de cada fila)
for top, etiqueta in [
    (230, 'Whole House Water Softener Treatment System/ Equipo de tratamiento de agua para toda la casa'),
    (252, 'Reverse Osmosis Equipment for Kitchen/ Equipo de Osmosis Reverso para la cocina'),
    (274, 'City Water/ Agua de Ciudad'),
    (296, 'Well Water/ Agua de Pozo'),
]:
    casilla(30, top)
    texto(42, top, etiqueta)

casilla(188, 296)
texto(200, 296, 'Other/ Otro')
page.draw_line((252, 306.9), (567.3, 306.9), color=(0, 0, 0), width=0.6)

doc.save(ROOT / 'orden_trabajo_oficial_v2.pdf', garbage=4, deflate=True)
print('Listo: orden_trabajo_oficial_v2.pdf')

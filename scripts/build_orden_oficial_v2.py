# Genera orden_trabajo_oficial_v2.pdf: el PDF oficial sin "Términos de instalación previos",
# "Agua Alcalina", "Tipo de línea" ni "Especifique el producto", con los equipos reacomodados
# y con la nota de cancelación vigente.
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

# Nota de cancelación: $1,400 fijos + $200 de millas extra fuera de Osceola y Orange (**negrita**)
NOTA = (
    '**NOTE:** Once the installation is authorized, the client agrees to financing or a cash purchase. If the client '
    'cancels the purchase, the installation and uninstallation of the water treatment system must be paid for, at a fixed '
    'cancellation cost of **$1,400.00**, plus **$200.00** for extra mileage if the property is located outside Osceola and '
    'Orange counties. In the event of a dispute, the purchaser shall cover all legal expenses incurred. / '
    '**NOTA:** Una vez autorizada la instalación, el cliente se compromete a un financiamiento o a una compra en efectivo; '
    'si se llega a cancelar la compra se debe pagar la instalación y la desinstalación del sistema de tratamiento de agua, '
    'con un costo fijo de **$1,400.00**, más **$200.00** por millas extra si la propiedad está fuera de los condados de '
    'Osceola y Orange. De haber una disputa, el comprador deberá cubrir los gastos legales incurridos.'
)

# pymupdf.get_text_length mide mal las tildes; Font.text_length no
FUENTES = {f: pymupdf.Font(f) for f in ('helv', 'hebo')}

def parrafo(s, x0, x1, base, interlinea, size):
    """Escribe texto justificado; cada palabra es una lista de trozos (texto, fuente)."""
    palabras, actual, negrita = [], [], False
    for trozo in s.split('**'):
        fuente = 'hebo' if negrita else 'helv'
        for i, parte in enumerate(trozo.split(' ')):
            if i and actual:
                palabras.append(actual)
                actual = []
            if parte:
                actual.append((parte, fuente))
        negrita = not negrita
    if actual:
        palabras.append(actual)

    ancho = lambda w: sum(FUENTES[f].text_length(t, size) for t, f in w)
    espacio = FUENTES['helv'].text_length(' ', size)
    lineas, linea, usado = [], [], 0
    for w in palabras:
        if linea and usado + espacio + ancho(w) > x1 - x0:
            lineas.append(linea)
            linea, usado = [], 0
        usado += ancho(w) + (espacio if linea else 0)
        linea.append(w)
    lineas.append(linea)

    for n, linea in enumerate(lineas):
        ultima = n == len(lineas) - 1
        sep = espacio if ultima else (x1 - x0 - sum(map(ancho, linea))) / (len(linea) - 1)
        x, y = x0, base + n * interlinea
        for w in linea:
            for t, f in w:
                page.insert_text((x, y), t, fontname=f, fontsize=size)
                x += FUENTES[f].text_length(t, size)
            x += sep
    assert base + (len(lineas) - 1) * interlinea < 475, 'La nota no cabe antes de la línea verde'

page.add_redact_annot(pymupdf.Rect(20, 429, 575, 464), fill=False)
page.apply_redactions(graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
parrafo(NOTA, 31, 564.3, 434.5, 8.2, 6.4)

doc.save(ROOT / 'orden_trabajo_oficial_v2.pdf', garbage=4, deflate=True)
print('Listo: orden_trabajo_oficial_v2.pdf')

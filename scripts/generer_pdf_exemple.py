"""Génère un PDF d'exemple de pharmacies de garde (données fictives).

Les numéros de téléphone sont dans la plage 01 99 00 xx xx réservée
par l'ARCEP aux œuvres de fiction : aucun ne correspond à une vraie pharmacie.
Usage : python3 scripts/generer_pdf_exemple.py public/exemples/pharmacies-de-garde-exemple.pdf
"""
import sys
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import cm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle

SECTEURS = {
    "Secteur Nord": [
        ("Pharmacie du Marché", "12 place du Marché", "59100", "Roubaix-sur-Lys"),
        ("Pharmacie des Tilleuls", "48 avenue des Tilleuls", "59110", "La Madeleine-Fictive"),
        ("Pharmacie Centrale", "3 rue de la République", "59100", "Roubaix-sur-Lys"),
    ],
    "Secteur Centre": [
        ("Pharmacie de la Gare", "1 boulevard de la Gare", "59000", "Villeneuve-Exemple"),
        ("Pharmacie Saint-Michel", "27 rue Saint-Michel", "59000", "Villeneuve-Exemple"),
        ("Grande Pharmacie du Parc", "105 allée du Parc", "59160", "Lomme-Démo"),
    ],
    "Secteur Sud": [
        ("Pharmacie des Écoles", "8 chemin des Écoles", "59130", "Lambersart-Test"),
        ("Pharmacie du Moulin", "56 route du Moulin", "59130", "Lambersart-Test"),
    ],
}
JOURS = [  # (date affichée, gardes : secteur -> (index pharmacie, horaires))
    ("Samedi 5 décembre 2026", {"Secteur Nord": (0, "19h00 - 9h00"), "Secteur Centre": (0, "19h00 - 9h00"), "Secteur Sud": (0, "19h00 - 9h00")}),
    ("Dimanche 6 décembre 2026", {"Secteur Nord": (1, "9h00 - 19h00"), "Secteur Centre": (1, "9h00 - 19h00"), "Secteur Sud": (1, "9h00 - 19h00")}),
    ("Dimanche 6 décembre 2026 (nuit)", {"Secteur Nord": (2, "19h00 - 9h00"), "Secteur Centre": (2, "19h00 - 9h00"), "Secteur Sud": (0, "19h00 - 9h00")}),
    ("Lundi 7 décembre 2026", {"Secteur Nord": (0, "19h30 - 8h30"), "Secteur Centre": (1, "19h30 - 8h30"), "Secteur Sud": (1, "19h30 - 8h30")}),
    ("Vendredi 25 décembre 2026", {"Secteur Nord": (1, "24h/24"), "Secteur Centre": (2, "24h/24"), "Secteur Sud": (0, "24h/24")}),
]


def tel(i):
    return f"01 99 00 {10 + i * 7:02d} {20 + i * 3:02d}"


def main(out):
    styles = getSampleStyleSheet()
    h = ParagraphStyle("h", parent=styles["Title"], fontSize=16)
    d = ParagraphStyle("d", parent=styles["Heading2"], textColor=colors.HexColor("#0b7a3e"), spaceBefore=10)
    doc = SimpleDocTemplate(out, pagesize=A4, leftMargin=1.5 * cm, rightMargin=1.5 * cm, topMargin=1.5 * cm)
    story = [
        Paragraph("Tableau des pharmacies de garde – Décembre 2026", h),
        Paragraph("Département fictif – document d'exemple (données inventées)", styles["Normal"]),
        Spacer(1, 8),
    ]
    numeros = {}
    for s, pharmas in SECTEURS.items():
        for p in pharmas:
            numeros[p[0]] = tel(len(numeros))
    for date, gardes in JOURS:
        story.append(Paragraph(date, d))
        rows = [["Secteur", "Pharmacie", "Adresse", "Téléphone", "Horaires"]]
        for s, (i, hor) in gardes.items():
            nom, rue, cp, ville = SECTEURS[s][i]
            rows.append([s, nom, f"{rue}, {cp} {ville}", numeros[nom], hor])
        t = Table(rows, colWidths=[2.6 * cm, 4.4 * cm, 6.2 * cm, 2.8 * cm, 2.2 * cm])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0b7a3e")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#eef7f1")]),
        ]))
        story.append(t)
    # Page 2 : une autre mise en page (texte libre, pas de tableau), fréquente dans les PDF de mairies.
    from reportlab.platypus import PageBreak
    story.append(PageBreak())
    story.append(Paragraph("Gardes de nuit en semaine – Secteur Centre", d))
    libres = [
        ("Mardi 8 décembre 2026", 0, "de 20h à 8h"),
        ("Mercredi 9 décembre 2026", 2, "de 20h à 8h"),
        ("Jeudi 10 décembre 2026", 1, "de 20h30 à 8h30"),
    ]
    p = ParagraphStyle("p", parent=styles["Normal"], leading=13)
    for date, i, hor in libres:
        nom, rue, cp, ville = SECTEURS["Secteur Centre"][i]
        story.append(Paragraph(f"<b>{date}</b>", p))
        story.append(Paragraph(nom.upper(), p))
        story.append(Paragraph(f"{rue} – {cp} {ville}", p))
        story.append(Paragraph(f"Tél. : {numeros[nom].replace(' ', '.')} — {hor}", p))
        story.append(Spacer(1, 6))
    story.append(Spacer(1, 12))
    story.append(Paragraph("En dehors de ces horaires, composez le 3237 (service de garde).", styles["Italic"]))
    doc.build(story)


if __name__ == "__main__":
    main(sys.argv[1])

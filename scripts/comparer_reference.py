"""Compare le classeur produit par le convertisseur au classeur de référence, cellule par cellule.

Usage (après `npm test`, qui écrit documents-reels/produit_abidjan.xlsx) :
    python3 scripts/comparer_reference.py documents-reels/Tour_de_garde_pharmacies_Decembre_2026.xlsx documents-reels/produit_abidjan.xlsx
"""
import sys
import openpyxl


def main(reference, produit):
    ref = openpyxl.load_workbook(reference)
    pro = openpyxl.load_workbook(produit)
    if ref.sheetnames != pro.sheetnames:
        print("Onglets différents :", ref.sheetnames, pro.sheetnames)
    total = 0
    for nom in ref.sheetnames:
        if nom not in pro.sheetnames:
            continue
        a, b = ref[nom], pro[nom]
        diff = []
        for r in range(1, max(a.max_row, b.max_row) + 1):
            for c in range(1, max(a.max_column, b.max_column) + 1):
                va, vb = a.cell(r, c).value, b.cell(r, c).value
                if va != vb:
                    diff.append(f"  {a.cell(r, c).coordinate} : {va!r} → {vb!r}")
        total += len(diff)
        print(f"{nom} : {len(diff)} cellule(s) différente(s)")
        for d in diff[:20]:
            print(d)
    print(f"Total : {total}")


if __name__ == "__main__":
    main(*sys.argv[1:3])

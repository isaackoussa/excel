import type { Workbook, Worksheet } from 'exceljs'
import type { Garde, ParseResult } from './parse'

const VERT = 'FF0B7A3E'
const COULEURS: Record<string, string> = {
  Nuit: 'FFDCE6F7',
  '24h/24': 'FFFCE4D6',
  Dimanche: 'FFFFF2CC',
  'Jour férié': 'FFF8CBAD',
}

const dateExcel = (iso: string | null) => {
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** Ordre de tri : date, puis jour avant nuit, puis secteur. */
export function trierGardes(gardes: Garde[]): Garde[] {
  const ordre = { Jour: 0, '24h/24': 1, Nuit: 2, 'Non précisé': 3 }
  return [...gardes].sort(
    (a, b) =>
      (a.date ?? '9999').localeCompare(b.date ?? '9999') ||
      ordre[a.typeGarde] - ordre[b.typeGarde] ||
      a.secteur.localeCompare(b.secteur, 'fr') ||
      a.pharmacie.localeCompare(b.pharmacie, 'fr'),
  )
}

function entete(ws: Worksheet, ligne = 1) {
  const r = ws.getRow(ligne)
  r.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERT } }
  r.alignment = { vertical: 'middle', wrapText: true }
  r.height = 22
}

function bordures(ws: Worksheet) {
  ws.eachRow((row) =>
    row.eachCell({ includeEmpty: true }, (c) => {
      c.border = { bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } } }
    }),
  )
}

/** Construit le classeur Excel à partir du résultat de l'analyse. */
export async function construireClasseur(res: ParseResult, nomFichier = ''): Promise<Workbook> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Convertisseur pharmacies de garde'
  wb.created = new Date()
  const gardes = trierGardes(res.gardes)

  // 1. Toutes les gardes, une ligne par garde
  const ws = wb.addWorksheet('Gardes', { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] })
  ws.columns = [
    { header: 'Date', key: 'date', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
    { header: 'Jour', key: 'jour', width: 11 },
    { header: 'Type de jour', key: 'typeJour', width: 13 },
    { header: 'Férié', key: 'ferie', width: 16 },
    { header: 'Type de garde', key: 'typeGarde', width: 13 },
    { header: 'Horaires', key: 'horaires', width: 14 },
    { header: 'Secteur', key: 'secteur', width: 18 },
    { header: 'Pharmacie', key: 'pharmacie', width: 30 },
    { header: 'Adresse', key: 'adresse', width: 30 },
    { header: 'Code postal', key: 'codePostal', width: 11 },
    { header: 'Ville', key: 'ville', width: 22 },
    { header: 'Téléphone', key: 'telephone', width: 16 },
    { header: 'Page PDF', key: 'page', width: 9 },
  ]
  for (const g of gardes) {
    const row = ws.addRow({ ...g, date: dateExcel(g.date) })
    const couleur = COULEURS[g.typeJour] ?? COULEURS[g.typeGarde]
    if (couleur) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: couleur } }
    row.getCell('codePostal').numFmt = '@'
  }
  entete(ws)
  bordures(ws)
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columns.length } }

  // 2. Calendrier : une ligne par date et type de garde, une colonne par secteur
  const secteurs = [...new Set(gardes.map((g) => g.secteur || '(sans secteur)'))]
  const cal = wb.addWorksheet('Calendrier', { views: [{ state: 'frozen', ySplit: 1, xSplit: 3 }] })
  cal.columns = [
    { header: 'Date', width: 12, style: { numFmt: 'ddd dd/mm/yyyy' } },
    { header: 'Garde', width: 10 },
    { header: 'Horaires', width: 14 },
    ...secteurs.map((s) => ({ header: s, width: 34 })),
  ]
  const lignes = new Map<string, Garde[]>()
  for (const g of gardes) {
    const k = `${g.date}|${g.typeGarde}`
    lignes.set(k, [...(lignes.get(k) ?? []), g])
  }
  for (const gs of lignes.values()) {
    const cellules = secteurs.map((s) =>
      gs
        .filter((g) => (g.secteur || '(sans secteur)') === s)
        .map((g) => `${g.pharmacie}\n${g.telephone}`)
        .join('\n'),
    )
    const row = cal.addRow([dateExcel(gs[0].date), gs[0].typeGarde, [...new Set(gs.map((g) => g.horaires))].join(' / '), ...cellules])
    row.alignment = { wrapText: true, vertical: 'top' }
    const couleur = COULEURS[gs[0].typeJour] ?? COULEURS[gs[0].typeGarde]
    if (couleur) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: couleur } }
  }
  entete(cal)
  bordures(cal)

  // 3. Annuaire des pharmacies, avec le nombre de gardes calculé par formule
  const ann = wb.addWorksheet('Pharmacies', { views: [{ state: 'frozen', ySplit: 1 }] })
  ann.columns = [
    { header: 'Pharmacie', width: 30 },
    { header: 'Adresse', width: 30 },
    { header: 'Code postal', width: 11 },
    { header: 'Ville', width: 22 },
    { header: 'Téléphone', width: 16 },
    { header: 'Secteur', width: 18 },
    { header: 'Nombre de gardes', width: 12 },
    { header: 'Dont nuits', width: 10 },
  ]
  const uniques = new Map<string, Garde>()
  for (const g of gardes) {
    const k = `${g.pharmacie.toLowerCase()}|${g.telephone}`
    if (!uniques.has(k)) uniques.set(k, g)
  }
  const n = gardes.length + 1
  ;[...uniques.values()]
    .sort((a, b) => a.secteur.localeCompare(b.secteur, 'fr') || a.pharmacie.localeCompare(b.pharmacie, 'fr'))
    .forEach((g, i) => {
      const r = i + 2
      const total = gardes.filter((x) => x.pharmacie === g.pharmacie && x.telephone === g.telephone)
      ann.addRow([
        g.pharmacie, g.adresse, g.codePostal, g.ville, g.telephone, g.secteur,
        { formula: `COUNTIFS(Gardes!$H$2:$H$${n},A${r},Gardes!$L$2:$L$${n},E${r})`, result: total.length },
        { formula: `COUNTIFS(Gardes!$H$2:$H$${n},A${r},Gardes!$L$2:$L$${n},E${r},Gardes!$E$2:$E$${n},"Nuit")`, result: total.filter((x) => x.typeGarde === 'Nuit').length },
      ])
    })
  entete(ann)
  bordures(ann)
  ann.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 8 } }

  // 4. Lignes non reconnues, à vérifier à la main
  const ver = wb.addWorksheet('À vérifier')
  ver.columns = [
    { header: 'Page', width: 7 },
    { header: 'Texte non classé', width: 110 },
  ]
  for (const l of res.ignored) ver.addRow([l.page, l.text])
  for (const g of gardes.filter((g) => !g.date || !g.telephone || !g.horaires))
    ver.addRow([g.page, `Garde incomplète (${[!g.date && 'date', !g.telephone && 'téléphone', !g.horaires && 'horaires'].filter(Boolean).join(', ')} manquant) : ${g.source}`])
  entete(ver)

  // 5. Informations sur la conversion
  const info = wb.addWorksheet('Infos')
  info.getColumn(1).width = 28
  info.getColumn(2).width = 70
  info.addRow(['Document', res.titre || nomFichier]).font = { bold: true, size: 13 }
  info.addRow(['Fichier source', nomFichier])
  info.addRow(['Converti le', new Date()]).getCell(2).numFmt = 'dd/mm/yyyy hh:mm'
  info.addRow(['Gardes trouvées', gardes.length])
  info.addRow(['Pharmacies différentes', uniques.size])
  info.addRow(['Secteurs', secteurs.join(', ')])
  info.addRow(['Lignes à vérifier', ver.rowCount - 1])
  info.addRow([])
  info.addRow(['Couleurs']).font = { bold: true }
  for (const [nom, c] of Object.entries(COULEURS)) {
    const r = info.addRow([nom])
    r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c } }
  }
  wb.views = [{ activeTab: 0, x: 0, y: 0, width: 20000, height: 12000, firstSheet: 0, visibility: 'visible' }]
  return wb
}

export async function telechargerExcel(res: ParseResult, nomFichier: string) {
  const wb = await construireClasseur(res, nomFichier)
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomFichier.replace(/\.pdf$/i, '') + ' - gardes.xlsx'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

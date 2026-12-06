import type { Workbook, Worksheet } from 'exceljs'
import type { GardeCI, ResultatCI } from './unppci'

// Mise en forme reprise du classeur de référence « Tour de garde des pharmacies ».
const VERT = 'FF1F6B4F'
const POLICE = 10
const LARGEURS_TOUTES = [6, 26, 11, 11, 16, 30, 9, 40, 36, 15, 15, 15, 15, 90]
const LARGEURS_SEMAINE = [6, 16, 30, 9, 40, 36, 15, 15, 15, 15, 90]

const dateExcel = (iso: string) => {
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const court = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`

/** Ordre du document : semaine, puis ordre d'apparition (déjà celui du PDF). */
function parSemaine(gardes: GardeCI[]) {
  return [...gardes].map((g, i) => ({ g, i })).sort((a, b) => (a.g.semaine ?? 99) - (b.g.semaine ?? 99) || a.i - b.i).map((x) => x.g)
}

function entete(ws: Worksheet, ligne: number, nbCol: number, hauteur = 30) {
  const r = ws.getRow(ligne)
  r.height = hauteur
  for (let c = 1; c <= nbCol; c++) {
    const cell = r.getCell(c)
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: POLICE }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERT } }
    cell.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }
  }
}

function corps(ws: Worksheet, de: number, a: number, nbCol: number, colPharmacie: number, centrees: number[]) {
  for (let r = de; r <= a; r++) {
    const row = ws.getRow(r)
    for (let c = 1; c <= nbCol; c++) {
      const cell = row.getCell(c)
      cell.font = { size: POLICE, bold: c === colPharmacie }
      cell.alignment = { vertical: 'top', wrapText: c === nbCol, horizontal: centrees.includes(c) ? 'center' : undefined }
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } } }
    }
  }
}

function tableau(ws: Worksheet, nom: string, entetes: string[], lignes: unknown[][]) {
  ws.addTable({
    name: nom,
    ref: 'A1',
    headerRow: true,
    style: { theme: 'TableStyleLight9', showRowStripes: true },
    columns: entetes.map((name) => ({ name, filterButton: true })),
    rows: lignes.length ? lignes : [entetes.map(() => '')],
  })
}

const tels = (g: GardeCI) => {
  const t = g.telephones.slice(0, 3)
  const reste = g.telephones.slice(3)
  return [...t, ...Array(3 - t.length).fill(null), reste.length ? reste.join(' / ') : null]
}

export async function construireClasseurCI(res: ResultatCI): Promise<Workbook> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Convertisseur pharmacies de garde'
  wb.created = new Date()
  const gardes = parSemaine(res.gardes)
  const n = gardes.length + 1
  const lieu = res.reseaux.length > 1 ? 'Abidjan et intérieur' : res.reseaux[0] === 'Intérieur' ? 'Villes de l’intérieur' : 'Abidjan'
  const colCommune = res.reseaux.includes('Intérieur') ? (res.reseaux.length > 1 ? 'Commune / ville' : 'Ville') : 'Commune (section)'
  const avecPermanence = gardes.some((g) => g.permanence !== '24h/24')
  const avecReseau = res.reseaux.length > 1

  // ---------------- Synthèse
  const syn = wb.addWorksheet('Synthèse')
  syn.getColumn(1).width = 22
  for (let c = 2; c <= res.semaines.length + 2; c++) syn.getColumn(c).width = 20
  syn.getCell('A1').value = `Tour de garde des pharmacies – ${lieu}${res.mois ? ` – ${res.mois}` : ''}`
  syn.getCell('A1').font = { bold: true, size: 14, color: { argb: VERT } }
  syn.getCell('A2').value = `Permanence 24 h/24 · Nombre de pharmacies de garde par ${colCommune.toLowerCase().replace(' (section)', '')} et par semaine (calculé depuis l’onglet « Toutes les gardes »)`
  syn.getCell('A2').font = { size: 9, color: { argb: 'FF555555' } }
  const enTetes = [colCommune, ...res.semaines.map((s) => s.label), 'Total']
  syn.getRow(4).values = enTetes
  entete(syn, 4, enTetes.length, 32)
  const communes: string[] = []
  for (const g of gardes) if (!communes.includes(g.commune)) communes.push(g.commune)
  const lettre = (c: number) => String.fromCharCode(64 + c)
  communes.forEach((c, i) => {
    const r = 5 + i
    const row = syn.getRow(r)
    row.getCell(1).value = c
    row.getCell(1).font = { bold: true, size: POLICE }
    res.semaines.forEach((s, k) => {
      const col = lettre(2 + k)
      const nb = gardes.filter((g) => g.commune === c && g.semaine === s.num).length
      row.getCell(2 + k).value = {
        formula: `COUNTIFS('Toutes les gardes'!$E$2:$E$${n},$A${r},'Toutes les gardes'!$B$2:$B$${n},${col}$4)`,
        result: nb,
      }
      row.getCell(2 + k).alignment = { horizontal: 'center' }
      row.getCell(2 + k).font = { size: POLICE }
    })
    const tot = row.getCell(enTetes.length)
    tot.value = { formula: `SUM(B${r}:${lettre(enTetes.length - 1)}${r})`, result: gardes.filter((g) => g.commune === c && g.semaine).length }
    tot.font = { bold: true, size: POLICE }
    tot.alignment = { horizontal: 'center' }
  })
  const rTotal = 5 + communes.length
  const total = syn.getRow(rTotal)
  total.getCell(1).value = 'TOTAL'
  for (let c = 2; c <= enTetes.length; c++) {
    const col = lettre(c)
    const k = c - 2
    total.getCell(c).value = {
      formula: `SUM(${col}5:${col}${rTotal - 1})`,
      result: k < res.semaines.length ? gardes.filter((g) => g.semaine === res.semaines[k].num).length : gardes.filter((g) => g.semaine).length,
    }
    total.getCell(c).alignment = { horizontal: 'center' }
  }
  for (let c = 1; c <= enTetes.length; c++) {
    const cell = total.getCell(c)
    cell.font = { bold: true, size: POLICE }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } }
    cell.border = { top: { style: 'thin', color: { argb: VERT } } }
  }
  let r = rTotal + 2
  const ecrire = (texte: string, gras = false) => {
    const c = syn.getCell(`A${r++}`)
    c.value = texte
    c.font = { bold: gras, size: gras ? 11 : POLICE, color: gras ? { argb: VERT } : undefined }
  }
  ecrire('Comment utiliser ce classeur', true)
  ecrire('• « Toutes les gardes » : la liste complète (une ligne par pharmacie et par semaine), avec filtres sur chaque colonne.')
  ecrire(`• Onglets ${res.semaines.length > 1 ? `S1 à S${res.semaines.length}` : 'S1'} : la même liste, semaine par semaine.`)
  ecrire('• Astuce : filtrez la colonne « Zone / quartier » pour trouver la pharmacie de garde la plus proche.')
  r++
  ecrire('Notes sur la conversion', true)
  for (const src of res.sources) ecrire(`• Source : document officiel ${src}.`)
  for (const note of res.notes) ecrire(`• ${note}`)
  if (res.ignored.length) ecrire(`• ${res.ignored.length} ligne(s) du PDF non classée(s) : voir l’onglet « À vérifier ».`)

  // ---------------- Toutes les gardes
  const toutes = wb.addWorksheet('Toutes les gardes', { views: [{ state: 'frozen', xSplit: 8, ySplit: 1 }] })
  const colsToutes = ['N°', 'Semaine', 'Du', 'Au', colCommune, 'Zone / quartier', 'Secteur Yop.', 'Pharmacie', 'Titulaire', 'Tél. 1', 'Tél. 2', 'Tél. 3', 'Tél. 4', 'Adresse / repères']
  if (avecPermanence) colsToutes.push('Permanence')
  if (avecReseau) colsToutes.push('Réseau')
  tableau(
    toutes,
    'Gardes',
    colsToutes,
    gardes.map((g, i) => [
      i + 1, g.semaineLabel, dateExcel(g.du), dateExcel(g.au), g.commune, g.zone, g.secteur, g.pharmacie, g.titulaire || null, ...tels(g), g.adresse || null,
      ...(avecPermanence ? [g.permanence] : []),
      ...(avecReseau ? [g.reseau] : []),
    ]),
  )
  LARGEURS_TOUTES.forEach((w, i) => (toutes.getColumn(i + 1).width = w))
  if (avecPermanence) toutes.getColumn(15).width = 40
  if (avecReseau) toutes.getColumn(colsToutes.length).width = 12
  toutes.getColumn(3).numFmt = 'DD/MM/YYYY'
  toutes.getColumn(4).numFmt = 'DD/MM/YYYY'
  entete(toutes, 1, colsToutes.length)
  corps(toutes, 2, n, colsToutes.length, 8, [1, 3, 4, 7])
  toutes.getColumn(14).alignment = { wrapText: true, vertical: 'top' }

  // ---------------- Une feuille par semaine
  for (const s of res.semaines) {
    const ws = wb.addWorksheet(`S${s.num} ${court(s.du)}-${court(s.au)}`, { views: [{ state: 'frozen', xSplit: 5, ySplit: 1 }] })
    const cols = ['N°', colCommune, 'Zone / quartier', 'Secteur Yop.', 'Pharmacie', 'Titulaire', 'Tél. 1', 'Tél. 2', 'Tél. 3', 'Tél. 4', 'Adresse / repères']
    if (avecPermanence) cols.push('Permanence')
    const lignes = gardes
      .filter((g) => g.semaine === s.num)
      .map((g, i) => [i + 1, g.commune, g.zone, g.secteur, g.pharmacie, g.titulaire || null, ...tels(g), g.adresse || null, ...(avecPermanence ? [g.permanence] : [])])
    tableau(ws, `Semaine${s.num}`, cols, lignes)
    LARGEURS_SEMAINE.forEach((w, i) => (ws.getColumn(i + 1).width = w))
    if (avecPermanence) ws.getColumn(12).width = 40
    entete(ws, 1, cols.length)
    corps(ws, 2, lignes.length + 1, cols.length, 5, [1, 4])
  }

  // ---------------- Hors tour (sous-sections dont la période déborde du mois)
  const hors = gardes.filter((g) => !g.semaine)
  if (hors.length) {
    const ws = wb.addWorksheet('Hors tour', { views: [{ state: 'frozen', ySplit: 1 }] })
    const cols = ['Période', 'Du', 'Au', colCommune, 'Pharmacie', 'Titulaire', 'Tél. 1', 'Tél. 2', 'Tél. 3', 'Tél. 4', 'Adresse / repères']
    tableau(ws, 'HorsTour', cols, hors.map((g) => [g.semaineLabel, dateExcel(g.du), dateExcel(g.au), g.commune, g.pharmacie, g.titulaire || null, ...tels(g), g.adresse || null]))
    ;[26, 11, 11, 16, 40, 36, 15, 15, 15, 15, 90].forEach((w, i) => (ws.getColumn(i + 1).width = w))
    ws.getColumn(2).numFmt = 'DD/MM/YYYY'
    ws.getColumn(3).numFmt = 'DD/MM/YYYY'
    entete(ws, 1, cols.length)
    corps(ws, 2, hors.length + 1, cols.length, 5, [2, 3])
  }

  // ---------------- À vérifier
  if (res.ignored.length) {
    const ws = wb.addWorksheet('À vérifier')
    ws.columns = [
      { header: 'Page', width: 7 },
      { header: 'Texte du PDF non classé', width: 120 },
    ]
    for (const l of res.ignored) ws.addRow([l.page, l.text])
    entete(ws, 1, 2, 22)
  }
  return wb
}

export async function telechargerExcelCI(res: ResultatCI, nomFichier: string) {
  const wb = await construireClasseurCI(res)
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomFichier
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function nomFichierCI(res: ResultatCI): string {
  const lieu = res.reseaux.length > 1 ? '' : res.reseaux[0] === 'Intérieur' ? '_interieur' : ''
  const mois = (res.mois || 'export').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_')
  return `Tour_de_garde_pharmacies_${mois}${lieu}.xlsx`
}

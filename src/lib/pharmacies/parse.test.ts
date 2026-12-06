import { describe, expect, it } from 'vitest'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { itemsToLines, jourFerie, normaliserTelephone, parseDate, parseHoraires, parsePharmacies } from './parse'
import { extraireTexte } from './pdf'

// Modules Node chargés dynamiquement : le projet n'embarque pas les types de Node.
declare const process: { env: Record<string, string | undefined> }
const NODE_FS = 'node:fs'

async function lireExemple() {
  const { readFileSync } = await import(/* @vite-ignore */ NODE_FS)
  const data = new Uint8Array(readFileSync('public/exemples/pharmacies-de-garde-exemple.pdf'))
  const doc = await getDocument({ data, verbosity: 0 }).promise
  return parsePharmacies(itemsToLines(await extraireTexte(doc)))
}

describe('reconnaissance des champs', () => {
  it('dates', () => {
    expect(parseDate('Samedi 5 décembre 2026', 2000)).toBe('2026-12-05')
    expect(parseDate('Lundi 1er mars', 2027)).toBe('2027-03-01')
    expect(parseDate('le 14/07/26', 2000)).toBe('2026-07-14')
    expect(parseDate('31 février 2026', 2000)).toBeNull()
  })
  it('téléphones', () => {
    expect(normaliserTelephone('Tél. : 01.99.00.10.20')).toBe('01 99 00 10 20')
    expect(normaliserTelephone('+33 3 20 00 00 00')).toBe('03 20 00 00 00')
    expect(normaliserTelephone('0320000000')).toBe('03 20 00 00 00')
  })
  it('horaires et type de garde', () => {
    expect(parseHoraires('19h00 - 9h00')).toMatchObject({ horaires: '19:00 - 09:00', type: 'Nuit' })
    expect(parseHoraires('de 9h à 19h30')).toMatchObject({ horaires: '09:00 - 19:30', type: 'Jour' })
    expect(parseHoraires('24h/24').type).toBe('24h/24')
  })
  it('jours fériés', () => {
    expect(jourFerie('2026-12-25')).toBe('Noël')
    expect(jourFerie('2026-04-06')).toBe('Lundi de Pâques')
    expect(jourFerie('2026-05-14')).toBe('Ascension')
    expect(jourFerie('2026-12-07')).toBe('')
  })
})

describe('PDF d’exemple', () => {
  it('trouve toutes les gardes, tableau et texte libre', async () => {
    const r = await lireExemple()
    expect(r.titre).toContain('pharmacies de garde')
    expect(r.gardes).toHaveLength(18)
    expect(r.gardes[0]).toMatchObject({
      date: '2026-12-05', jour: 'Samedi', typeJour: 'Samedi', typeGarde: 'Nuit',
      secteur: 'Secteur Nord', pharmacie: 'Pharmacie du Marché', adresse: '12 place du Marché',
      codePostal: '59100', ville: 'Roubaix-sur-Lys', telephone: '01 99 00 10 20', horaires: '19:00 - 09:00',
    })
    const noel = r.gardes.filter((g) => g.date === '2026-12-25')
    expect(noel.every((g) => g.typeJour === 'Jour férié' && g.ferie === 'Noël' && g.typeGarde === '24h/24')).toBe(true)
    const libre = r.gardes.find((g) => g.date === '2026-12-10')
    expect(libre).toMatchObject({
      pharmacie: 'Pharmacie Saint-Michel', secteur: 'Secteur Centre', adresse: '27 rue Saint-Michel',
      codePostal: '59000', ville: 'Villeneuve-Exemple', horaires: '20:30 - 08:30', typeGarde: 'Nuit',
    })
    expect(r.gardes.find((g) => g.date === '2026-12-09')?.pharmacie).toBe('Grande Pharmacie du Parc')
    for (const g of r.gardes) {
      expect(g.date).not.toBeNull()
      expect(g.telephone).toMatch(/^01 99 00 \d\d \d\d$/)
      expect(g.codePostal).toMatch(/^59\d{3}$/)
      expect(g.secteur).toMatch(/^Secteur /)
    }
  })
})

describe('classeur Excel', () => {
  it('contient les onglets attendus', async () => {
    const { construireClasseur } = await import('./excel')
    const wb = await construireClasseur(await lireExemple(), 'exemple.pdf')
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Gardes', 'Calendrier', 'Pharmacies', 'À vérifier', 'Infos'])
    const gardes = wb.getWorksheet('Gardes')!
    expect(gardes.rowCount).toBe(19)
    expect(gardes.getCell('H2').value).toBe('Pharmacie de la Gare') // trié par secteur : Centre en premier
    expect(wb.getWorksheet('Pharmacies')!.rowCount).toBe(9)
    const cal = wb.getWorksheet('Calendrier')!
    expect(cal.getRow(1).values).toEqual([undefined, 'Date', 'Garde', 'Horaires', 'Secteur Centre', 'Secteur Nord', 'Secteur Sud'])
    if (process.env.EXPORT_XLSX) await wb.xlsx.writeFile(process.env.EXPORT_XLSX)
  })
})

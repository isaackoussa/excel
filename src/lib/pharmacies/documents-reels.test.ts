// Vérification sur les vrais documents, s'ils sont présents dans documents-reels/ (dossier ignoré par git) :
//   GARDE_DECEMBRE_2026.pdf, GARDE_INTERIEUR_DECEMBRE_2026.pdf et le classeur de référence
//   Tour_de_garde_pharmacies_Decembre_2026.xlsx. Sans eux, ces tests sont sautés.
// Ces documents contiennent de vrais noms et numéros : ils restent sur l'ordinateur, hors de git.
import { describe, expect, it } from 'vitest'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { itemsToLines } from './parse'
import { extraireTexte } from './pdf'
import { assembler, lireDocUNPPCI } from './unppci'
import { construireClasseurCI } from './excelCI'

const FS = 'node:fs'
const DOSSIER = 'documents-reels/'
const fs = await import(/* @vite-ignore */ FS)
const present = (f: string) => fs.existsSync(DOSSIER + f)

async function lire(f: string) {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(DOSSIER + f)), verbosity: 0 }).promise
  return lireDocUNPPCI(itemsToLines(await extraireTexte(doc)), f)
}

describe.skipIf(!present('GARDE_DECEMBRE_2026.pdf'))('Abidjan, décembre 2026', () => {
  // Le classeur produit est écrit dans documents-reels/ ; scripts/comparer_reference.py le compare
  // cellule par cellule au classeur de référence (exceljs ne sait pas relire ce dernier).
  it('lit toutes les gardes et écrit le classeur', async () => {
    const res = assembler([await lire('GARDE_DECEMBRE_2026.pdf')])
    expect(res.ignored).toEqual([])
    expect(res.gardes).toHaveLength(479)
    expect(res.semaines).toHaveLength(4)
    expect(res.gardes.filter((g) => !g.telephones.length).map((g) => g.pharmacie)).toEqual(['(non renseignée dans le document)'])
    const wb = await construireClasseurCI(res)
    await wb.xlsx.writeFile(DOSSIER + 'produit_abidjan.xlsx')
  }, 30000)
})

describe.skipIf(!present('GARDE_INTERIEUR_DECEMBRE_2026.pdf'))('Villes de l’intérieur, décembre 2026', () => {
  it('lit toutes les gardes sans rien laisser de côté', async () => {
    const doc = await lire('GARDE_INTERIEUR_DECEMBRE_2026.pdf')
    const res = assembler([doc])
    expect(res.ignored).toEqual([])
    expect(res.gardes).toHaveLength(336)
    expect(res.gardes.every((g) => g.pharmacie.startsWith('PHARMACIE ') && g.telephones.length > 0 && g.commune)).toBe(true)
    expect(new Set(res.gardes.map((g) => g.commune)).size).toBe(34)
    expect(res.gardes.filter((g) => g.permanence !== '24h/24').map((g) => g.pharmacie)).toEqual(Array(3).fill('PHARMACIE MANUELLA'))
  }, 30000)
})

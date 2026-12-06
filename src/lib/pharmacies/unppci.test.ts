import { describe, expect, it } from 'vitest'
import { itemsToLines, type TextItem } from './parse'
import { assembler, decouperGarde, estFormatUNPPCI, lireDocUNPPCI, lirePeriode, lireTelephones, parseUNPPCI } from './unppci'
import { construireClasseurCI } from './excelCI'

// Données fictives, au format des tours de garde de l'UNPPCI.
// Chaque ligne : [x, texte, taille] ; une ligne peut contenir plusieurs morceaux séparés par « ¦ »,
// « @x » en tête d'un morceau le place à l'abscisse x.
type L = [number, string, number?]
function page(n: number, lignes: L[]): TextItem[] {
  const items: TextItem[] = []
  let y = 800
  for (const [x, texte, h = 9] of lignes) {
    let xi = x
    for (let morceau of texte.split(' ¦ ')) {
      // « @128 TEXTE » : place le morceau à une position précise (colonne de droite)
      const at = /^@(\d+) /.exec(morceau)
      if (at) {
        xi = Number(at[1])
        morceau = morceau.slice(at[0].length)
      }
      items.push({ str: morceau, x: xi, y, w: morceau.length * 4.5, h, page: n })
      xi += morceau.length * 4.5 + 3
    }
    y -= 15
  }
  return items
}

const ABIDJAN = [
  ...page(1, [
    [144, 'TOUR DE GARDE DU MOIS DE DECEMBRE 2026', 12],
    [152, 'SEMAINE DU SAMEDI 05 AU VENDREDI 11 DECEMBRE 2026', 10],
    [261, 'Permanence 24 h/24 h', 10],
    [292, 'ABOBO', 10],
    [36, 'PHCIE DU BAOBAB/ ¦ M. KOFFI ALAIN ¦ - TEL 27 99 00 42 36 / 05 99 43 53 00'],
    [36, 'ROUTE DU MARCHE NON LOIN DE LA GARE (PRES DU MARCHE DE NUIT)'],
    [36, 'PHCIE GRAND MARCHE / ¦ M. YAO PAUL - ¦ TEL. 05 99 96 91 01/ 05 99 10 50 50/ 05 99 10 20 20/'],
    [36, '05 99 50 70 70 ¦ / CARREFOUR DU LYCEE / FACE AU MARCHE'],
    [36, 'PHCIE DES PALMIERS ¦ / M. KONE ABDOU – ¦ TEL. 27 99 49 12 63 /12 60'],
    [36, 'QUARTIER DES PALMIERS'],
    [257, 'ABOBO PK 18', 10],
    [36, 'ST SYLVAIN / M. AKA JEAN – TEL. 27 99 51 96 96/ 07 99 17 61 59'],
    [36, 'CITE DES FLEURS / FACE RESTAURANT'],
  ]),
  ...page(2, [
    [144, 'TOUR DE GARDE DU MOIS DE DECEMBRE 2026', 12],
    [142, 'SEMAINE DU SAMEDI 05 AU VENDREDI 11 DECEMBRE 2026', 10],
    [250, 'SECTION D’ADJAME', 12],
    [263, 'ADJAME CENTRE', 11],
    [36, 'PHCIE DU ROCHER BLANC / TEL. 27 99 37 70 63 / ¦ ADJAME NORD / MARCHE'],
    [36, 'PHCIE QUARTIER NORD/ ADJAME / ¦ MME BAMBA AWA - ¦ TEL. 27 99 37 12 16 / 07 07 99 98 77 78'],
    [248, 'SECTION DE PORT BOUET', 12],
    [36, 'PHCIE DU PHARE / ¦ MME KOUAME ROSE - ¦ TEL. 27 99 21 57 78/ 21 15 65'],
    [36, '10 AV. DES CARAIBES PRES DU PHARE'],
    [273, 'SECTION DE YOPOUGON', 10],
    [248, 'YOPOUGON', 12],
    [36, 'Secteur 1 ¦ PHCIE DE LA MAIRIE/ ¦ MME TANO EVE – ¦ TEL. 27 99 52 43 06 / 01-03-88-04-04'],
    [107, 'YOPOUGON QUARTIER SELMER'],
    [36, 'Secteur 2 ¦ PHCIE ST ANGE / ¦ MME DIBY ROSE –'],
    [107, 'TEL. 27 99 48 61 79 / 01 99 07 48 53 / ¦ YOPOUGON TERMINUS BUS 47'],
    [36, 'Secteur 3'],
  ]),
  ...page(3, [
    [144, 'TOUR DE GARDE DU MOIS DE DECEMBRE 2026', 12],
    [159, 'SEMAINE DU SAMEDI 12 AU VENDREDI 18 DECEMBRE 2026', 10],
    [292, 'ABOBO', 10],
    [36, 'PHCIE DU CENTRE / ¦ M. OUATTARA ISSA ¦ – TEL. 07 99 85 90 09'],
  ]),
]

describe('format UNPPCI : morceaux', () => {
  it('périodes', () => {
    expect(lirePeriode('SEMAINE DU SAMEDI 05 AU VENDREDI 11 DECEMBRE 2026', 2026)?.periode).toEqual({ du: '2026-12-05', au: '2026-12-11' })
    expect(lirePeriode('SEMAINE DU SAMEDI 26 DECEMBRE 2026 AU VENDREDI 01 JANVIER 2027', 2026)?.periode).toEqual({ du: '2026-12-26', au: '2027-01-01' })
    const p = lirePeriode('SAMEDI 28 NOVEMBRE AU SAMEDI 05 DECEMBRE : PHCIE ASET / MME X', 2026)
    expect(p?.periode).toEqual({ du: '2026-11-28', au: '2026-12-05' })
    expect(p?.reste).toBe('PHCIE ASET / MME X')
    expect(lirePeriode('LUNDI 30 NOVEMBRE AU DIMANCHE 06 DECEMBRE', 2026)?.periode.du).toBe('2026-11-30')
  })
  it('téléphones abrégés, coupés ou mal saisis', () => {
    expect(lireTelephones(' 27 24 49 12 63 /12 60').numeros).toEqual(['27 24 49 12 63', '27 24 49 12 60'])
    expect(lireTelephones(' 27 21 36 03 75 / 76').numeros).toEqual(['27 21 36 03 75', '27 21 36 03 76'])
    expect(lireTelephones(' 27 / 23 22 85 02').numeros).toEqual(['27 23 22 85 02'])
    expect(lireTelephones(' 27 21 35 73 03 / 07 07 87 36 85 32').numeros).toEqual(['27 21 35 73 03', '07 87 36 85 32'])
    const r = lireTelephones(' 07 14 78 47 18 / 05 00 65 71 71 ANGRE')
    expect(r.numeros).toEqual(['07 14 78 47 18', '05 00 65 71 71'])
    expect(r.reste.trim()).toBe('ANGRE')
  })
  it('découpe nom / titulaire / téléphones / adresse', () => {
    expect(decouperGarde(['PHCIE STAR 9 ANGRE M. YAO DOU N. PATERNE – TEL. 07 14 78 47 18 / 07 88 35 99 11 ANGRE', 'PETRO IVOIRE ENTRE L’EGLISE'])).toMatchObject({
      pharmacie: 'PHARMACIE STAR 9 ANGRE',
      titulaire: 'M. YAO DOU N. PATERNE',
      telephones: ['07 14 78 47 18', '07 88 35 99 11'],
      adresse: 'ANGRE PETRO IVOIRE ENTRE L’EGLISE',
    })
    expect(decouperGarde(['PHCIE ST GIL / M . ASSI ACHOU – TEL. TEL. 27 22 41 94 10'])).toMatchObject({ titulaire: 'M. ASSI ACHOU', telephones: ['27 22 41 94 10'] })
    expect(decouperGarde(['PHCIE FLOREL( NOUVELLE) / M.KRA YAO - TEL. 27 32 78 05 32 / 31 – 05 06 24 63 65'])).toMatchObject({
      pharmacie: 'PHARMACIE FLOREL (NOUVELLE)',
      titulaire: 'M. KRA YAO',
      telephones: ['27 32 78 05 32', '27 32 78 05 31', '05 06 24 63 65'],
    })
  })
})

describe('format UNPPCI : document d’Abidjan', () => {
  const lignes = itemsToLines(ABIDJAN)
  const res = parseUNPPCI(lignes)

  it('est reconnu', () => expect(estFormatUNPPCI(lignes)).toBe(true))

  it('range chaque garde', () => {
    const t = res.gardes.map((g) => [g.semaine, g.commune, g.zone, g.secteur, g.pharmacie, g.titulaire, g.telephones.join(' | '), g.adresse])
    expect(t).toEqual([
      [1, 'ABOBO', 'ABOBO', null, 'PHARMACIE DU BAOBAB', 'M. KOFFI ALAIN', '27 99 00 42 36 | 05 99 43 53 00', 'ROUTE DU MARCHE NON LOIN DE LA GARE (PRES DU MARCHE DE NUIT)'],
      [1, 'ABOBO', 'ABOBO', null, 'PHARMACIE GRAND MARCHE', 'M. YAO PAUL', '05 99 96 91 01 | 05 99 10 50 50 | 05 99 10 20 20 | 05 99 50 70 70', 'CARREFOUR DU LYCEE / FACE AU MARCHE'],
      [1, 'ABOBO', 'ABOBO', null, 'PHARMACIE DES PALMIERS', 'M. KONE ABDOU', '27 99 49 12 63 | 27 99 49 12 60', 'QUARTIER DES PALMIERS'],
      [1, 'ABOBO', 'ABOBO PK 18', null, 'PHARMACIE ST SYLVAIN', 'M. AKA JEAN', '27 99 51 96 96 | 07 99 17 61 59', 'CITE DES FLEURS / FACE RESTAURANT'],
      [1, 'ADJAMÉ', 'ADJAME CENTRE', null, 'PHARMACIE DU ROCHER BLANC', '', '27 99 37 70 63', 'ADJAME NORD / MARCHE'],
      [1, 'ADJAMÉ', 'ADJAME CENTRE', null, 'PHARMACIE QUARTIER NORD/ ADJAME', 'MME BAMBA AWA', '27 99 37 12 16 | 07 99 98 77 78', ''],
      [1, 'PORT-BOUËT', 'PORT-BOUËT', null, 'PHARMACIE DU PHARE', 'MME KOUAME ROSE', '27 99 21 57 78 | 27 99 21 15 65', '10 AV. DES CARAIBES PRES DU PHARE'],
      [1, 'YOPOUGON', 'YOPOUGON', 1, 'PHARMACIE DE LA MAIRIE', 'MME TANO EVE', '27 99 52 43 06 | 01 03 88 04 04', 'YOPOUGON QUARTIER SELMER'],
      [1, 'YOPOUGON', 'YOPOUGON', 2, 'PHARMACIE ST ANGE', 'MME DIBY ROSE', '27 99 48 61 79 | 01 99 07 48 53', 'YOPOUGON TERMINUS BUS 47'],
      [1, 'YOPOUGON', 'YOPOUGON', 3, '(non renseignée dans le document)', '', '', ''],
      [2, 'ABOBO', 'ABOBO', null, 'PHARMACIE DU CENTRE', 'M. OUATTARA ISSA', '07 99 85 90 09', ''],
    ])
    expect(res.ignored).toEqual([])
    expect(res.semaines.map((s) => s.label)).toEqual(['Semaine 1 (05/12 – 11/12)', 'Semaine 2 (12/12 – 18/12)'])
    expect(res.mois).toBe('Décembre 2026')
  })

  it('note les corrections', () => {
    expect(res.notes.join('\n')).toMatch(/« 12 60 » complété en 27 99 49 12 60/)
    expect(res.notes.join('\n')).toMatch(/12 chiffres/)
    expect(res.notes.join('\n')).toMatch(/secteur 3.*aucune pharmacie/)
  })

  it('produit le classeur au format de référence', async () => {
    const wb = await construireClasseurCI(res)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Synthèse', 'Toutes les gardes', 'S1 05.12-11.12', 'S2 12.12-18.12'])
    const toutes = wb.getWorksheet('Toutes les gardes')!
    expect(toutes.getRow(1).values).toEqual([undefined, 'N°', 'Semaine', 'Du', 'Au', 'Commune (section)', 'Zone / quartier', 'Secteur Yop.', 'Pharmacie', 'Titulaire', 'Tél. 1', 'Tél. 2', 'Tél. 3', 'Tél. 4', 'Adresse / repères'])
    expect(toutes.rowCount).toBe(12)
    const syn = wb.getWorksheet('Synthèse')!
    expect(syn.getCell('B5').value).toMatchObject({ formula: "COUNTIFS('Toutes les gardes'!$E$2:$E$12,$A5,'Toutes les gardes'!$B$2:$B$12,B$4)", result: 4 })
    expect(syn.getCell('A9').value).toBe('TOTAL')
    expect(syn.getCell('D9').value).toMatchObject({ result: 11 })
  })
})

describe('format UNPPCI : villes de l’intérieur', () => {
  const items = page(1, [
    [116, 'TOUR DE GARDE DU MOIS DE DECEMBRE 2026 (VILLES DE L’INTERIEUR)', 12],
    [163, 'SEMAINE DU SAMEDI 05 AU VENDREDI 11 DECEMBRE 2026', 10],
    [305, 'PERMANENCE 24H/24H', 7],
    [21, 'ABENGOUROU ¦ @128 PHCIE DE L\'INDENIE ¦ / M. KOFFI JO ¦ - TEL. 27 99 91 36 04/33 82'],
    [128, 'VOIE PRINCIPALE A COTE DE LA MOSQUEE'],
    [128, 'PHCIE MOYA ¦ / M. WASSA AUGUSTE – ¦ TEL. 07 99 09 47 08'],
    [21, 'GAGNOA ¦ @128 PHCIE LAFIA / ¦ M.TOURE HAMED - ¦ TEL 27 99 77 25 20 / ¦ PETIT MARCHE'],
    [57, 'PERMANENCE DU SAMEDI 07H30-20H00 / DIMANCHE 07H30-13H00', 10],
    [128, 'PHCIE MANUELLA ¦ / ¦ M. TRAZIE BI – TEL. ¦ 05 99 41 56 31 / ¦ ONY-BABRE'],
    [21, 'KM 17 / SONGON ¦ @128 PHCIE ELIORA / MME LATTA CARINE – TEL. 01 99 79 39 05'],
  ]).concat(
    page(2, [
      [116, 'TOUR DE GARDE DU MOIS DE DECEMBRE 2026 (VILLES DE L’INTERIEUR)', 12],
      [234, 'SOUS SECTION AZAGUIE', 10],
      [21, 'SAMEDI 28 NOVEMBRE AU SAMEDI 05 DECEMBRE : PHCIE ASET / ¦ MME AMOUA ¦ –'],
      [21, 'TEL 01 99 08 48 74 / ¦ QUARTIER BAMBOU'],
      [21, 'SAMEDI 05 AU SAMEDI 12 DECEMBRE : PHCIE REINE / ¦ M KOFFI CHRIS ¦ –'],
      [21, 'TEL 05 99 82 55 75'],
    ]),
  )
  const doc = lireDocUNPPCI(itemsToLines(items))
  const res = assembler([doc])

  it('lit la colonne des villes, les permanences et les sous-sections', () => {
    expect(doc.reseau).toBe('Intérieur')
    expect(res.gardes.map((g) => [g.semaineLabel, g.commune, g.pharmacie, g.telephones.join(' | '), g.adresse, g.permanence])).toEqual([
      ['Semaine 1 (05/12 – 11/12)', 'ABENGOUROU', "PHARMACIE DE L'INDENIE", '27 99 91 36 04 | 27 99 91 33 82', 'VOIE PRINCIPALE A COTE DE LA MOSQUEE', '24h/24'],
      ['Semaine 1 (05/12 – 11/12)', 'ABENGOUROU', 'PHARMACIE MOYA', '07 99 09 47 08', '', '24h/24'],
      ['Semaine 1 (05/12 – 11/12)', 'GAGNOA', 'PHARMACIE LAFIA', '27 99 77 25 20', 'PETIT MARCHE', '24h/24'],
      ['Semaine 1 (05/12 – 11/12)', 'GAGNOA', 'PHARMACIE MANUELLA', '05 99 41 56 31', 'ONY-BABRE', 'DU SAMEDI 07H30-20H00 / DIMANCHE 07H30-13H00'],
      ['Semaine 1 (05/12 – 11/12)', 'SONGON / KM 17', 'PHARMACIE ELIORA', '01 99 79 39 05', '', '24h/24'],
      ['Hors tour (28/11 – 05/12)', 'AZAGUIE', 'PHARMACIE ASET', '01 99 08 48 74', 'QUARTIER BAMBOU', '24h/24'],
      ['Semaine 1 (05/12 – 11/12)', 'AZAGUIE', 'PHARMACIE REINE', '05 99 82 55 75', '', '24h/24'],
    ])
    expect(res.gardes[6].au).toBe('2026-12-12')
  })

  it('ajoute les onglets utiles', async () => {
    const wb = await construireClasseurCI(res)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Synthèse', 'Toutes les gardes', 'S1 05.12-11.12', 'Hors tour'])
    expect(wb.getWorksheet('Toutes les gardes')!.getCell('E1').value).toBe('Ville')
    expect(wb.getWorksheet('Toutes les gardes')!.getCell('O1').value).toBe('Permanence')
  })
})

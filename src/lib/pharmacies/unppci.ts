// Analyse des tours de garde publiés par l'UNPPCI (Côte d'Ivoire) :
//  - Abidjan : semaines, « SECTION DE … » (commune), intertitres (zone / quartier),
//    « Secteur N » à Yopougon, puis pour chaque pharmacie :
//    « PHCIE NOM / TITULAIRE – TEL. 27 .. / 07 .. / ADRESSE » sur une ou plusieurs lignes ;
//  - Villes de l'intérieur : la ville dans la colonne de gauche, les pharmacies à droite,
//    et en fin de document des « SOUS SECTION » avec leurs propres périodes.

import type { Line } from './parse'

export interface Periode {
  du: string // AAAA-MM-JJ
  au: string
}

export interface GardeCI {
  reseau: 'Abidjan' | 'Intérieur'
  semaine: number | null
  semaineLabel: string
  du: string
  au: string
  commune: string
  zone: string
  secteur: number | null
  pharmacie: string
  titulaire: string
  telephones: string[]
  adresse: string
  permanence: string
  page: number
  remarques: string[]
}

export interface ResultatCI {
  kind: 'ci'
  titre: string
  sources: string[]
  reseaux: ('Abidjan' | 'Intérieur')[]
  mois: string
  semaines: { num: number; label: string; du: string; au: string }[]
  gardes: GardeCI[]
  ignored: { page: number; text: string }[]
  notes: string[]
}

const MOIS = ['JANVIER', 'FEVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN', 'JUILLET', 'AOUT', 'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DECEMBRE']
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const JOUR = '(?:LUNDI|MARDI|MERCREDI|JEUDI|VENDREDI|SAMEDI|DIMANCHE)'
const MOIS_RE = '(?:JANVIER|FEVRIER|MARS|AVRIL|MAI|JUIN|JUILLET|AOUT|SEPTEMBRE|OCTOBRE|NOVEMBRE|DECEMBRE)'
const RE_PERIODE = new RegExp(
  `^(?:SEMAINE\\s+DU\\s+)?${JOUR}\\s+(\\d{1,2})(?:ER)?(?:\\s+(${MOIS_RE}))?(?:\\s+(\\d{4}))?\\s+AU\\s+${JOUR}\\s+(\\d{1,2})(?:ER)?\\s+(${MOIS_RE})(?:\\s+(\\d{4}))?\\s*:?\\s*(.*)$`,
)
const RE_DEBUT = /^(?:PHCIE|PHIE|PHARMACIE|PHCI)\b\.?/
const RE_SECTEUR = /^SECTEUR\s+(\d+)\b\s*/
const RE_TEL = /\bT[EÉ]L\b\s*[.:]?\s*/
const RE_TITULAIRE = /^(?:M|MME|MLLE|MM|DR|MR|PROF|PR|DOCTEUR)\b\.?/
const RE_TITULAIRE_DANS = /(?:^|[\s/])((?:M|MME|MLLE|DR|PROF|PR)\b\.?\s*)(?=[A-Z])/

/** Coquilles connues du document, corrigées dans les noms de zones. */
const CORRECTIONS_ZONES: [RegExp, string][] = [[/\bGONZAQ\b/g, 'GONZAGUE']]

/** Communes d'Abidjan écrites comme dans le tableau de référence. */
const COMMUNES: Record<string, string> = {
  'KM 17 / SONGON': 'SONGON / KM 17',
  ADJAME: 'ADJAMÉ',
  'PORT BOUET': 'PORT-BOUËT',
  'PORT-BOUET': 'PORT-BOUËT',
  ATTECOUBE: 'ATTÉCOUBÉ',
}

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
const espaces = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Majuscules sans accents, apostrophes droites : pour comparer et reconnaître. */
const cle = (s: string) => sansAccents(s.toUpperCase()).replace(/[’‘`]/g, "'")
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const court = (isoDate: string) => `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`

/** Texte d'une ligne, morceaux recollés selon leur espacement réel. */
function texteLigne(items: Line['items']): string {
  let out = ''
  let fin = -Infinity
  for (const it of items) {
    if (out && it.x - fin > 1 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' '
    out += it.str
    fin = Math.max(fin, it.x + it.w)
  }
  return espaces(out)
}

export function estFormatUNPPCI(lines: Line[]): boolean {
  const texte = cle(lines.slice(0, 80).map((l) => l.text).join(' '))
  return /TOUR DE GARDE/.test(texte) && /SEMAINE DU/.test(texte) && /\bPHCIE\b/.test(texte)
}

export function lirePeriode(texte: string, annee: number): { periode: Periode; reste: string } | null {
  const m = RE_PERIODE.exec(cle(texte))
  if (!m) return null
  const [, j1, m1, a1, j2, m2, a2, reste] = m
  const moisFin = MOIS.indexOf(m2) + 1
  const anFin = a2 ? Number(a2) : a1 ? Number(a1) : annee
  let moisDebut = m1 ? MOIS.indexOf(m1) + 1 : moisFin
  let anDebut = a1 ? Number(a1) : anFin
  if (!m1 && Number(j1) > Number(j2)) moisDebut = moisFin - 1 // « SAMEDI 28 AU SAMEDI 05 DECEMBRE »
  if (moisDebut === 0) {
    moisDebut = 12
    anDebut -= 1
  }
  if (!a1 && moisDebut > moisFin) anDebut = anFin - 1
  // Reprend le reste dans le texte d'origine (avec ses accents), à la même position.
  const debutReste = reste ? texte.length - reste.length : texte.length
  return {
    periode: { du: iso(anDebut, moisDebut, Number(j1)), au: iso(anFin, moisFin, Number(j2)) },
    reste: texte.slice(debutReste).replace(/^\s*:\s*/, '').trim(),
  }
}

// ---------------------------------------------------------------- téléphones

interface Telephones {
  numeros: string[]
  remarques: string[]
  reste: string
}

const formater = (chiffres: string) => chiffres.replace(/(\d{2})(?=\d)/g, '$1 ')

/**
 * Lit les numéros qui suivent « TEL ». Gère les numéros abrégés (« 27 24 49 12 63 / 12 60 »),
 * coupés (« 27 / 23 22 85 02 ») ou mal saisis. S'arrête au premier morceau qui n'est pas un numéro :
 * c'est le début de l'adresse.
 */
export function lireTelephones(texte: string): Telephones {
  const numeros: string[] = []
  const remarques: string[] = []
  const morceaux = texte.split('/')
  let tampon = ''
  let i = 0
  for (; i < morceaux.length; i++) {
    const brut = morceaux[i]
    const t = brut.trim().replace(/[-–.,;]+$/, '').trim()
    if (t === '') {
      if (i === morceaux.length - 1) break
      continue
    }
    let chiffres: string
    if (/^[\d\s.]+$/.test(t)) chiffres = t.replace(/\D/g, '')
    else {
      // « 05 00 65 71 71 ANGRE » : un numéro complet suivi du début de l'adresse
      const m = /^((?:\d{2}\s?){5})(?=\s*\D)/.exec(t)
      if (!m || numeros.length + (tampon ? 1 : 0) >= 6) break
      const num = m[1].replace(/\D/g, '')
      numeros.push(formater(num))
      morceaux[i] = brut.slice(brut.indexOf(m[1]) + m[1].length)
      break
    }
    if (tampon) {
      chiffres = tampon + chiffres
      tampon = ''
    }
    const prec = numeros[numeros.length - 1]?.replace(/\D/g, '')
    if (chiffres.length === 10) numeros.push(formater(chiffres))
    else if (chiffres.length === 12 && chiffres.slice(0, 2) === chiffres.slice(2, 4)) {
      numeros.push(formater(chiffres.slice(2)))
      remarques.push(`numéro imprimé « ${t} » (12 chiffres), saisi ${formater(chiffres.slice(2))}`)
    } else if (chiffres.length < 10 && chiffres.length % 2 === 0 && prec) {
      const complet = prec.slice(0, 10 - chiffres.length) + chiffres
      numeros.push(formater(complet))
      remarques.push(`numéro abrégé « ${t} » complété en ${formater(complet)}`)
    } else if (chiffres.length < 10 && !prec && i < morceaux.length - 1 && /^[\d\s.]+$/.test(morceaux[i + 1].trim().replace(/[-–.,;]+$/, ''))) {
      tampon = chiffres // « 27 / 23 22 85 02 »
      remarques.push(`numéro coupé « ${t} / ${morceaux[i + 1].trim()} » recollé`)
    } else if (chiffres.length === 8) {
      numeros.push(formater('27' + chiffres))
      remarques.push(`numéro à 8 chiffres « ${t} », complété en ${formater('27' + chiffres)} (à vérifier)`)
    } else {
      numeros.push(t)
      remarques.push(`numéro « ${t} » non standard (à vérifier)`)
    }
  }
  if (tampon) numeros.push(tampon)
  return { numeros, remarques, reste: morceaux.slice(i).join('/') }
}

// ---------------------------------------------------------------- une garde

/** Découpe le texte d'une garde en nom, titulaire, téléphones et adresse. */
export function decouperGarde(lignes: string[]) {
  let texte = ''
  // Les numéros peuvent continuer à la ligne suivante, mais seulement si elle commence par un numéro.
  for (const l of lignes) texte += (texte ? ' ¶ ' : '') + l
  const remarques: string[] = []

  let secteur: number | null = null
  const s = RE_SECTEUR.exec(cle(texte))
  if (s) {
    secteur = Number(s[1])
    texte = texte.slice(s[0].length)
  }

  // « TEL. TEL. 01 … » : un seul repère suffit
  texte = texte.replace(/(\bT[EÉ]L\b\s*[.:]?\s*){2,}/i, '$1')
  // Nom de la pharmacie : jusqu'au titulaire (M., MME…), sinon jusqu'au premier « / » ou à « TEL »
  const tel = RE_TEL.exec(cle(texte))
  const avantTel = tel ? texte.slice(0, tel.index) : texte
  const titu = RE_TITULAIRE_DANS.exec(cle(avantTel))
  let fin = titu ? titu.index : avantTel.indexOf('/')
  if (fin < 0) fin = avantTel.length
  let pharmacie = espaces(avantTel.slice(0, fin).replace(/¶/g, ' ')).replace(/[\s\-–/]+$/, '')
  pharmacie = pharmacie.replace(/^(PHCIE|PHIE|PHCI)\b\.?\s*/i, 'PHARMACIE ')
  if (pharmacie && !/^PHARMACIE\b/i.test(pharmacie)) pharmacie = `PHARMACIE ${pharmacie}`
  pharmacie = espaces(pharmacie.replace(/\(\s*/g, ' (').replace(/\s*\)/g, ')').replace(/(\S)\(/g, '$1 ('))

  let titulaire = espaces(avantTel.slice(fin).replace(/¶/g, ' '))
    .replace(/^[\s/\-–.]+/, '')
    .replace(/[\s/\-–.]+$/, '')
  titulaire = titulaire.replace(/^(M|MME|MLLE|DR)\s*\.\s*/, '$1. ').replace(/\s+\.\s*/g, '. ')
  if (!RE_TITULAIRE.test(cle(titulaire)) && titulaire) {
    remarques.push(`titulaire non reconnu : « ${titulaire} »`)
  }

  let adresse = ''
  let telephones: string[] = []
  if (tel) {
    // Les numéros ne passent à la ligne suivante que si celle-ci commence par un numéro.
    const apres = texte.slice(tel.index + tel[0].length)
    const segments = apres.split(' ¶ ')
    let courant = segments[0]
    let k = 1
    while (k < segments.length && /^[\s/]*\d{2}(?:\s?\d{2}){4}\s*(?:\/|$)/.test(segments[k])) courant += ' / ' + segments[k++]
    // Avant le début de l'adresse : « 01-03-88-04-04 » et « 30/31 – 05 06 … »
    const lettre = courant.search(/[A-Za-zÀ-ÿ]/)
    const tete = (lettre < 0 ? courant : courant.slice(0, lettre))
      .replace(/(\d{2})-(?=\d{2})/g, '$1 ')
      .replace(/(\d)\s*[–-]\s*(?=\d)/g, '$1 / ')
    courant = tete + (lettre < 0 ? '' : courant.slice(lettre))
    const r = lireTelephones(courant)
    telephones = r.numeros
    remarques.push(...r.remarques)
    adresse = [r.reste, ...segments.slice(k)].join(' ')
  } else if (pharmacie) {
    remarques.push('aucun téléphone indiqué')
  }
  adresse = espaces(adresse).replace(/^[\s/\-–,:]+/, '').replace(/[\s/\-–,]+$/, '')
  return { secteur, pharmacie, titulaire, telephones, adresse, remarques }
}

// ---------------------------------------------------------------- document

export type DocCI = Parameters<typeof assembler>[0][number]

export function parseUNPPCI(lines: Line[], nomFichier = ''): ResultatCI {
  return assembler([lireDocUNPPCI(lines, nomFichier)])
}

export function lireDocUNPPCI(lines: Line[], nomFichier = ''): DocCI {
  const corps = lines.map((l) => ({ ...l, texte: texteLigne(l.items) }))
  const titreLigne = corps.find((l) => /TOUR DE GARDE/.test(cle(l.texte)))
  const titre = titreLigne?.texte ?? nomFichier
  const reseau: GardeCI['reseau'] = /INTERIEUR/.test(cle(titre)) ? 'Intérieur' : 'Abidjan'
  const annee = Number(/\b(20\d{2})\b/.exec(titre)?.[1] ?? new Date().getFullYear())

  // Taille du texte courant : les intertitres sont écrits plus gros.
  const tailles = new Map<number, number>()
  for (const l of corps) for (const it of l.items) if ((it.h ?? 0) > 0 && it.str.trim().length > 3) {
    const t = Math.round((it.h ?? 0) * 2) / 2
    tailles.set(t, (tailles.get(t) ?? 0) + 1)
  }
  const corpsTaille = [...tailles.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  const estIntertitre = (l: (typeof corps)[number]) =>
    corpsTaille > 0 && Math.max(0, ...l.items.filter((i) => /[A-Za-z0-9]/.test(i.str)).map((i) => i.h ?? 0)) >= corpsTaille + 0.8

  // Position habituelle du début des lignes « PHCIE » sur chaque page : ce qui est nettement
  // à gauche est la colonne des villes (document « intérieur »).
  const xEntree = new Map<number, number>()
  for (const page of new Set(corps.map((l) => l.page))) {
    const xs = corps.filter((l) => l.page === page && RE_DEBUT.test(cle(l.texte))).map((l) => l.items[0].x).sort((a, b) => a - b)
    if (xs.length) xEntree.set(page, xs[Math.floor(xs.length / 2)])
  }

  const gardes: GardeCI[] = []
  const ignored: ResultatCI['ignored'] = []
  const periodesSemaine: Periode[] = []
  let periode: Periode | null = null
  let commune = ''
  let zone = ''
  let permanence = '24h/24'
  let enCours: { lignes: string[]; page: number } | null = null

  const fermer = () => {
    if (!enCours) return
    const g = decouperGarde(enCours.lignes)
    const vide = !g.pharmacie && !g.telephones.length
    if (vide && g.secteur === null) {
      for (const l of enCours.lignes) ignored.push({ page: enCours.page, text: l })
    } else {
      if (!periode) g.remarques.push('période inconnue')
      gardes.push({
        reseau,
        semaine: null,
        semaineLabel: '',
        du: periode?.du ?? '',
        au: periode?.au ?? '',
        commune,
        zone: zone || commune,
        secteur: g.secteur,
        pharmacie: vide ? '(non renseignée dans le document)' : g.pharmacie,
        titulaire: g.titulaire,
        telephones: g.telephones,
        adresse: g.adresse,
        permanence,
        page: enCours.page,
        remarques: vide ? ['aucune pharmacie indiquée dans le document'] : g.remarques,
      })
    }
    enCours = null
  }
  const changerCommune = (c: string) => {
    commune = COMMUNES[cle(c).replace(/\s*\/\s*/g, ' / ')] ?? c
    zone = ''
    permanence = '24h/24'
  }

  for (const l of corps) {
    let texte = l.texte
    const k = cle(texte)
    if (/TOUR DE GARDE/.test(k)) continue

    const p = lirePeriode(texte, annee)
    if (p) {
      fermer()
      const semaine = /^SEMAINE\b/.test(k)
      if (semaine) {
        if (!periode || periode.du !== p.periode.du) {
          if (reseau === 'Abidjan') {
            commune = ''
            zone = ''
          }
        }
        if (!periodesSemaine.some((x) => x.du === p.periode.du)) periodesSemaine.push(p.periode)
      }
      periode = p.periode
      if (!p.reste) continue
      texte = p.reste
    } else if (/^PERMANENCE\b/.test(k)) {
      fermer()
      permanence = /24\s*H?\s*\/\s*24/.test(k) ? '24h/24' : espaces(texte.replace(/^PERMANENCE\s*/i, ''))
      continue
    } else if (/^SOUS[- ]SECTION\b/.test(k)) {
      fermer()
      changerCommune(espaces(texte.replace(/^SOUS[- ]SECTION\s+(?:DE\s+|DU\s+|D['’]\s*)?/i, '')))
      periode = null
      continue
    }

    // Colonne des villes (document « intérieur »)
    const x0 = xEntree.get(l.page)
    if (x0 !== undefined && l.items[0].x < x0 - 30 && !p) {
      const gauche = l.items.filter((it) => it.x < x0 - 30)
      const droite = l.items.filter((it) => it.x >= x0 - 30)
      const ville = texteLigne(gauche)
      if (droite.length && !RE_DEBUT.test(cle(ville)) && !RE_TEL.test(cle(ville)) && !RE_SECTEUR.test(cle(ville))) {
        fermer()
        changerCommune(ville)
        texte = texteLigne(droite)
      }
    }

    const kt = cle(texte)
    const debut = RE_DEBUT.test(kt) || RE_SECTEUR.test(kt)
    if (!debut && !RE_TEL.test(kt) && !/^[/\-–,.]/.test(kt) && estIntertitre(l)) {
      fermer()
      const sec = /^SECTION\s+(?:DE\s+L['’]\s*|DE\s+|DU\s+|DES\s+|D['’]\s*)?(.+)$/i.exec(texte)
      if (sec) changerCommune(espaces(sec[1]).toUpperCase())
      else if (!commune) changerCommune(espaces(texte).toUpperCase())
      else {
        zone = espaces(texte.toUpperCase().replace(/\s*\/\s*/g, ' / '))
        for (const [re, bon] of CORRECTIONS_ZONES) zone = zone.replace(re, bon)
      }
      continue
    }

    // Une ligne « NOM / TITULAIRE – TEL. … » sans le mot PHCIE (ex. « ST SYLVESTRE / M. … »)
    const avantTel = kt.slice(0, kt.search(RE_TEL))
    const nouveauParTel =
      RE_TEL.test(kt) && /^[A-Z]/.test(kt) && avantTel.includes('/') && RE_TITULAIRE_DANS.test(avantTel) &&
      (!enCours || RE_TEL.test(cle(enCours.lignes.join(' '))))
    if (debut || nouveauParTel) {
      fermer()
      enCours = { lignes: [texte], page: l.page }
    } else if (enCours) {
      enCours.lignes.push(texte)
    } else {
      ignored.push({ page: l.page, text: texte })
    }
  }
  fermer()
  const pages = Math.max(0, ...lines.map((l) => l.page))
  return { reseau, titre, pages, gardes, ignored, periodesSemaine }
}

/** Numérote les semaines et rassemble un ou plusieurs documents (Abidjan + intérieur). */
export function assembler(
  docs: { reseau: GardeCI['reseau']; titre: string; pages: number; gardes: GardeCI[]; ignored: ResultatCI['ignored']; periodesSemaine: Periode[] }[],
): ResultatCI {
  const periodes = docs.flatMap((d) => d.periodesSemaine)
  const uniques = [...new Map(periodes.map((p) => [p.du, p])).values()].sort((a, b) => a.du.localeCompare(b.du))
  const semaines = uniques.map((p, i) => ({ num: i + 1, label: `Semaine ${i + 1} (${court(p.du)} – ${court(p.au)})`, du: p.du, au: p.au }))
  const gardes = docs.flatMap((d) => d.gardes)
  for (const g of gardes) {
    // Une garde appartient à la semaine qui contient le début de sa période.
    const s = semaines.find((w) => g.du && g.du >= w.du && g.du <= w.au)
    if (s) {
      g.semaine = s.num
      g.semaineLabel = s.label
    } else {
      g.semaineLabel = g.du ? `Hors tour (${court(g.du)} – ${court(g.au)})` : 'Période inconnue'
    }
  }
  const mois = (() => {
    const d = semaines[0]?.du
    if (!d) return ''
    const m = Number(d.slice(5, 7))
    return `${MOIS_FR[m - 1].replace(/^./, (c) => c.toUpperCase())} ${d.slice(0, 4)}`
  })()
  const notes: string[] = []
  for (const g of gardes)
    for (const r of g.remarques)
      notes.push(`${g.semaineLabel.replace(/ \(.*/, '')}, ${g.commune}${g.secteur ? ` secteur ${g.secteur}` : ''}, ${g.pharmacie} : ${r}`)
  if (semaines.some((s) => s.au.slice(0, 7) !== s.du.slice(0, 7)))
    for (const s of semaines.filter((s) => s.au.slice(0, 7) !== s.du.slice(0, 7)))
      notes.push(`La semaine ${s.num} va jusqu’au ${court(s.au)}/${s.au.slice(0, 4)}.`)
  return {
    kind: 'ci',
    titre: docs.map((d) => d.titre).join(' + '),
    sources: docs.map((d) => `« ${d.titre} » (PDF, ${d.pages} pages)`),
    reseaux: [...new Set(docs.map((d) => d.reseau))],
    mois,
    semaines,
    gardes,
    ignored: docs.flatMap((d) => d.ignored),
    notes,
  }
}

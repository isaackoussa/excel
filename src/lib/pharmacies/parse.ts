// Analyse le texte d'un PDF de pharmacies de garde et le range en gardes structurées.
// Fonctionne sur deux mises en page courantes :
//  - un tableau (une ligne par garde, avec ou sans ligne d'en-tête) ;
//  - du texte libre (un bloc de plusieurs lignes par pharmacie).
// Tout ce qui n'est pas compris part dans `ignored`, pour être vérifié à la main.

export interface TextItem {
  str: string
  x: number
  y: number
  w: number
  page: number
  /** Hauteur du texte (taille de police), si connue. */
  h?: number
}

export interface Line {
  page: number
  y: number
  items: TextItem[]
  /** Morceaux de texte séparés par un espace horizontal net (≈ cellules d'un tableau). */
  cells: string[]
  text: string
}

export type TypeGarde = 'Jour' | 'Nuit' | '24h/24' | 'Non précisé'
export type TypeJour = 'Semaine' | 'Samedi' | 'Dimanche' | 'Jour férié' | 'Non précisé'

export interface Garde {
  /** Date au format AAAA-MM-JJ, ou null si le PDF n'en donne pas. */
  date: string | null
  jour: string
  typeJour: TypeJour
  ferie: string
  typeGarde: TypeGarde
  horaires: string
  debut: string
  fin: string
  secteur: string
  pharmacie: string
  adresse: string
  codePostal: string
  ville: string
  telephone: string
  page: number
  source: string
}

export interface ParseResult {
  titre: string
  gardes: Garde[]
  ignored: { page: number; text: string }[]
}

// ---------------------------------------------------------------- lignes

/** Regroupe les morceaux de texte d'une page en lignes (même hauteur), puis en cellules. */
export function itemsToLines(items: TextItem[], gap = 8): Line[] {
  const real = items.filter((i) => i.str.trim() !== '')
  const sorted = [...real].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)
  const lines: Line[] = []
  for (const it of sorted) {
    const last = lines[lines.length - 1]
    if (last && last.page === it.page && Math.abs(last.y - it.y) <= 3) last.items.push(it)
    else lines.push({ page: it.page, y: it.y, items: [it], cells: [], text: '' })
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x)
    let cell = ''
    let end = -Infinity
    for (const it of l.items) {
      if (cell && it.x - end > gap) {
        l.cells.push(clean(cell))
        cell = ''
      }
      cell += (cell && it.x - end > 1 && !cell.endsWith(' ') ? ' ' : '') + it.str
      end = Math.max(end, it.x + it.w)
    }
    if (cell) l.cells.push(clean(cell))
    l.text = l.cells.join(' | ')
  }
  return lines
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------- reconnaissance

const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

const RE_DATE_LONGUE = /(\d{1,2})(?:er)?\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)(?:\s+(\d{4}))?/i
const RE_DATE_COURTE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/
const RE_TEL = /(?:\+33\s?\(?0?\)?\s?|\b0)([1-9])(?:[\s.\-]?(\d{2})){4}\b/
const RE_TEL_G = /(?:\+33\s?\(?0?\)?\s?|\b0)[1-9](?:[\s.\-]?\d{2}){4}\b/g
const RE_24H = /24\s?h?\s?\/\s?24|24\s?h\s?sur\s?24/i
const RE_HORAIRES = /(?:de\s+)?(\d{1,2})\s?[hH:]\s?(\d{2})?\s*(?:-|–|—|à|a|au|>)\s*(\d{1,2})\s?[hH:]\s?(\d{2})?/
const RE_CP_VILLE = /\b(\d{5})\s+([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’\- ]*[A-Za-zÀ-ÖØ-öø-ÿ])/
const RE_VOIE = /\b\d+\s*(?:bis|ter)?\s*,?\s*(?:rue|avenue|av\.?|boulevard|bd|place|pl\.?|route|rte|chemin|ch\.?|all[ée]e|impasse|quai|cours|square|rond[- ]point|r[ée]sidence|centre commercial|c\.?c\.?|zac|za|lieu[- ]dit|faubourg|fg|promenade|esplanade|voie|parvis)\b/i
const RE_PHARMACIE = /\b(pharmacie|officine|pharma)\b/i
const RE_SECTEUR = /^(secteur|zone|canton|communes?|quartier|arrondissement|territoire)\b/i
const RE_SECTEUR_CELL = /^(secteur|zone|canton|quartier|arrondissement)\s+\S/i

const ENTETES: Record<string, RegExp> = {
  date: /^(date|jour)s?$/i,
  secteur: /^(secteur|zone|commune|ville|canton|quartier)s?$/i,
  pharmacie: /^(pharmacie|officine|nom|pharmacien)s?$/i,
  adresse: /^(adresse|lieu)s?$/i,
  telephone: /^(t[ée]l[ée]phone|t[ée]l\.?|contact|num[ée]ro)$/i,
  horaires: /^(horaires?|heures?|plage|cr[ée]neau)s?$/i,
}

export function parseDate(text: string, defaultYear: number): string | null {
  const t = sansAccents(text.toLowerCase())
  let m = RE_DATE_LONGUE.exec(t)
  if (m) {
    const mois = MOIS.indexOf(m[2].replace('û', 'u')) + 1
    return iso(m[3] ? Number(m[3]) : defaultYear, mois, Number(m[1]))
  }
  m = RE_DATE_COURTE.exec(t)
  if (m) {
    const an = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    return iso(an, Number(m[2]), Number(m[1]))
  }
  return null
}

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function normaliserTelephone(s: string): string {
  const m = RE_TEL.exec(s)
  if (!m) return ''
  const chiffres = m[0].replace(/\D/g, '').replace(/^33/, '').replace(/^0?/, '0')
  return chiffres.slice(0, 10).replace(/(\d{2})(?=\d)/g, '$1 ')
}

export function parseHoraires(s: string): { horaires: string; debut: string; fin: string; type: TypeGarde } {
  if (RE_24H.test(s)) return { horaires: '24h/24', debut: '00:00', fin: '24:00', type: '24h/24' }
  const m = RE_HORAIRES.exec(s)
  if (!m) {
    if (/\bnuit\b/i.test(s)) return { horaires: '', debut: '', fin: '', type: 'Nuit' }
    return { horaires: '', debut: '', fin: '', type: 'Non précisé' }
  }
  const h1 = Number(m[1])
  const h2 = Number(m[3])
  if (h1 > 24 || h2 > 24) return { horaires: '', debut: '', fin: '', type: 'Non précisé' }
  const debut = `${String(h1).padStart(2, '0')}:${m[2] ?? '00'}`
  const fin = `${String(h2).padStart(2, '0')}:${m[4] ?? '00'}`
  // Une garde qui commence le soir, ou qui finit le lendemain matin, est une garde de nuit.
  const type: TypeGarde = h1 >= 18 || h1 < 6 || h2 < h1 ? 'Nuit' : 'Jour'
  return { horaires: `${debut} - ${fin}`, debut, fin, type }
}

// ---------------------------------------------------------------- jours fériés

function paques(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mois = Math.floor((h + l - 7 * m + 114) / 31)
  const jour = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(y, mois - 1, jour))
}

export function jourFerie(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const fixes: Record<string, string> = {
    '1-1': 'Jour de l’an', '5-1': 'Fête du Travail', '5-8': 'Victoire 1945', '7-14': 'Fête nationale',
    '8-15': 'Assomption', '11-1': 'Toussaint', '11-11': 'Armistice 1918', '12-25': 'Noël',
  }
  if (fixes[`${m}-${d}`]) return fixes[`${m}-${d}`]
  const p = paques(y).getTime()
  const delta = Math.round((Date.UTC(y, m - 1, d) - p) / 86400000)
  return ({ 1: 'Lundi de Pâques', 39: 'Ascension', 50: 'Lundi de Pentecôte' } as Record<number, string>)[delta] ?? ''
}

function infosJour(date: string | null): { jour: string; typeJour: TypeJour; ferie: string } {
  if (!date) return { jour: '', typeJour: 'Non précisé', ferie: '' }
  const [y, m, d] = date.split('-').map(Number)
  const n = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const ferie = jourFerie(date)
  const typeJour: TypeJour = ferie ? 'Jour férié' : n === 0 ? 'Dimanche' : n === 6 ? 'Samedi' : 'Semaine'
  return { jour: JOURS[n], typeJour, ferie }
}

// ---------------------------------------------------------------- analyse

function titreCase(s: string): string {
  if (s !== s.toUpperCase()) return s
  return s.toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(Du|De|Des|La|Le|Les|Et|Sur|Sous|En|Aux?)\b/g, (w, _1, off: number) => (off === 0 ? w : w.toLowerCase()))
}

function estLigneDate(l: Line, defaultYear: number): string | null {
  if (RE_PHARMACIE.test(l.text) || RE_TEL.test(l.text) || RE_VOIE.test(l.text)) return null
  if (l.text.length > 60) return null
  return parseDate(l.text, defaultYear)
}

function colonnesEntete(l: Line): { champ: string; x: number }[] | null {
  const cols: { champ: string; x: number }[] = []
  for (const it of l.items) {
    const s = it.str.trim()
    for (const [champ, re] of Object.entries(ENTETES)) if (re.test(s)) cols.push({ champ, x: it.x })
  }
  return cols.length >= 3 ? cols : null
}

interface Bloc {
  lines: Line[]
  champs: Partial<Record<string, string>>
}

export function parsePharmacies(lines: Line[]): ParseResult {
  const annee = (() => {
    for (const l of lines) {
      const m = /\b(20\d{2})\b/.exec(l.text)
      if (m) return Number(m[1])
    }
    return new Date().getFullYear()
  })()

  const gardes: Garde[] = []
  const ignored: ParseResult['ignored'] = []
  let titre = ''
  let date: string | null = null
  let dateNuit = false
  let secteur = ''
  let colonnes: { champ: string; x: number }[] | null = null
  let bloc: Bloc | null = null

  const fermer = () => {
    if (!bloc) return
    const g = construireGarde(bloc, { date, dateNuit, secteur, annee })
    if (g) gardes.push(g)
    else for (const l of bloc.lines) ignored.push({ page: l.page, text: l.text })
    bloc = null
  }

  for (const l of lines) {
    const d = estLigneDate(l, annee)
    if (d) {
      fermer()
      date = d
      dateNuit = /\bnuit\b/i.test(l.text)
      // Un intitulé du type « Gardes de nuit – Secteur Centre » peut aussi donner le secteur.
      const s = /(secteur|zone)\s+[^|–—,]+/i.exec(l.text)
      if (s) secteur = clean(s[0])
      continue
    }
    const cols = colonnesEntete(l)
    if (cols) {
      fermer()
      colonnes = cols
      continue
    }
    if (!RE_PHARMACIE.test(l.text) && !RE_TEL.test(l.text) && !RE_VOIE.test(l.text) && l.text.length < 80) {
      const s = /(?:^|[–—-]\s*)((?:secteur|zone|canton|quartier|arrondissement)\s+[^|–—,]+)/i.exec(l.text)
      if (RE_SECTEUR.test(l.text) || s) {
        fermer()
        secteur = clean(s ? s[1] : l.text.replace(/\s*:\s*$/, ''))
        if (/\bnuit\b/i.test(l.text)) dateNuit = true
        continue
      }
    }
    if (RE_PHARMACIE.test(l.text) && !/pharmacies de garde/i.test(l.text)) {
      fermer()
      bloc = { lines: [l], champs: colonnes && l.cells.length >= 3 ? lireColonnes(l, colonnes) : {} }
      continue
    }
    if (bloc && (RE_TEL.test(l.text) || RE_VOIE.test(l.text) || RE_CP_VILLE.test(l.text) || RE_HORAIRES.test(l.text) || RE_24H.test(l.text))) {
      bloc.lines.push(l)
      continue
    }
    fermer()
    if (!titre && l.page === 1) titre = l.text.replace(/\s*\|\s*/g, ' ')
    else ignored.push({ page: l.page, text: l.text })
  }
  fermer()
  return { titre, gardes, ignored }
}

function lireColonnes(l: Line, cols: { champ: string; x: number }[]): Partial<Record<string, string>> {
  const out: Partial<Record<string, string>> = {}
  const triees = [...cols].sort((a, b) => a.x - b.x)
  for (const it of l.items) {
    let champ = triees[0].champ
    for (const c of triees) if (it.x + 4 >= c.x) champ = c.champ
    out[champ] = clean(`${out[champ] ?? ''} ${it.str}`)
  }
  return out
}

function construireGarde(
  bloc: Bloc,
  ctx: { date: string | null; dateNuit: boolean; secteur: string; annee: number },
): Garde | null {
  const tout = bloc.lines.map((l) => l.text).join(' | ')
  const c = bloc.champs

  // Téléphone
  const telephone = normaliserTelephone(c.telephone ?? tout)

  // Horaires et type de garde
  const h = parseHoraires(c.horaires ?? tout)
  let type = h.type
  if (type === 'Non précisé' && ctx.dateNuit) type = 'Nuit'
  if (type === 'Jour' && ctx.dateNuit && !h.horaires) type = 'Nuit'

  // Morceaux restants, sans téléphone ni horaires
  const morceaux = bloc.lines
    .flatMap((l) => l.cells)
    .flatMap((s) => s.split(/\s+[–—]\s+|\s+-\s+(?=\D)/))
    .map((s) => clean(s.replace(RE_TEL_G, '').replace(/t[ée]l\.?\s*:?/gi, '').replace(RE_24H, '').replace(RE_HORAIRES, '').replace(/[–—]\s*$/, '')))
    .filter(Boolean)

  // Nom de la pharmacie
  let pharmacie = c.pharmacie ?? morceaux.find((s) => RE_PHARMACIE.test(s) && !RE_VOIE.test(s)) ?? ''
  pharmacie = titreCase(pharmacie.replace(/\s*[,:]\s*$/, ''))

  // Adresse, code postal, ville
  const brute = c.adresse ?? morceaux.filter((s) => s !== c.pharmacie && (RE_VOIE.test(s) || RE_CP_VILLE.test(s))).join(', ')
  let adresse = brute
  let codePostal = ''
  let ville = ''
  const cp = RE_CP_VILLE.exec(brute)
  if (cp) {
    codePostal = cp[1]
    ville = titreCase(clean(cp[2]))
    adresse = clean(brute.slice(0, cp.index).replace(/[,–—-]\s*$/, ''))
  }
  adresse = adresse.replace(/\s*,\s*$/, '')

  // Date et secteur (une colonne du tableau l'emporte sur l'intitulé au-dessus)
  const date = (c.date && parseDate(c.date, ctx.annee)) || ctx.date
  const sCell = bloc.lines[0].cells.find((s) => RE_SECTEUR_CELL.test(s))
  const secteur = c.secteur ?? sCell ?? ctx.secteur

  if (!pharmacie && !telephone) return null
  return {
    date,
    ...infosJour(date),
    typeGarde: type,
    horaires: h.horaires,
    debut: h.debut,
    fin: h.fin,
    secteur: clean(secteur),
    pharmacie,
    adresse,
    codePostal,
    ville,
    telephone,
    page: bloc.lines[0].page,
    source: tout,
  }
}

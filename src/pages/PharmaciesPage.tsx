import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { telechargerExcel, trierGardes } from '../lib/pharmacies/excel'
import { nomFichierCI, telechargerExcelCI } from '../lib/pharmacies/excelCI'
import { itemsToLines, parsePharmacies, type ParseResult } from '../lib/pharmacies/parse'
import { lirePdfNavigateur } from '../lib/pharmacies/pdf'
import { assembler, estFormatUNPPCI, lireDocUNPPCI, type DocCI, type ResultatCI } from '../lib/pharmacies/unppci'

const EXEMPLE = '/exemples/pharmacies-de-garde-exemple.pdf'

const formatDate = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '—')

type Resultat = { kind: 'generique'; res: ParseResult; nom: string } | { kind: 'ci'; res: ResultatCI; noms: string[] }

export function PharmaciesPage() {
  const [resultat, setResultat] = useState<Resultat | null>(null)
  const [etat, setEtat] = useState<'' | 'lecture' | 'export'>('')
  const [erreur, setErreur] = useState('')
  const [survol, setSurvol] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function convertir(fichiers: { nom: string; data: ArrayBuffer }[]) {
    setEtat('lecture')
    setErreur('')
    setResultat(null)
    try {
      const docsCI: DocCI[] = []
      const nomsCI: string[] = []
      const autres: { nom: string; res: ParseResult }[] = []
      for (const f of fichiers) {
        const items = await lirePdfNavigateur(f.data)
        if (!items.some((i) => i.str.trim())) {
          setErreur(`« ${f.nom} » ne contient pas de texte : c’est probablement un scan (une image). Il faut d’abord le passer dans un logiciel de reconnaissance de caractères (OCR).`)
          return
        }
        const lignes = itemsToLines(items)
        if (estFormatUNPPCI(lignes)) {
          docsCI.push(lireDocUNPPCI(lignes, f.nom))
          nomsCI.push(f.nom)
        } else autres.push({ nom: f.nom, res: parsePharmacies(lignes) })
      }
      if (docsCI.length && autres.length) {
        setErreur('Ces PDF n’ont pas la même présentation : convertissez-les séparément.')
        return
      }
      if (docsCI.length) {
        setResultat({ kind: 'ci', res: assembler(docsCI), noms: nomsCI })
        return
      }
      if (autres.length > 1) {
        setErreur('Pour ce type de document, convertissez un seul PDF à la fois.')
        return
      }
      setResultat({ kind: 'generique', res: autres[0].res, nom: autres[0].nom })
      if (!autres[0].res.gardes.length) setErreur('Aucune pharmacie reconnue dans ce PDF. Le texte trouvé est listé plus bas, dans « Lignes à vérifier ».')
    } catch (e) {
      console.error(e)
      setErreur('Impossible de lire ce fichier. Vérifiez que c’est bien un PDF non protégé par un mot de passe.')
    } finally {
      setEtat('')
    }
  }

  async function ouvrir(liste: FileList | null | undefined) {
    const fichiers = [...(liste ?? [])]
    if (!fichiers.length) return
    if (fichiers.some((f) => !/\.pdf$/i.test(f.name) && f.type !== 'application/pdf')) {
      setErreur('Choisissez uniquement des fichiers PDF.')
      return
    }
    await convertir(await Promise.all(fichiers.map(async (f) => ({ nom: f.name, data: await f.arrayBuffer() }))))
  }

  async function exemple() {
    const r = await fetch(EXEMPLE)
    await convertir([{ nom: 'pharmacies-de-garde-exemple.pdf', data: await r.arrayBuffer() }])
  }

  function deposer(e: DragEvent) {
    e.preventDefault()
    setSurvol(false)
    void ouvrir(e.dataTransfer.files)
  }

  async function telecharger() {
    if (!resultat) return
    setEtat('export')
    try {
      if (resultat.kind === 'ci') await telechargerExcelCI(resultat.res, nomFichierCI(resultat.res))
      else await telechargerExcel(resultat.res, resultat.nom)
    } finally {
      setEtat('')
    }
  }

  return (
    <div className="pharma">
      <header className="landing-nav">
        <Link to="/">
          <Logo />
        </Link>
        <nav>
          <Link to="/app" className="btn btn-ghost">
            Parcours Excel
          </Link>
        </nav>
      </header>

      <div className="page">
        <h1>Pharmacies de garde : PDF → Excel</h1>
        <p className="muted">
          Déposez le tour de garde des pharmacies en PDF (par exemple le document de l’UNPPCI pour Abidjan et les villes de l’intérieur).
          Chaque garde est rangée dans un classeur Excel : semaine, commune, zone ou quartier, secteur, pharmacie, titulaire, téléphones et adresse,
          avec une synthèse par commune et un onglet par semaine. Vous pouvez déposer plusieurs PDF du même mois en même temps.
          Les fichiers restent sur votre ordinateur : rien n’est envoyé sur internet.
        </p>

        <div
          className={`card pharma-drop${survol ? ' over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setSurvol(true)
          }}
          onDragLeave={() => setSurvol(false)}
          onDrop={deposer}
          onClick={() => input.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        >
          <div className="big-icon">📄</div>
          <strong>{etat === 'lecture' ? 'Lecture du PDF…' : 'Glissez vos PDF ici, ou cliquez pour les choisir'}</strong>
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={(e) => {
              void ouvrir(e.target.files)
              e.target.value = ''
            }}
          />
        </div>
        <p className="center">
          <button type="button" className="link-button" onClick={() => void exemple()} disabled={etat !== ''}>
            Essayer avec un PDF d’exemple
          </button>{' '}
          · <a href={EXEMPLE} target="_blank" rel="noreferrer">voir ce PDF</a>
        </p>

        {erreur && <div className="form-error">{erreur}</div>}

        {resultat?.kind === 'ci' && <ApercuCI res={resultat.res} noms={resultat.noms} etat={etat} onTelecharger={telecharger} />}
        {resultat?.kind === 'generique' && <ApercuGenerique res={resultat.res} nom={resultat.nom} etat={etat} onTelecharger={telecharger} />}
      </div>
    </div>
  )
}

function BoutonExcel({ etat, onClick }: { etat: string; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-primary btn-lg" disabled={etat !== ''} onClick={onClick}>
      {etat === 'export' ? 'Préparation…' : 'Télécharger le fichier Excel'}
    </button>
  )
}

function LignesAVerifier({ lignes }: { lignes: { page: number; text: string }[] }) {
  if (!lignes.length) return null
  return (
    <details className="card pharma-ignored">
      <summary>Lignes à vérifier ({lignes.length})</summary>
      <p className="muted">Ces lignes du PDF n’ont pas été reconnues comme des gardes (titres, notes…). Elles sont aussi dans l’onglet « À vérifier » du fichier Excel.</p>
      <ul>
        {lignes.map((l, i) => (
          <li key={i}>
            <small className="muted">p. {l.page}</small> {l.text}
          </li>
        ))}
      </ul>
    </details>
  )
}

// ---------------------------------------------------------------- tour de garde UNPPCI

function ApercuCI({ res, noms, etat, onTelecharger }: { res: ResultatCI; noms: string[]; etat: string; onTelecharger: () => void }) {
  const [semaine, setSemaine] = useState('')
  const [commune, setCommune] = useState('')
  const [recherche, setRecherche] = useState('')
  const communes = useMemo(() => [...new Set(res.gardes.map((g) => g.commune))], [res])
  const q = recherche.trim().toLowerCase()
  const visibles = res.gardes.filter(
    (g) =>
      (!semaine || String(g.semaine ?? 'hors') === semaine) &&
      (!commune || g.commune === commune) &&
      (!q || `${g.pharmacie} ${g.titulaire} ${g.zone} ${g.adresse} ${g.telephones.join(' ')}`.toLowerCase().includes(q)),
  )
  const nbPharmacies = new Set(res.gardes.map((g) => g.pharmacie + '|' + g.telephones[0])).size
  const nbOnglets = res.semaines.length

  return (
    <>
      <div className="pharma-summary">
        <div>
          <h2>Tour de garde – {res.reseaux.join(' + ')}{res.mois && ` – ${res.mois}`}</h2>
          <p className="muted">{noms.join(' · ')}</p>
        </div>
        <BoutonExcel etat={etat} onClick={onTelecharger} />
      </div>

      <div className="pharma-stats">
        <div className="card"><strong>{res.gardes.length}</strong><span>gardes</span></div>
        <div className="card"><strong>{nbPharmacies}</strong><span>pharmacies</span></div>
        <div className="card"><strong>{res.semaines.length}</strong><span>semaines</span></div>
        <div className="card"><strong>{communes.length}</strong><span>{res.reseaux.includes('Intérieur') ? 'communes / villes' : 'communes'}</span></div>
        <div className="card"><strong>{res.notes.length}</strong><span>corrections notées</span></div>
      </div>

      <p className="muted">
        Le fichier Excel contient : <b>Synthèse</b> (nombre de gardes par commune et par semaine, et notes sur la conversion),{' '}
        <b>Toutes les gardes</b> (tableau filtrable){nbOnglets > 0 && <>, un onglet par semaine (<b>S1</b> à <b>S{nbOnglets}</b>)</>}
        {res.gardes.some((g) => !g.semaine) && <>, <b>Hors tour</b> (périodes qui débordent du mois)</>}.
      </p>

      <div className="pharma-filters">
        <select value={semaine} onChange={(e) => setSemaine(e.target.value)}>
          <option value="">Toutes les semaines</option>
          {res.semaines.map((s) => (
            <option key={s.num} value={s.num}>{s.label}</option>
          ))}
          {res.gardes.some((g) => !g.semaine) && <option value="hors">Hors tour</option>}
        </select>
        <select value={commune} onChange={(e) => setCommune(e.target.value)}>
          <option value="">Toutes les communes</option>
          {communes.map((c) => <option key={c}>{c}</option>)}
        </select>
        <input className="search" placeholder="Rechercher une pharmacie, un quartier, un numéro…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      </div>

      <div className="card pharma-table-wrap">
        <table className="pharma-table">
          <thead>
            <tr>
              <th>Semaine</th><th>Commune</th><th>Zone / quartier</th><th>Pharmacie</th><th>Titulaire</th><th>Téléphones</th><th>Adresse / repères</th>
            </tr>
          </thead>
          <tbody>
            {visibles.slice(0, 300).map((g, i) => (
              <tr key={i} className={g.remarques.length ? 't-dimanche' : ''} title={g.remarques.join('\n')}>
                <td className="nowrap">{g.semaine ? `S${g.semaine}` : 'Hors tour'}<br /><small className="muted">{formatDate(g.du).slice(0, 5)} – {formatDate(g.au).slice(0, 5)}</small></td>
                <td>{g.commune}</td>
                <td>{g.zone}{g.secteur !== null && <small className="muted"> · secteur {g.secteur}</small>}</td>
                <td>
                  <strong>{g.pharmacie}</strong>
                  {g.permanence !== '24h/24' && <><br /><small className="muted">{g.permanence}</small></>}
                </td>
                <td>{g.titulaire}</td>
                <td className="nowrap">{g.telephones.map((t) => <div key={t}>{t}</div>)}</td>
                <td>{g.adresse}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visibles.length > 300 && <p className="muted center">300 premières lignes affichées sur {visibles.length} : toutes sont dans le fichier Excel.</p>}
        {visibles.length === 0 && <p className="muted center">Aucune garde ne correspond aux filtres.</p>}
      </div>

      {res.notes.length > 0 && (
        <details className="card pharma-ignored">
          <summary>Corrections faites automatiquement ({res.notes.length})</summary>
          <p className="muted">Numéros abrégés complétés, numéros mal saisis, cases vides… Ces notes sont aussi dans l’onglet « Synthèse ». Les lignes concernées sont surlignées dans le tableau.</p>
          <ul>
            {res.notes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </details>
      )}
      <LignesAVerifier lignes={res.ignored} />
    </>
  )
}

// ---------------------------------------------------------------- autres documents

function ApercuGenerique({ res, nom, etat, onTelecharger }: { res: ParseResult; nom: string; etat: string; onTelecharger: () => void }) {
  const [secteur, setSecteur] = useState('')
  const [type, setType] = useState('')
  const [recherche, setRecherche] = useState('')
  const gardes = useMemo(() => trierGardes(res.gardes), [res])
  const secteurs = useMemo(() => [...new Set(gardes.map((g) => g.secteur).filter(Boolean))].sort(), [gardes])
  const visibles = gardes.filter(
    (g) =>
      (!secteur || g.secteur === secteur) &&
      (!type || g.typeGarde === type || g.typeJour === type) &&
      (!recherche || `${g.pharmacie} ${g.ville} ${g.adresse} ${g.telephone}`.toLowerCase().includes(recherche.toLowerCase())),
  )
  const nbPharmacies = new Set(gardes.map((g) => `${g.pharmacie}|${g.telephone}`)).size
  const nbDates = new Set(gardes.map((g) => g.date)).size

  return (
    <>
      {gardes.length > 0 && (
        <>
          <div className="pharma-summary">
            <div>
              <h2>{res.titre || nom}</h2>
              <p className="muted">{nom}</p>
            </div>
            <BoutonExcel etat={etat} onClick={onTelecharger} />
          </div>

          <div className="pharma-stats">
            <div className="card"><strong>{gardes.length}</strong><span>gardes</span></div>
            <div className="card"><strong>{nbPharmacies}</strong><span>pharmacies</span></div>
            <div className="card"><strong>{nbDates}</strong><span>dates</span></div>
            <div className="card"><strong>{secteurs.length}</strong><span>secteurs</span></div>
            <div className="card"><strong>{res.ignored.length}</strong><span>lignes à vérifier</span></div>
          </div>

          <p className="muted">
            Le fichier Excel contient 5 onglets : <b>Gardes</b> (une ligne par garde, avec filtres), <b>Calendrier</b> (dates × secteurs),{' '}
            <b>Pharmacies</b> (annuaire et nombre de gardes), <b>À vérifier</b> et <b>Infos</b>.
          </p>

          <div className="pharma-filters">
            <select value={secteur} onChange={(e) => setSecteur(e.target.value)}>
              <option value="">Tous les secteurs</option>
              {secteurs.map((s) => <option key={s}>{s}</option>)}
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Toutes les gardes</option>
              <option>Jour</option>
              <option>Nuit</option>
              <option>24h/24</option>
              <option>Dimanche</option>
              <option>Jour férié</option>
            </select>
            <input className="search" placeholder="Rechercher une pharmacie, une ville…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          </div>

          <div className="card pharma-table-wrap">
            <table className="pharma-table">
              <thead>
                <tr>
                  <th>Date</th><th>Jour</th><th>Garde</th><th>Horaires</th><th>Secteur</th><th>Pharmacie</th><th>Adresse</th><th>Ville</th><th>Téléphone</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((g, i) => (
                  <tr key={i} className={`t-${g.typeJour === 'Jour férié' ? 'ferie' : g.typeJour === 'Dimanche' ? 'dimanche' : g.typeGarde === 'Nuit' ? 'nuit' : ''}`}>
                    <td>{formatDate(g.date)}</td>
                    <td>{g.jour}{g.ferie && <small className="muted"> ({g.ferie})</small>}</td>
                    <td><span className="pill">{g.typeGarde}</span></td>
                    <td>{g.horaires || '—'}</td>
                    <td>{g.secteur}</td>
                    <td><strong>{g.pharmacie}</strong></td>
                    <td>{g.adresse}</td>
                    <td>{[g.codePostal, g.ville].filter(Boolean).join(' ')}</td>
                    <td className="nowrap">{g.telephone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibles.length === 0 && <p className="muted center">Aucune garde ne correspond aux filtres.</p>}
          </div>
        </>
      )}
      <LignesAVerifier lignes={res.ignored} />
    </>
  )
}

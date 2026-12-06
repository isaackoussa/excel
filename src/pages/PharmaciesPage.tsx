import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { telechargerExcel, trierGardes } from '../lib/pharmacies/excel'
import { itemsToLines, parsePharmacies, type ParseResult } from '../lib/pharmacies/parse'
import { lirePdfNavigateur } from '../lib/pharmacies/pdf'

const EXEMPLE = '/exemples/pharmacies-de-garde-exemple.pdf'

const formatDate = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '—')

export function PharmaciesPage() {
  const [nom, setNom] = useState('')
  const [res, setRes] = useState<ParseResult | null>(null)
  const [etat, setEtat] = useState<'' | 'lecture' | 'export'>('')
  const [erreur, setErreur] = useState('')
  const [survol, setSurvol] = useState(false)
  const [secteur, setSecteur] = useState('')
  const [type, setType] = useState('')
  const [recherche, setRecherche] = useState('')
  const input = useRef<HTMLInputElement>(null)

  async function convertir(data: ArrayBuffer, fichier: string) {
    setEtat('lecture')
    setErreur('')
    setRes(null)
    setSecteur('')
    setType('')
    setRecherche('')
    try {
      const items = await lirePdfNavigateur(data)
      if (!items.some((i) => i.str.trim())) {
        setErreur('Ce PDF ne contient pas de texte : c’est probablement un scan (une image). Il faut d’abord le passer dans un logiciel de reconnaissance de caractères (OCR).')
        return
      }
      const r = parsePharmacies(itemsToLines(items))
      setNom(fichier)
      setRes(r)
      if (!r.gardes.length) setErreur('Aucune pharmacie reconnue dans ce PDF. Le texte trouvé est listé plus bas, dans « Lignes à vérifier ».')
    } catch (e) {
      console.error(e)
      setErreur('Impossible de lire ce fichier. Vérifiez que c’est bien un PDF non protégé par un mot de passe.')
    } finally {
      setEtat('')
    }
  }

  async function ouvrir(f: File | undefined) {
    if (!f) return
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      setErreur('Choisissez un fichier PDF.')
      return
    }
    await convertir(await f.arrayBuffer(), f.name)
  }

  async function exemple() {
    const r = await fetch(EXEMPLE)
    await convertir(await r.arrayBuffer(), 'pharmacies-de-garde-exemple.pdf')
  }

  function deposer(e: DragEvent) {
    e.preventDefault()
    setSurvol(false)
    void ouvrir(e.dataTransfer.files[0])
  }

  const gardes = useMemo(() => (res ? trierGardes(res.gardes) : []), [res])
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
          Déposez le planning des pharmacies de garde au format PDF. Chaque garde est rangée dans un tableau Excel :
          date, jour, type de garde (jour, nuit, 24h/24), dimanches et jours fériés, secteur, pharmacie, adresse, code postal, ville et téléphone.
          Le fichier reste sur votre ordinateur : rien n’est envoyé sur internet.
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
          <strong>{etat === 'lecture' ? 'Lecture du PDF…' : 'Glissez votre PDF ici, ou cliquez pour le choisir'}</strong>
          <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => void ouvrir(e.target.files?.[0])} />
        </div>
        <p className="center">
          <button type="button" className="link-button" onClick={() => void exemple()} disabled={etat !== ''}>
            Essayer avec un PDF d’exemple
          </button>{' '}
          · <a href={EXEMPLE} target="_blank" rel="noreferrer">voir ce PDF</a>
        </p>

        {erreur && <div className="form-error">{erreur}</div>}

        {res && gardes.length > 0 && (
          <>
            <div className="pharma-summary">
              <div>
                <h2>{res.titre || nom}</h2>
                <p className="muted">{nom}</p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={etat !== ''}
                onClick={async () => {
                  setEtat('export')
                  try {
                    await telechargerExcel(res, nom)
                  } finally {
                    setEtat('')
                  }
                }}
              >
                {etat === 'export' ? 'Préparation…' : 'Télécharger le fichier Excel'}
              </button>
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

        {res && res.ignored.length > 0 && (
          <details className="card pharma-ignored">
            <summary>Lignes à vérifier ({res.ignored.length})</summary>
            <p className="muted">Ces lignes du PDF n’ont pas été reconnues comme des gardes (titres, notes…). Elles sont aussi dans l’onglet « À vérifier » du fichier Excel.</p>
            <ul>
              {res.ignored.map((l, i) => (
                <li key={i}><small className="muted">p. {l.page}</small> {l.text}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  )
}

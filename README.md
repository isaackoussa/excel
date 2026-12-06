# Tableur Pro : Excel et VBA pour la finance et l’assurance

Application web d’apprentissage, sur le modèle des applis de langue : leçons courtes, exercices interactifs, points d’expérience, séries de jours, niveaux et badges.

## Contenu

6 modules, 30 leçons, plus de 130 exercices :

| Module | Niveau | Thèmes |
|---|---|---|
| Les bases d’Excel | Débutant | Cellules, formules, SOMME/MOYENNE…, références `$`, SI/ET/OU, pourcentages |
| Analyser un portefeuille d’assurance | Intermédiaire | NB.SI, SOMME.SI.ENS, RECHERCHEV/X, ratio S/P, tableaux croisés dynamiques |
| Mathématiques financières | Intermédiaire | VC, VA, VPM, tableau d’amortissement, VAN, TRI |
| Modélisation financière | Avancé | Structure d’un modèle, projection du compte de résultat, DCF, scénarios et sensibilités, business plan d’un assureur |
| Actuariat et assurance | Avancé | Prime pure, tables de mortalité, valeurs actuelles probables, Chain Ladder |
| VBA : automatiser Excel | Avancé | Macros, variables, Range/Cells, boucles, fonctions personnalisées, reporting |

**Types d’exercices**
- **Formule** : un mini-tableur dans le navigateur. L’élève tape une vraie formule (noms français ou anglais, `;` ou `,`), qui est calculée et vérifiée. On peut cliquer sur une cellule pendant la saisie pour insérer sa référence, comme dans Excel. Certaines formules sont recopiées vers le bas pour vérifier l’usage des `$`.
- **QCM**, **code VBA à trous**, **lignes de code à remettre dans l’ordre**.
- **Exercice sur fichier** : l’élève télécharge un `.xlsx` (portefeuille de 400 contrats, 140 sinistres, table de mortalité, triangle de règlements, emprunt, business plan d’un assureur), travaille dans son propre Excel et saisit le résultat.

Les données sont fictives mais générées de façon déterministe : les réponses attendues correspondent toujours aux fichiers téléchargés.

## Développement

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # moteur de formules, cohérence de chaque exercice, progression
npm run build
```

Sans configuration Supabase, l’application tourne en **mode démo** : la « connexion » ne demande pas de mot de passe et la progression est stockée dans le navigateur.

## Mise en production

### 1. Supabase (comptes et sauvegarde de la progression)

1. Créez un projet gratuit sur [supabase.com](https://supabase.com).
2. **SQL Editor** > New query : collez le contenu de [`supabase/schema.sql`](supabase/schema.sql) puis cliquez sur **Run**.
3. **Authentication > URL Configuration** :
   - *Site URL* : l’adresse Netlify, par exemple `https://votre-site.netlify.app`
   - *Redirect URLs* : ajoutez `https://votre-site.netlify.app/**`
4. **Project Settings > API** : notez l’URL du projet et la clé publique `anon`.

Les emails (confirmation d’inscription, mot de passe oublié) sont envoyés par Supabase. Leur texte se personnalise dans **Authentication > Email Templates**. Pour un volume réel, configurez votre propre SMTP (**Authentication > SMTP Settings**), car le service intégré est limité à quelques emails par heure.

### 2. Netlify

1. **Add new site > Import an existing project** : choisissez ce dépôt GitHub. Le fichier `netlify.toml` fournit déjà la commande de build et la redirection des routes.
2. **Site configuration > Environment variables** : ajoutez
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Relancez un déploiement.

La clé `anon` est publique par conception : la sécurité repose sur les règles RLS du schéma, qui ne laissent chaque utilisateur lire et modifier que son propre profil.

## Offre payante (à venir)

La table `profiles` contient une colonne `plan` (`free` ou `premium`) que l’utilisateur ne peut pas modifier lui-même. Pour lancer une offre payante, il suffira de :
1. marquer les modules premium dans `src/content/modules/*.ts` et vérifier `user.plan` avant d’ouvrir une leçon ;
2. brancher un paiement (Stripe Checkout, par exemple) dont le webhook, exécuté côté serveur (fonction Netlify) avec la clé `service_role`, passe `plan` à `premium`.

## Structure

```
src/
  content/          leçons et exercices (un fichier par module), mémo des fonctions
  lib/formula/      moteur de formules Excel (analyse, calcul, fonctions FR/EN)
  lib/check.ts      correction des exercices
  lib/datasets.ts   jeux de données et export .xlsx
  lib/progress.ts   XP, séries, niveaux, badges, déverrouillage
  lib/auth.tsx      comptes (Supabase ou mode démo)
  components/       mini-tableur, exercices, blocs de code
  pages/            accueil, connexion, parcours, leçon, ressources, bac à sable, profil
supabase/schema.sql
```

Pour ajouter une leçon, ajoutez un objet dans le module voulu : `npm test` vérifie automatiquement que chaque solution est juste et que chaque exercice est cohérent.

## Outil : pharmacies de garde, du PDF à Excel

Page publique `/pharmacies-de-garde` (sans connexion). On dépose un ou plusieurs PDF de tour de garde et on télécharge un classeur Excel rangé. Les PDF sont lus dans le navigateur avec pdf.js : ils ne sont envoyés à aucun serveur.

### Tours de garde de l’UNPPCI (Côte d’Ivoire)

Reconnus automatiquement (« TOUR DE GARDE … SEMAINE DU … PHCIE … »), pour Abidjan comme pour les villes de l’intérieur. On peut déposer les deux PDF du mois ensemble.

**Ce qui est lu** : semaines, communes (« SECTION DE … »), zones ou quartiers (intertitres), secteurs de Yopougon, nom de la pharmacie (« PHCIE » devient « PHARMACIE »), titulaire, jusqu’à 4 téléphones, adresse et repères, horaires de permanence particuliers, et les « SOUS SECTION » de l’intérieur avec leurs propres périodes.

**Corrections automatiques**, toutes listées dans la synthèse : numéros abrégés complétés (« 27 24 49 12 63 / 12 60 » → 27 24 49 12 60), numéros coupés ou écrits avec des tirets recollés, numéro à 12 chiffres corrigé, case vide d’un secteur signalée.

**Le classeur** reprend la présentation du classeur de référence : onglet *Synthèse* (gardes par commune et par semaine, calculées par `NB.SI.ENS`, et notes), *Toutes les gardes* (tableau Excel filtrable), un onglet par semaine (*S1* à *S4*), et si besoin *Hors tour* et *À vérifier*.

**Vérification sur les vrais documents** : placez les PDF du mois et le classeur de référence dans `documents-reels/` (dossier ignoré par git, car ces documents contiennent de vrais noms et numéros), lancez `npm test`, puis `python3 scripts/comparer_reference.py documents-reels/Tour_de_garde_pharmacies_Decembre_2026.xlsx documents-reels/produit_abidjan.xlsx`. Sur décembre 2026, les 479 gardes d’Abidjan sont identiques au classeur de référence, à 3 cellules près, où le convertisseur nettoie une coquille du PDF (« MME.LATTE » → « MME. LATTE », etc.). Les 336 gardes de l’intérieur sont toutes lues.

### Autres documents (présentation française classique)

**Ce qui est reconnu** : dates (« Samedi 5 décembre 2026 », « 05/12/2026 »), secteurs ou zones, nom de la pharmacie, adresse, code postal, ville, téléphone (normalisé en `01 23 45 67 89`) et horaires (`19h00 - 9h00`, `de 20h à 8h`, `24h/24`). Les PDF en tableau (avec ou sans ligne d’en-tête) et en texte libre sont gérés.

**Ce qui est calculé** : jour de la semaine, type de garde (jour, nuit, 24h/24), type de jour (semaine, samedi, dimanche, jour férié, avec le nom du férié, Pâques compris).

**Le classeur Excel** :

| Onglet | Contenu |
|---|---|
| Gardes | une ligne par garde, triée par date, filtres, couleurs pour les nuits, dimanches et fériés |
| Calendrier | une ligne par date et type de garde, une colonne par secteur |
| Pharmacies | annuaire sans doublon, avec le nombre de gardes calculé par `NB.SI.ENS` |
| À vérifier | lignes du PDF non reconnues et gardes incomplètes |
| Infos | source, date de conversion, totaux, légende des couleurs |

Exemple : [`public/exemples/pharmacies-de-garde-exemple.pdf`](public/exemples/pharmacies-de-garde-exemple.pdf) (données fictives, régénéré par `scripts/generer_pdf_exemple.py`) et le résultat [`public/exemples/pharmacies-de-garde-exemple.xlsx`](public/exemples/pharmacies-de-garde-exemple.xlsx).

**Limites** : un PDF scanné (image) doit d’abord passer par un OCR. Chaque département a sa mise en page : si un vrai PDF est mal lu, ajoutez-le comme cas de test dans `src/lib/pharmacies/parse.test.ts` et ajustez `parse.ts`.

Code : `src/lib/pharmacies/` (`pdf.ts` lecture, `unppci.ts` et `excelCI.ts` pour le format UNPPCI, `parse.ts` et `excel.ts` pour les autres documents) et `src/pages/PharmaciesPage.tsx`.

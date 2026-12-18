# Splash · suivi des pitchs, scripts et tournages

Un site web pour remplacer le Sheet « [M4] SPLASH – Référentiel pitchs & scripts ».
Trois profils : **Prod** (M4), **Auteur·e**, **FTV**. Chaque profil a ses propres droits.

- `src/` : le site (Vite, JavaScript sans framework, `@supabase/supabase-js`).
- `supabase/migrations/…_init.sql` : la base de données, les droits par profil et le stockage des scripts.
- `seed.sql` (hors dépôt, il contient les données du Sheet) : l'import des 137 lignes, à exécuter une seule fois.

## Hébergement

| Brique | Service | Rôle |
|---|---|---|
| Base de données, comptes, fichiers | **Supabase** | Postgres, connexion par lien email, stockage privé des PDF |
| Site (les pages) | **Vercel** ou **Netlify** | Supabase ne sert pas de site web ; Vercel/Netlify le font gratuitement et se branchent sur GitHub |

Pour l'application, je recommande Next.js ou SvelteKit avec `@supabase/supabase-js`. La maquette sert de cahier des charges visuel.

## Qui voit quoi

| | Prod M4 | Auteur·e | FTV |
|---|---|---|---|
| Épisodes | tous | les siens (signés ou à retravailler par lui/elle) | seulement ceux qui lui ont été envoyés |
| Statut M4 | lit et modifie | lit | ne voit pas |
| Statut FTV | modifie | lit | décide via le bouton « Votre décision » |
| Déposer une version | oui | sur ses textes | non |
| Télécharger un script | tout | ses textes | les versions envoyées uniquement |
| Notes | toutes, choisit la visibilité | les siennes + celles ouvertes aux auteur·es | les siennes + celles ouvertes à FTV |
| Envoyer à FTV | oui | non | — |
| Planning de tournage | gère | voit ses tournages | non |
| Dépouillement | gère | lit (ses textes) | non |
| Proposer un pitch | oui | oui (signé automatiquement) | non |

Ces droits sont appliqués **dans la base** par des règles de sécurité par ligne (RLS), pas seulement à l'écran. Une personne qui bricolerait le site ne pourrait pas lire plus que ce que son profil autorise. Les droits ont été testés sur un Postgres local : l'auteure voit 21 épisodes, FTV en voit 98 et aucune note interne, une auteure ne peut pas changer un statut, et FTV n'accède qu'aux fichiers qui lui ont été envoyés.

## Comment on dépose et on garde les scripts

1. **Le Google Doc reste l'atelier.** Un doc par épisode, un onglet par version, comme aujourd'hui. Son lien est enregistré dans la fiche.
2. **Une version déposée est figée.** Quand un texte est prêt, on dépose son PDF (ou on colle le lien de l'onglet) dans la fiche. Le site lui donne le numéro suivant (V3 → V4) et le range dans `scripts/<épisode>/v4-….pdf`. Personne ne peut écraser ni effacer une version, sauf la prod.
3. **On envoie une version précise à FTV.** Chaque envoi enregistre la version, le lot (« Round 3 · 2ème batch ») et la date. FTV ne voit que ce qui lui a été envoyé.
4. **FTV répond dans le site.** Sa décision date le retour. Le statut, la date de validation et le délai de réponse se mettent à jour tout seuls.

Le stockage Supabase accepte les formats suivants : PDF, Word, LibreOffice, Final Draft et texte, jusqu'à 20 Mo par fichier.

## Dates suivies automatiquement

- **Envoi** et **retour** de chaque envoi, d'où le délai de réponse et la mention « en lecture depuis X jours ».
- **Date de validation** : la date du premier « Accepté » de FTV.
- **Dépôt** de chaque version : qui a déposé et quand.
- **Historique** : tout changement de statut, d'étape ou d'attribution, avec l'auteur du changement et la date.
- Le **jour de tournage** et les dates de chaque session.

## Tournage et dépouillement (étape suivante)

- **Session de tournage** : un nom, des dates, un lieu, un·e réal et un statut (à planifier, planifiée, confirmée, tournée).
- **Tournage d'un épisode** : sa session, son jour, son ordre de passage, et un·e réal propre si ce n'est pas celui ou celle de la session.
- **Dépouillement** : des séquences (décor, INT/EXT, jour/nuit, durée), puis pour chacune des éléments classés par catégorie (rôles, figuration, décors, accessoires, costumes, maquillage, véhicules, effets, son). Le site cumule les besoins par session pour lancer le casting, les repérages et les achats.
- Les réals, comédien·nes et l'équipe sont des **intervenants** : ils n'ont pas besoin de compte.

## Mise en route

### 1. Supabase (une seule fois)
1. *SQL Editor* → coller tout `supabase/migrations/20261218000000_init.sql` → **Run**.
2. Toujours dans *SQL Editor* → coller `seed.sql` (fourni à part) → **Run** (les 137 lignes du Sheet).
3. *Authentication → URL Configuration* : **Site URL** = l'adresse Netlify du site (ex. `https://splash-m4.netlify.app`) ; l'ajouter aussi dans **Redirect URLs**.
4. Se connecter une première fois sur le site avec son email, puis dans *SQL Editor* :
   `update public.profils set role = 'prod', actif = true where email = 'ton.email@exemple.fr';`
   Ensuite tout se gère dans l'onglet **Équipe** du site.

### 2. Netlify
1. *Add new site → Import an existing project → GitHub →* `Simeuhon/SPLASH`. Netlify lit `netlify.toml` (build `npm run build`, dossier `dist`).
2. *Site configuration → Environment variables* :
   - `VITE_SUPABASE_URL` = `https://sciepkkguaorvqifclot.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = la clé `sb_publishable_…`
3. *Deploys → Trigger deploy*. Chaque modification poussée sur GitHub republie le site.

### 3. Inviter l'équipe
Envoyer l'adresse du site. Chacun se connecte avec son email (lien magique, sans mot de passe) et apparaît dans **Équipe** en attente : choisir son profil, le lier à sa signature d'auteur·e, cliquer **Activer**.

### En local
```bash
npm install
cp .env.example .env.local   # puis renseigner les deux valeurs
npm run dev
```

## Données importées à vérifier

- SPL-042, 043, 044, 045 et 104 : « Choisir un staut » est devenu « à définir ».
- SPL-043 et SPL-045 : étape Script, mais pas de lien de script.
- Les envois importés n'ont pas de date : le délai de réponse ne compte qu'à partir des prochains envois.
- Les liens « Pitch ↗ » et « Script ↗ » du Sheet ne sont pas encore importés : à compléter dans les fiches, ou par un import complémentaire.

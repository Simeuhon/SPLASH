# Splash · suivi des pitchs, scripts et tournages

Un site web pour remplacer le Sheet « [M4] SPLASH – Référentiel pitchs & scripts ».
Quatre profils : **Admin**, **Prod** (M4), **Auteur·e**, **FTV**. Chaque profil a ses propres droits. L'admin a tous les droits de la prod et gère en plus les comptes et les invitations.

- `src/` : le site (Vite, JavaScript sans framework, `@supabase/supabase-js`).
- `supabase/migrations/` : la base de données, les droits par profil et le stockage des scripts (un fichier par déploiement, nommé `AAAAMMJJHHMMSS_deploiement_nX.sql`, à exécuter dans l'ordre).
- `netlify/functions/inviter.mjs` : l'envoi des invitations, seul endroit qui utilise la clé secrète Supabase.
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
| Pages | Accueil, Scripts, FTV, Planning*, Dépouillement*, Équipe | Accueil, Scripts, Mes scripts | Accueil, FTV |
| Fiches | toutes, modifie tout | toutes en lecture ; modifie les siennes (titre, résumé, liens, versions) | seulement celles transmises |
| Déplacer une fiche (étape) | oui, toutes les colonnes | les siennes, entre Idée, Pitch et Script | non |
| Statut M4 | lit et modifie | lit | ne voit pas |
| Statut FTV | modifie | lit | le choisit dans la fiche (Accepté, À retravailler, Pour plus tard, Refusé) |
| Deadline, réal, monteur·se | modifie | lit | réal et monteur·se sur les cartes |
| Commentaires | tous, choisit « interne » ou « + auteur·e » | sur ses fiches seulement | uniquement ceux de FTV |
| Envoyer à FTV | oui | non | — |
| Proposer un pitch | oui | oui (signé automatiquement) | non |
| Inviter, activer, désactiver | auteur·es et FTV | non | non |
| Profils, lien compte ↔ profil d'auteur·e, comptes prod / admin | admin seulement | non | non |
| Auteur·es d'un texte (un ou plusieurs) | ajoute et retire dans la fiche | lit | lit |
| Demander une invitation | page Équipe (prod → mail aux admins) | bouton en haut | bouton en haut |
| Signaler un problème | oui | oui | oui |

\* Planning et Dépouillement : pages à venir.

L'admin a tout ce que la prod a, plus : inviter tous les profils, changer le profil d'un compte (y compris nommer d'autres admins), lier un compte à un profil d'auteur·e, activer ou désactiver les comptes prod et admin. Il reste toujours au moins un admin actif, et un compte marqué « protégé » ne change jamais depuis le site.

Étapes d'une fiche : Idée → Pitch → Script → À tourner → Montage → Diffusé. La deadline posée dans une fiche vaut pour l'étape en cours ; elle disparaît des cartes quand la fiche change d'étape.

Ces droits sont appliqués **dans la base** par des règles de sécurité par ligne (RLS), pas seulement à l'écran. Une personne qui bricolerait le site ne pourrait pas lire plus que ce que son profil autorise. Les droits ont été testés sur un Postgres local : une auteure ne voit les notes que de ses fiches, FTV ne voit que les commentaires de FTV, une auteure ne peut pas changer un statut, et FTV n'accède qu'aux fichiers qui lui ont été envoyés.

## Comment on dépose et on garde les scripts

1. **Les textes sont des Google Docs.** Un doc par script (ou un onglet par version). Le lien du pitch et celui du script sont enregistrés dans la fiche.
2. **Chaque version garde son lien.** Quand un texte est prêt, on colle le lien du doc (ou de son onglet) dans la fiche. Le site lui donne le numéro suivant (V3 → V4). On n'écrase pas une version, on en dépose une nouvelle.
3. **PDF ↓** à côté de chaque lien de script télécharge l'état actuel du doc en PDF (export Google). Il faut avoir accès au doc avec son compte Google : partager les scripts avec les personnes concernées, ou « tous les utilisateurs disposant du lien ». Les fichiers Word importés dans Drive ne s'exportent pas ainsi.
4. **On envoie une version précise à FTV.** Chaque envoi enregistre la version, le lot (« Round 3 · 2ème batch ») et la date. FTV ne voit que ce qui lui a été envoyé.
5. **FTV répond dans le site.** Sa décision date le retour. Le statut, la date de validation et le délai de réponse se mettent à jour tout seuls.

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
1. *SQL Editor* : exécuter, dans l'ordre, chaque fichier de `supabase/migrations/` (une requête par fichier, **Run**).
2. *SQL Editor* : coller `seed.sql` (fourni à part) → **Run** (les 137 lignes du Sheet).
3. *Authentication → URL Configuration* : **Site URL** = l'adresse Netlify du site ; l'ajouter aussi dans **Redirect URLs**.
4. *Authentication → Sign In / Providers* : désactiver **Allow new users to sign up** (on n'entre que sur invitation).
5. *Authentication → Emails → SMTP Settings* : brancher un serveur d'envoi (le service intégré n'écrit qu'aux membres de l'équipe Supabase).
6. *Authentication → Emails → Templates* (textes prêts dans `supabase/templates/`, objet indiqué en tête de chaque fichier) :
   - **Invite user** : le lien doit pointer vers `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=invite`
   - **Reset password** : `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=recovery`
7. Premier admin, dans *SQL Editor*, une fois son compte créé (puis `set protege = true` pour verrouiller ce compte) :
   `update public.profils set role = 'admin', actif = true where email = 'ton.email@exemple.fr';`

### 2. Netlify
1. *Add new site → Import an existing project → GitHub →* `Simeuhon/SPLASH`. Netlify lit `netlify.toml` (build `npm run build`, dossier `dist`, fonctions `netlify/functions`).
2. *Site configuration → Environment variables* :
   - `VITE_SUPABASE_URL` = `https://sciepkkguaorvqifclot.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = la clé `sb_publishable_…`
   - `SUPABASE_SECRET_KEY` = la clé `sb_secret_…` (sans préfixe `VITE_` : elle reste côté serveur, jamais dans le site)
   - `SMTP_USER` = le compte Gmail d'envoi, `SMTP_PASS` = son mot de passe d'application (le même que dans Supabase)
   - `MAIL_FROM` = l'expéditeur affiché, par exemple `Splash <splash@…>` (alias du compte)
   - `SIGNALEMENT_A` = l'adresse qui reçoit les « Signaler un problème »
3. *Deploys → Trigger deploy*. Chaque modification poussée sur GitHub republie le site.

### 3. Comptes
- **Inviter** : onglet **Équipe** → email, profil (et profil d'auteur·e pour un admin) → **Envoyer l'invitation**. La prod envoie celles des auteur·es et de FTV ; le reste, et les demandes des auteur·es et de FTV (bouton « Demander une invitation »), part en mail aux admins.
- **Auteur·es** : une fiche peut en avoir plusieurs (fiche → « + ajouter… »). Un profil d'auteur·e lié à un compte retrouve ses textes dans « Mes scripts ».
- **La personne invitée** reçoit un mail, indique son prénom, son nom et choisit son mot de passe : elle arrive directement sur le site, avec son profil.
- **Connexion** : email + mot de passe. Case « Rester connecté·e » cochée : 10 jours sur cet appareil, puis le mot de passe est redemandé. Non cochée : la session s’arrête à la fermeture de Splash (dernier onglet ou navigateur fermé). Lien « Mot de passe oublié » sur la page de connexion.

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

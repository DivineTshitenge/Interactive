# Supabase : comptes, sauvegardes et fichiers

Supabase fournit les comptes joueurs (Auth), les profils et les sauvegardes (PostgreSQL) et le stockage des illustrations (Storage).
Sans configuration, l'application reste jouable et garde la progression dans le navigateur.

## Mise en place

### 1. Variables d'environnement

Copiez `.env.example` vers `.env.local`, puis renseignez les valeurs trouvées dans **Project Settings › API Keys** :

| Variable | Contenu | Obligatoire |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet (`https://<ref>.supabase.co`) | Oui |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé publique `sb_publishable_…` (recommandée) ou ancienne clé `anon` | Oui |
| `SUPABASE_SECRET_KEY` | Clé secrète `sb_secret_…` ou ancienne clé `service_role` | Seulement pour `npm run assets:upload` |
| `SUPABASE_TEST_EMAIL_DOMAIN` | Domaine des comptes créés par `npm run test:live` | Non |
| `SUPABASE_TEST_EMAIL`, `SUPABASE_TEST_PASSWORD` | Compte de test dédié pour `npm run test:live` | Non |

- Supabase abandonne les anciennes clés `anon` et `service_role` début 2027. La clé `sb_publishable_…` se place dans `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- L'ancien nom `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` reste lu si `NEXT_PUBLIC_SUPABASE_ANON_KEY` est vide.
- Les variables `NEXT_PUBLIC_` sont figées à la compilation : relancez `npm run dev` ou `npm run build` après toute modification.
- `next.config.ts` refuse de démarrer si une clé secrète se trouve dans une variable `NEXT_PUBLIC_`.

### 2. Migrations SQL

Appliquez les fichiers de `supabase/migrations/` dans l'ordre, une seule fois chacun.

**Avec le tableau de bord** : ouvrez le **SQL Editor**, collez le contenu d'un fichier, cliquez sur **Run**, puis passez au suivant.

**Ou avec la CLI Supabase (v3)** :

```bash
npx supabase login
npx supabase link
npx supabase db push --remote
```

Choisissez une seule méthode. Les migrations appliquées dans le SQL Editor ne sont pas connues de la CLI.

| Fichier | Contenu |
| --- | --- |
| `20261231004500_create_profiles.sql` | Table `profiles`, création automatique du profil à l'inscription, rattrapage des comptes existants |
| `20261231004600_create_story_progress.sql` | Tables `story_progress` et `story_progress_backups`, contrôle de révision, fonction `save_story_progress` |
| `20261231004700_create_storage_buckets.sql` | Bucket public `story-assets` (images, 10 Mo maximum) |
| `20261231020000_create_admin_roles.sql` | Rôles d'administration du Studio |
| `20261231020100_create_studio_content.sql` | Contenu du Studio, publication et catalogue public |
| `20261231020200_create_media_library.sql` | Médiathèque, formats audio et limite de 20 Mo |

Pour nommer un administrateur, voir [STUDIO.md](STUDIO.md).

### 3. Authentification

Dans le tableau de bord Supabase :

1. **Authentication › Sign In / Providers** : activez **Allow anonymous sign-ins**.
2. Au même endroit, vérifiez que le fournisseur **Email** et **Allow new users to sign up** sont actifs. Fixez la longueur minimale du mot de passe à 8 caractères.
3. **Authentication › URL Configuration** :
   - **Site URL** : l'adresse principale du site (`http://localhost:3000` en développement).
   - **Redirect URLs** : ajoutez `http://localhost:3000/**` et, si le port 3000 est occupé, `http://localhost:3001/**`. Ajoutez aussi `http://<IP locale>:3000/**` pour tester depuis un téléphone, puis `https://votre-domaine/**` en production.
4. **Authentication › Emails › SMTP Settings** : branchez un serveur SMTP avant d'ouvrir le site au public. Le service intégré n'envoie que 2 e-mails par heure et seulement aux membres de votre équipe Supabase. Pendant le développement, vous pouvez désactiver **Confirm email** dans le fournisseur Email.

Les modèles d'e-mail par défaut suffisent. L'option **Allow manual linking** n'est pas nécessaire pour associer une adresse e-mail à un compte invité.

### 4. Illustrations

Ajoutez `SUPABASE_SECRET_KEY` dans `.env.local`, lancez `npm run assets:upload`, puis retirez la clé.
Vous pouvez aussi déposer le contenu de `public/assets/` dans le bucket `story-assets` depuis le tableau de bord, en gardant la même arborescence.

### 5. Vérification

```bash
npm run supabase:check   # lecture seule : réglages d'authentification, tables, droits, bucket
npm run test:live        # crée des utilisateurs de test ; à lancer sur un projet de développement
```

Si la confirmation par e-mail est active, `test:live` ignore l'inscription et la conversion. Fournissez `SUPABASE_TEST_EMAIL` et `SUPABASE_TEST_PASSWORD` d'un compte dédié pour couvrir la connexion et la synchronisation : les tests y écrivent des sauvegardes fictives.
Pour exécuter tous les scénarios, désactivez **Confirm email** et renseignez `SUPABASE_TEST_EMAIL_DOMAIN`.
Supprimez ensuite les utilisateurs de test dans **Authentication › Users**.

## Sécurité

RLS est activé sur toutes les tables. Le rôle `anon` (visiteur sans session) n'a aucun droit sur les tables des joueurs. Les droits du Studio sont décrits dans [STUDIO.md](STUDIO.md). Les comptes invités utilisent le rôle `authenticated`.

| Politique | Table | Opération | Condition |
| --- | --- | --- | --- |
| `profiles_select_own` | `profiles` | SELECT | `auth.uid() = id` |
| `profiles_update_own` | `profiles` | UPDATE | `auth.uid() = id` (avant et après) |
| `story_progress_select_own` | `story_progress` | SELECT | `auth.uid() = player_id` |
| `story_progress_insert_own` | `story_progress` | INSERT | `auth.uid() = player_id` |
| `story_progress_update_own` | `story_progress` | UPDATE | `auth.uid() = player_id` (avant et après) |
| `story_progress_backups_select_own` | `story_progress_backups` | SELECT | `auth.uid() = player_id` |

- Le profil est créé par un déclencheur SQL. Le joueur ne peut modifier que `display_name`.
- Aucune suppression de données de joueur n'est permise depuis le navigateur. Supprimer un utilisateur dans Supabase efface ses données en cascade.
- `story-assets` est lisible par URL. Les administrateurs écrivent sous `media/` ; ailleurs, seul un détenteur de la clé secrète peut écrire.
- La session est gérée dans le navigateur pour rester compatible avec l'export statique mobile. La protection repose entièrement sur la base.
- Une sauvegarde est produite par le client et peut être falsifiée par son propriétaire. Toute récompense devra être validée côté serveur.

## Fonctionnement

**Comptes** (`src/services/auth/`). Un visiteur joue avec des sauvegardes locales. Le bouton « Continuer en invité » ouvre une session anonyme Supabase.
La conversion associe une adresse e-mail au même identifiant ; le mot de passe est choisi après confirmation de l'adresse.
Si l'invité se connecte à un compte existant, ses parties sont mises de côté sur l'appareil et proposées à la reprise.

**Écriture** (`supabase-repository.ts`). `save_story_progress` verrouille la ligne et n'écrit que si la révision attendue correspond à la révision courante.
Un déclencheur impose la même règle aux écritures directes. L'identifiant `write_id` permet de rejouer une requête dont la réponse s'est perdue.
Les fins découvertes sont toujours conservées.

**Hors ligne** (`sync-repository.ts`). Chaque sauvegarde est d'abord écrite sur l'appareil, puis envoyée. Les envois en attente sont retentés toutes les 20 secondes et au retour du réseau.
En cas de conflit, les deux versions sont gardées jusqu'au choix du joueur.

**Migration** (`migration.ts`). Les sauvegardes locales sont comparées à celles du compte. Rien n'est écrit sans l'accord du joueur.
La copie locale n'est retirée qu'après confirmation du serveur et archivage sur l'appareil.
Une version distante remplacée est copiée dans `story_progress_backups` (10 dernières par histoire). Ces copies se restaurent depuis le profil.

## Entretien

Supabase ne supprime pas les comptes invités abandonnés. La connexion anonyme est limitée à 30 créations par heure et par adresse IP.
Pour faire le ménage, dans le SQL Editor (irréversible) :

```sql
delete from auth.users where is_anonymous is true and created_at < now() - interval '90 days';
```

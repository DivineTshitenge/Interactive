# Architecture d'Interactive Stories

## Principe

```
src/app  →  src/components  →  src/data  →  src/services
                  ↓                ↓
             src/engine  ←→  src/domain
```

- `src/engine` : logique de jeu en TypeScript pur, sans React ni Next.js.
- `src/domain` : modèles métier (histoires, personnages, joueur).
- `src/data` : accès aux données derrière des interfaces (`repositories.ts`).
- `src/services` : intégrations externes (Supabase, stockage des illustrations, authentification, appareil).
- `src/studio` : logique du Studio d'administration (modèle, édition du scénario, validation, enregistrement automatique).
- src/components : interface, rangée par domaine fonctionnel.
- `src/app` : routes. `(app)` contient les pages avec navigation ; `lire`, `lecture` et `admin` ont leur propre mise en page.

## Moteur de jeu

| Module | Rôle |
| --- | --- |
| `engine/narrative` | Format (`types.ts`), déroulement (`startChapter`, `advance`, `choose`), scènes et validation (`validateNarrative`) |
| `engine/dialogue` | Préparation des répliques, variantes, mise en avant du personnage qui parle |
| `engine/choices` | Conditions, effets, disponibilité des choix et description des conséquences |
| `engine/memory` | Variables typées, événements et souvenirs de personnages |
| `engine/stats` | Statistiques numériques bornées |
| `engine/relationships` | Statistiques relationnelles par personnage |
| `engine/progression` | Partie complète sur plusieurs chapitres, reprise et rejouabilité |
| `engine/wardrobe` | Composition des tenues et empilement des calques |
| `engine/economy` | Types du portefeuille et du journal des transactions |

### Format d'une histoire

Chaque histoire possède un `StoryNarrative` autonome (`src/data/local/seed/narratives/<id>.json`) :
statistiques du joueur, statistiques relationnelles, fins et chapitres.
Un chapitre contient des scènes, et chaque scène un graphe de nœuds (`dialogue`, `choice`, `branch`, `end`).

Un lien `next` vise un nœud de la scène (`"n2"`), une autre scène (`{ "sceneId": "loge" }`) ou une fin (`{ "endingId": "duo" }`).

| Conséquence | Effet |
| --- | --- |
| Relation | `{ "type": "relationship", "characterId": "junior", "stat": "trust", "delta": 10 }` |
| Statistique | `{ "type": "stat", "stat": "audacity", "delta": 2 }` (ou `"value"`) |
| Débloquer une scène `locked` | `{ "type": "unlock_scene", "sceneId": "loge" }` |
| Fermer une possibilité | `{ "type": "close_path", "pathId": "police" }`, qui bloque les choix et scènes portant ce `pathId` |
| Déclencher une fin | `{ "type": "trigger_ending", "endingId": "depart" }` |
| Mémoriser un drapeau | `{ "type": "set_flag", "flag": "verite", "value": true }` |
| Variable d'histoire | `{ "type": "set_variable", "variable": "tension", "delta": 1 }` ou `"value"` |
| Événement | `{ "type": "record_event", "eventId": "lettre-ouverte" }` |
| Souvenir | `{ "type": "grant_knowledge", "factId": "secret", "characterId": "lea", "source": "told" }` (`witnessed`, `told` ou `present`). Un personnage absent de la scène ne l'apprend pas. |

Les champs `variables`, `events` et `facts` du `StoryNarrative` sont facultatifs : les histoires déjà publiées restent valides. Les statistiques et relations restent exposées comme variables.

Un dialogue peut porter des `variants` : la première dont les conditions passent est jouée, sinon le texte de repli. Un choix peut porter `important` : le lecteur affiche alors un repère discret, sans exposer les conséquences.

Les conditions portent sur ces mêmes éléments, sur les scènes visitées, sur les choix passés (y compris d'un autre chapitre), sur une variable, un événement survenu ou un personnage qui connaît un fait, et se combinent avec `any` et `not`.
Une scène verrouillable atteinte autrement que par un choix doit déclarer `fallbackSceneId`.

Les nouveaux scénarios s'écrivent dans le Studio ([STUDIO.md](STUDIO.md)). Pour ajouter un scénario embarqué : créer le fichier JSON, l'inscrire dans `narratives/index.ts`, passer les chapitres concernés à `isAvailable: true`, puis lancer `npm test`.

### Progression et sauvegardes

`StoryProgress` retient le chapitre et la scène en cours, les chapitres terminés et les fins obtenues.
Son `checkpoint` contient les choix, relations, statistiques, scènes débloquées, voies fermées, variables, événements et souvenirs, conservés d'un chapitre à l'autre.
`chapterEntries` garde l'état à l'entrée de chaque chapitre pour pouvoir le rejouer.

Chaque partie (`story_playthroughs`) a son propre état. Deux parties du même joueur ne partagent ni relations, ni souvenirs, ni position. Les fins déjà obtenues restent au niveau du joueur et de l'histoire. `apply_playthrough_choice` (Postgres) verrouille la partie, vérifie le nœud et le choix, applique uniquement les effets déclarés, puis écrit choix, variables, événements et souvenirs dans la même transaction. Les visiteurs sans compte suivent le même modèle en local.

`src/data/progress/` :

- `types.ts` : contrat asynchrone `ProgressRepository` et enveloppe versionnée `SaveRecord`.
- `index.ts` : choix de la source selon le joueur (visiteur ou compte).
- `local-repository.ts` : sauvegardes des visiteurs, dans le `localStorage` du navigateur.
- `supabase-mapping.ts` : conversion vers la table `story_progress`.
- `supabase-repository.ts` : lecture et écriture dans Supabase, par la fonction SQL `save_story_progress`.
- `sync-repository.ts` : copie sur l'appareil, envoi différé et gestion des conflits.
- `migration.ts` et `compare.ts` : reprise des sauvegardes locales et comparaison de versions.
- `serialize.ts` : validation des données relues.
- `store.ts` : cache observable et file d'écriture.

Une sauvegarde écrite par le client peut être falsifiée : toute récompense liée à la progression devra être validée côté serveur.

## Personnages en calques

Tous les calques partagent un gabarit de 400 × 1000 (`CHARACTER_CANVAS`).
Un article peut fournir plusieurs calques, par exemple `hair_back` et `hair_front` pour des tresses.
`composeLayers` assemble et trie les calques ; `LayeredCharacter` les affiche.

Pour de vraies illustrations, exportez chaque calque en WebP ou PNG transparent au même format (par exemple 800 × 2000) et dans la même pose.

## Supabase

La mise en place, les migrations et les politiques RLS sont décrites dans [SUPABASE.md](SUPABASE.md).

- `src/services/supabase/` : configuration et client du navigateur.
- `src/services/auth/` : comptes, sessions et erreurs traduites. ccess.ts interroge la base sur le rôle administrateur.
- `src/data/supabase/studio-repository.ts` et `media-repository.ts` : contenu et médias du Studio.
- `src/data/catalog.ts` : fusion du catalogue embarqué et des histoires publiées.
- `src/data/supabase/profile-repository.ts` : lecture et modification du profil.
- `src/components/providers/account-provider.tsx` : session et profil partagés par l'interface.
- `supabase/migrations/` : schéma SQL.

Tables des joueurs : `profiles`, `story_progress`, `story_progress_backups`, `story_playthroughs`, `playthrough_choices`, `playthrough_variables`, `playthrough_events` et `playthrough_knowledge`.
Tables du Studio : `user_roles`, `categories`, `stories`, `story_categories`, `characters`, `chapters`, `published_stories`, `catalog_overrides`, `admin_activity` et `media_assets` (voir [STUDIO.md](STUDIO.md)).
Les histoires embarquées restent dans `src/data/local/seed/` ; `story_progress.story_id` reprend l'identifiant de l'histoire.

Tables envisagées pour les prochaines phases :

| Table | Contenu | Accès prévu |
| --- | --- | --- |
| `saved_stories`, `saved_outfits` | Favoris et tenues du joueur | Propriétaire uniquement |
| `wardrobe_items`, `player_inventory` | Catalogue et objets possédés | Inventaire écrit côté serveur |
| `wallet_transactions` | Journal immuable des pièces et diamants | Lecture par le propriétaire, écriture serveur uniquement |

Règles de sécurité :

- Activer RLS sur toutes les tables exposées et accorder explicitement les droits nécessaires.
- Ne jamais fonder une autorisation sur `user_metadata`.
- Ne jamais exposer la clé secrète Supabase dans le client.
- Valider tout débit de monnaie côté serveur, avec une clé d'idempotence.

## Fichiers : Supabase Storage

Les données ne stockent que des clés (`stories/rumba/cover.svg`). `src/services/storage/assets.ts` les transforme en URL du bucket `story-assets`.
Si un fichier distant est indisponible, ou si Supabase n'est pas configuré, `StoredImage` affiche la copie embarquée dans `public/assets/`.

Les illustrations embarquées s'envoient avec `npm run assets:upload`. Les administrateurs importent images et sons depuis le Studio sous `media/`, autorisés par les politiques de `storage.objects`.

## Android avec Capacitor (à venir)

Le projet n'utilise ni cookies serveur, ni Server Actions, ni proxy. `npm run build:mobile` génère un export statique dans `out/`.

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init   # webDir : out
npx cap add android
npm run build:mobile
npx cap sync
```

Points d'attention :

- Les données propres au joueur sont chargées côté client.
- Les liens envoyés par e-mail devront revenir dans l'application par un lien profond ou une page web publique.
- Les histoires publiées après la compilation passent par `/histoire?slug=…` et `/lecture?slug=…`, car l'export statique fige la liste des pages.
- La protection de `/admin` repose sur RLS et les fonctions SQL : dans une application embarquée, le contrôle d'interface ne protège pas les données.
- `src/services/platform` isole le stockage local pour le remplacer par un plugin natif.

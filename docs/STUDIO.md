# Studio d'administration

Le Studio (`/admin`) permet de créer et de publier des histoires sans modifier le code.
Il suppose que Supabase est déjà configuré (voir [SUPABASE.md](SUPABASE.md)).

## Mise en place

### 1. Migrations

Appliquez ces trois fichiers de `supabase/migrations/`, dans cet ordre, après les migrations des comptes :

| Fichier | Contenu |
| --- | --- |
| `20261231020000_create_admin_roles.sql` | Table `user_roles` et fonctions `private.is_admin`, `private.assert_admin`, `public.is_admin` |
| `20261231020100_create_studio_content.sql` | Catégories, histoires, personnages, chapitres, versions publiées, journal d'activité et fonctions du Studio |
| `20261231020200_create_media_library.sql` | Table `media_assets`, formats audio et limite de 20 Mo sur `story-assets`, politiques de stockage |
| `20261231070000_studio_visual_novel.sql` | Bibliothèque `wardrobe_items`, vidéos, nouvelles catégories de médias, publication de `playerSetup` |
| `20261231083000_wardrobe_looks.sql` | Looks déjà composés et illustration de base du dressing |

Ces migrations ne modifient ni les comptes, ni les profils, ni les sauvegardes.
Tant qu'elles ne sont pas appliquées, le site public affiche les histoires embarquées et `/admin` signale l'installation manquante.

### 2. Nommer un administrateur

Créez un compte ordinaire depuis `/inscription`, puis exécutez dans le **SQL Editor** :

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'vous@exemple.com';
```

Pour retirer ce droit :

```sql
delete from public.user_roles where user_id = (select id from auth.users where email = 'vous@exemple.com');
```

Aucun utilisateur ne peut s'attribuer ce rôle depuis l'application. Un compte invité ne peut pas être administrateur.

### 3. Vérifier

Lancez `npm run supabase:check`, puis connectez-vous sur `/admin`.

## Pages

| Route | Contenu |
| --- | --- |
| `/admin` | Tableau de bord : totaux, états, activité récente, accès rapides |
| `/admin/histoires` | Liste, création, duplication, suppression, reprise des histoires embarquées |
| `/admin/histoire?id=…` | Éditeur : informations, personnages, chapitres, scénario, règles et fins, publication |
| `/admin/personnages` | Personnages regroupés par histoire |
| `/admin/mediatheque` | Images, sons et vidéos |
| `/admin/dressing` | Vêtements et accessoires importés |
| `/admin/categories` | Genres du catalogue |
| `/admin/apercu?id=…&chapitre=…&scene=…` | Aperçu jouable, éventuellement depuis une scène |

## Fonctionnement

**Copie de travail et publication.** L'éditeur enregistre automatiquement dans `stories`, `characters` et `chapters`, environ une seconde après la dernière saisie (Ctrl+S force l'enregistrement).
Publier copie cette version dans `published_stories`, la seule table lue par les joueurs. Les modifications suivantes restent privées jusqu'à **Publier les modifications**.
Les statuts **Brouillon** et **En révision** sont invisibles des joueurs. Dépublier retire la version publique et conserve les progressions.

**Conflits.** Chaque enregistrement porte un numéro de révision. Si deux personnes modifient la même histoire, la seconde choisit la version à garder.

**Scénario.** L'éditeur écrit directement le format `ChapterScript` du moteur narratif (`src/engine/narrative`). La validation avant publication appelle `validateNarrative`.
Les champs ajoutés sont facultatifs : `location`, `setting`, `ambiance`, `audio`, `pose`, `sceneOrder`, `nodeOrder`, `timeOfDay`, `intro`, `transition`, `soundtrack`, `outfits`, `variants`, `important`, `variables`, `events` et `facts`.
L'éditeur est organisé en étapes. Les anciens onglets restent disponibles, dont **Règles**.
`{player_name}` est remplacé par le nom choisi par le joueur. Ce nom et la tenue sont enregistrés dans la progression, pas dans le profil du compte.
Priorité des tenues : tenue imposée de la scène, puis tenue de référence pour l'affichage seulement, puis tenue choisie, puis tenue du personnage.
Dans une scène, le look des autres personnages peut être imposé. Pour le personnage principal, le mode **Le joueur choisit** ouvre le dressing : le joueur prend un look déjà préparé, puis la scène continue. Ce choix est enregistré dans la progression.
Le moteur suit les liens. Dans un chapitre linéaire, déplacer une scène ou une réplique réécrit ces liens ; dans un chapitre à embranchements, seul l'ordre d'affichage change.

**Mémoire.** L'onglet **Règles** définit les variables typées (nombre, booléen, texte), les drapeaux vrai/faux, les événements et les faits. Un choix peut accorder un souvenir (`grant_knowledge`), noter un événement (`record_event`) ou modifier une variable (`set_variable`). Un dialogue peut porter des variantes : la première dont les conditions passent est jouée, sinon le texte de repli. Un choix marqué **important** affiche un losange dans le lecteur, sans révéler les conséquences.

**Graphe.** L'onglet **Scènes** dessine le graphe du chapitre en SVG (sans bibliothèque externe). Il signale les scènes sans sortie, les choix sans suite, les scènes inaccessibles, les conditions contradictoires et les branches qui n'atteignent aucune fin. Cliquer une scène l'ouvre dans l'éditeur.

**Aperçu.** Il utilise le lecteur et le moteur du jeu. La progression reste en mémoire. Les réglages de l'aperçu permettent de choisir le chapitre, les statistiques, les drapeaux, les variables, les événements déjà survenus et les souvenirs, puis de rejouer le parcours.
L'aperçu d'un chapitre écarte les autres chapitres encore inachevés.

**Histoires embarquées.** Les histoires de `src/data/local/seed/` restent en ligne telles quelles. **Reprendre** les copie dans le Studio avec les mêmes identifiants, ce qui préserve la progression des joueurs.
`catalog_overrides` masque ensuite la copie embarquée, même après suppression.

**Côté public.** Le navigateur fusionne le catalogue embarqué et `get_catalog()`. Les histoires créées dans le Studio s'ouvrent sur `/histoire?slug=…` et `/lecture?slug=…`, compatibles avec l'export statique.

**Personnages et dressing.** Chaque personnage garde le format `CharacterAppearance` du dressing et peut recevoir des calques personnalisés (`customLayers`, gabarit 400 × 1000).
Un look déjà composé est une illustration complète (`wardrobe_looks`). Il s'affiche tel quel : il n'est pas découpé en calques sur l'illustration de base.
L'illustration de base (`wardrobe_settings`) est montrée au centre tant qu'aucun look n'est choisi. Le joueur change de look dans `/dressing` et voit le rendu immédiatement.
Sur scène, l'expression choisie prime sur la pose, puis sur le look, puis sur la tenue en calques, puis sur l'illustration en pied. Ces calques personnalisés ne sont pas proposés aux joueurs dans le dressing.

## Médiathèque

- Fichiers dans le bucket `story-assets`, sous `media/<catégorie>/<identifiant aléatoire>.<ext>`. Métadonnées dans `media_assets`.
- Images PNG, JPEG, WebP, AVIF ; sons MP3, OGG, WAV, WebM, M4A, AAC ; vidéos MP4 et WebM. Images et sons : 20 Mo. Vidéos : 50 Mo. Le SVG est refusé.
- Un article du dressing se retire de la bibliothèque sans supprimer le fichier ni les tenues déjà enregistrées.
- Renommer un média ne change pas son chemin.
- Un média utilisé par une histoire (copie de travail ou version publiée) ne peut pas être supprimé.

## Sécurité

L'application n'a pas de serveur propre, pour rester exportable sur mobile. L'autorisation est donc appliquée par PostgreSQL à chaque requête.
L'interface ne fait que refléter la décision de `public.is_admin()`. Le Studio n'utilise aucune clé secrète.

| Données | Visiteur et joueur | Administrateur |
| --- | --- | --- |
| `user_roles` | Lecture de son propre rôle | Lecture de son propre rôle |
| `stories`, `story_categories`, `characters`, `chapters`, `media_assets` | Aucun accès | Lecture et écriture |
| `admin_activity` | Aucun accès | Lecture |
| `categories` | Lecture | Lecture et écriture |
| `wardrobe_items`, `wardrobe_looks`, `wardrobe_settings` | Lecture | Lecture et écriture |
| `published_stories`, `catalog_overrides` | Lecture | Lecture ; écriture par les fonctions de publication |
| `storage.objects` (`story-assets/media/`) | Aucune liste, aucun envoi | Liste, envoi, suppression |
| Fonctions `admin_*` | Refusées | Autorisées |

`admin_dashboard` ne renvoie que des totaux sur les joueurs.

## Limites

- Le bucket `story-assets` est public en lecture. Un média de brouillon n'est listé nulle part et son nom est aléatoire, mais quiconque connaît son URL exacte peut l'ouvrir.
- La version d'origine des histoires embarquées reste présente dans le code de l'application. Hors ligne, ou brièvement au premier chargement, elle peut réapparaître même après dépublication. Les brouillons créés dans le Studio ne sont jamais exposés.
- Si un bloc où un joueur s'est arrêté est supprimé puis l'histoire republiée, sa partie reprend au début. Les fins découvertes sont conservées.
- La cohérence fine du graphe narratif est contrôlée dans l'éditeur ; la base vérifie les champs indispensables.

## Code

- `src/studio/` : modèle, opérations sur le scénario, graphe des scènes, validation, enregistrement automatique, aperçu.
- `src/data/supabase/studio-repository.ts`, `media-repository.ts` : accès à Supabase.
- `src/data/catalog.ts` : fusion du catalogue public.
- `src/components/studio/` : interface.
- `tests/studio.test.ts`, `tests/studio-database.test.ts` : tests.

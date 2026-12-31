# Interactive Stories

Plateforme de fictions interactives situées en République démocratique du Congo.
Le moteur narratif, les comptes joueurs et la synchronisation des sauvegardes avec Supabase sont en place, ainsi que le Studio d'administration.

## Démarrer

```bash
npm install
npm run dev
```

Ouvrez ensuite http://localhost:3000.

Sans configuration, la progression reste dans le navigateur. Pour activer les comptes et les sauvegardes en ligne, suivez [docs/SUPABASE.md](docs/SUPABASE.md). Pour ouvrir le Studio, suivez ensuite [docs/STUDIO.md](docs/STUDIO.md).

Pour tester sur un téléphone connecté au même Wi-Fi, utilisez l'adresse `Network` affichée au démarrage. Si l'adresse IP de l'ordinateur change, relancez `npm run dev`.

| Commande | Effet |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm run build` | Compilation de production |
| `npm start` | Sert la version compilée |
| `npm run typecheck` | Vérification TypeScript |
| `npm run lint` | Vérification ESLint |
| `npm test` | Tests du moteur, des scénarios, des règles SQL, des comptes et du Studio (banc d'essai local) |
| `npm run supabase:check` | Vérifie en lecture seule la configuration du projet Supabase |
| `npm run test:live` | Tests sur un vrai projet Supabase de développement |
| `npm run assets:upload` | Envoie les illustrations vers Supabase Storage |
| `npm run build:mobile` | Export statique dans `out/` pour Capacitor |

## Pages

| Route | Page |
| --- | --- |
| `/` | Accueil |
| `/histoires` | Catalogue |
| `/histoires/[slug]` | Détails d'une histoire |
| /lire/[slug] | Lecteur |
| `/histoire?slug=…` | Détails d'une histoire créée dans le Studio |
| `/lecture?slug=…` | Lecteur d'une histoire créée dans le Studio |
| `/dressing` | Dressing |
| `/ma-bibliotheque` | Ma bibliothèque |
| `/boutique` | Boutique |
| `/profil` | Profil, sessions et copies de sauvegarde |
| `/connexion` | Connexion et mode invité |
| `/inscription` | Inscription et conversion d'un compte invité |
| `/mot-de-passe-oublie` | Demande de réinitialisation du mot de passe |
| `/nouveau-mot-de-passe` | Choix d'un nouveau mot de passe |
| `/auth/confirmation` | Retour des liens reçus par e-mail |
| `/admin` | Studio d'administration (réservé aux administrateurs) |

## Contenu de démonstration

Les nouvelles histoires se créent dans le Studio. Les histoires embarquées se trouvent dans `src/data/local/seed/`. Les illustrations provisoires de `public/assets/` sont générées par `node scripts/generate-demo-assets.mjs`.

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) pour le moteur de jeu et l'intégration de Supabase et Capacitor.

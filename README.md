# La Gare (0.3.8)

Mini-appli Android de David : partager un lien, choisir ses univers, dicter une note, et la fiche arrive dans la base Notion « Sources ».

## Fonctionnement

- `public/` : la page installable. Elle ne contient aucune clé.
- `public/icones.js` : les icônes au trait. Notion garde l'emoji, la page affiche le dessin.
- `public/theme.js` et `public/apparence.js` : choix des couleurs (3 thèmes) et du mode (automatique, clair, sombre), gardé sur l'appareil.
- `public/jost.woff2` : police Jost, licence libre dans `public/jost-licence.txt`.
- `public/univers.js` : la barre des univers et le mode Organiser.
- `src/univers.js` : lecture et modification de la base « Univers ».
- `src/worker.js` : le serveur Cloudflare Workers. Il garde la clé Notion et vérifie le code d'accès.
- `test/` : les tests (`npm test`), sans appel réel à Notion.

## Secrets

À saisir dans Cloudflare (Settings > Variables and Secrets, type Secret), jamais dans ce dépôt :

| Nom | Contenu |
| --- | --- |
| `NOTION_TOKEN` | Clé de la connexion Notion « La Gare », limitée aux bases Sources et Univers |
| `CODE_ACCES` | Code long créé dans Bitwarden (24 caractères minimum) |

Changer `CODE_ACCES` déconnecte tous les appareils.

## Règles

- Une source déjà présente est signalée, jamais ajoutée en double.
- L'appli crée des fiches et n'en supprime aucune. Une seule modification est possible : renommer un univers ou une sous-branche remplace l'ancienne étiquette sur les fiches concernées.
- Supprimer un univers le met à la corbeille de Notion. Les fiches gardent leurs étiquettes.
- Un même nom ne sert qu'une fois, pour qu'un renommage ne touche que les bonnes fiches.
- Tout changement est relu par une autre IA avant mise en service.

## Miniatures

Pour YouTube, l'image de la vidéo s'affiche dans La Gare et devient la couverture de la fiche, par simple lien. La page n'accepte des images que de `i.ytimg.com`. Pour les autres plateformes, La Gare affiche leur nom.

## Prévu

Restos remplis automatiquement, playlists YouTube, bloc « À étudier » dans Docker.

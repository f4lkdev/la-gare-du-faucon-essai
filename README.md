# La Gare (0.2.2)

Mini-appli Android de David : partager un lien, choisir ses univers, dicter une note, et la fiche arrive dans la base Notion « Sources ».

## Fonctionnement

- `public/` : la page installable. Elle ne contient aucune clé.
- `src/worker.js` : le serveur Cloudflare Workers. Il garde la clé Notion et vérifie le code d'accès.
- `test/` : les tests (`npm test`), sans appel réel à Notion.

## Secrets

À saisir dans Cloudflare (Settings > Variables and Secrets, type Secret), jamais dans ce dépôt :

| Nom | Contenu |
| --- | --- |
| `NOTION_TOKEN` | Clé de la connexion Notion « La Gare », limitée à la base Sources |
| `CODE_ACCES` | Code long créé dans Bitwarden (24 caractères minimum) |

Changer `CODE_ACCES` déconnecte tous les appareils.

## Règles

- Une source déjà présente est signalée, jamais ajoutée en double.
- L'appli crée des fiches. Elle ne modifie et ne supprime aucune fiche.
- Tout changement est relu par une autre IA avant mise en service.

## Prévu

Restos remplis automatiquement, playlists YouTube, bloc « À étudier » dans Docker.

# La Gare (0.4.1)

Mini-appli Android de David : partager un lien, choisir ses univers, dicter une note, et la fiche arrive dans la base Notion « Sources ».

## Fonctionnement

- `public/` : la page installable. Elle ne contient aucune clé.
- `public/icones.js` : les icônes au trait. Notion garde l'emoji, la page affiche le dessin.
- `public/theme.js` et `public/apparence.js` : choix des couleurs (3 thèmes) et du mode (automatique, clair, sombre), gardé sur l'appareil.
- `public/jost.woff2` : police Jost, licence libre dans `public/jost-licence.txt`.
- `public/univers.js` : la barre des univers et le mode Organiser.
- `public/bibliotheque.js` : l'onglet Bibliothèque (liste, branche, lecture, notes). `public/classement.js` : tri et recherche. `public/dictee.js` : dictée vocale.
- `src/bibliotheque.js` : fiches livrées par paquets de 100, lecture et ajout de notes.
- `src/univers.js` : lecture et modification de la base « Univers ».
- `src/worker.js` : le serveur Cloudflare Workers. Il garde la clé Notion et vérifie le code d'accès.
- `test/` : les tests (`npm test`), sans appel réel à Notion. `node test/essai-local.js` ouvre l'appli sur l'ordinateur avec un faux Notion.

## Secrets

À saisir dans Cloudflare (Settings > Variables and Secrets, type Secret), jamais dans ce dépôt :

| Nom | Contenu |
| --- | --- |
| `NOTION_TOKEN` | Clé de la connexion Notion « La Gare », limitée aux bases Sources et Univers |
| `CODE_ACCES` | Code long créé dans Bitwarden (24 caractères minimum) |

Changer `CODE_ACCES` déconnecte tous les appareils.

## Règles

- Une source déjà présente est signalée, jamais ajoutée en double.
- L'appli crée des fiches et n'en supprime aucune. Modifications possibles : ajouter une note, modifier ou supprimer une note signée David, et renommer. Renommer un univers ou une sous-branche remplace l'ancienne étiquette sur les fiches concernées.
- Supprimer un univers le met à la corbeille de Notion. Les fiches gardent leurs étiquettes.
- Un même nom ne sert qu'une fois, pour qu'un renommage ne touche que les bonnes fiches.
- Tout changement est relu par une autre IA avant mise en service.

## Bibliothèque

- Une fiche appartient à un univers si elle porte son nom ou celui d'une de ses sous-branches. Les autres sont dans « Sans univers ». Les fiches « Écarté » ne s'affichent pas.
- Note dans une fiche : titre 3 « 📝 Note de David (24/12/2026 03:30) », puis le texte. Une IA signe de la même façon.
- La colonne « Notes » de Sources est une copie pour la recherche. La fiche fait foi.
- Modifier une note écrit le nouveau texte avant d'effacer l'ancien. Les notes des IA ne sont jamais changées.
- Morceau : artiste et titre lus dans le titre de la vidéo. Extraits de 30 secondes par la recherche publique de Deezer (`src/morceaux.js`), réservés à un usage privé et non commercial.
- Le lecteur YouTube (`youtube-nocookie.com`) n'est chargé qu'après un appui sur la miniature.

## Miniatures

Pour YouTube, l'image de la vidéo s'affiche dans La Gare et devient la couverture de la fiche, par simple lien. La page n'accepte des images que de `i.ytimg.com`. Pour les autres plateformes, La Gare affiche leur nom.

## Prévu

Restos remplis automatiquement, playlists YouTube, bloc « À étudier » dans Docker.

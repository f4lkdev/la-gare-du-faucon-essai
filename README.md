# La Gare (0.6.0)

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
| `CLE_TOMTOM` | Clé TomTom, pour l'écran « Y aller ». Sans elle, cet écran le dit et le reste marche |

Changer `CODE_ACCES` déconnecte tous les appareils.

## Règles

- Une source déjà présente est signalée, jamais ajoutée en double.
- Dans Sources, l'appli crée des fiches et n'en supprime aucune. Deux modifications sont possibles : ajouter une note à la fin d'une fiche, et renommer. Renommer un univers ou une sous-branche remplace l'ancienne étiquette sur les fiches concernées.
- Supprimer un univers le met à la corbeille de Notion. Les fiches gardent leurs étiquettes.
- Un même nom ne sert qu'une fois, pour qu'un renommage ne touche que les bonnes fiches.
- Tout changement est relu par une autre IA avant mise en service.

## Bibliothèque

- Une fiche appartient à un univers si elle porte son nom ou celui d'une de ses sous-branches. Les autres sont dans « Sans univers ». Les fiches « Écarté » ne s'affichent pas.
- Note dans une fiche : titre 3 « 📝 Note de David (24/12/2026 03:30) », puis le texte. Une IA signe de la même façon.
- La colonne « Notes » de Sources est une copie pour la recherche. La fiche fait foi.
- Le lecteur YouTube (`youtube-nocookie.com`) n'est chargé qu'après un appui sur la miniature.

## Module Carnet d'autopartage

Trajets, notes et photos, dans deux bases Notion (« Trajets » et « Notes du carnet »). Le module tient dans `public/carnet/`, `src/carnet.js` et `test/carnet.test.js`.

- La Gare ne lui fournit que la connexion, l'appel à Notion et l'habillage (`gare.css`). `pont.js` fait le lien entre les écrans et le serveur.
- Les bases sont reconnues à leurs colonnes, parmi celles ouvertes à la connexion Notion : aucune adresse de base n'est écrite dans le code. Il faut ajouter les deux bases à la connexion « La Gare ».
- Partager depuis Maps ou Waze ouvre le carnet, avec un bouton pour ranger le lien dans Sources. Partager une image ouvre toujours le carnet. Les autres liens vont dans Sources, comme avant.
- Le menu Partager envoie en POST à `/partager`. `sw.js` le reçoit dans le téléphone ; `recevoirPartage` (serveur) prend le relais s'il n'est pas actif.
- Les photos attendent sur le téléphone, puis partent dans Notion avec la note.
- Tracé GPS : La Gare n'enregistre pas la position, Chrome la coupe en arrière-plan. Une application comme OpenTracks enregistre, puis partage un fichier GPX vers La Gare. `trace.js` met de côté la marche et les arrêts (moins de 10 km/h pendant 4 minutes), et chaque partie se corrige à la main. Le tracé reste dans Notion et n'entre jamais dans le bilan.
- Un trajet a un usage (personnel, professionnel) et un moyen de transport. Les règles de l'expérimentation (3 jours, une essence par mois) ne valent que pour « Autopartage ».
- Supprimer une note la met à la corbeille de Notion. Aucun trajet n'est supprimé.
- Les adresses personnelles restent dans Notion, jamais dans ce dépôt.

## Module « Y aller »

Compare le scooter et l'autopartage de porte à porte, donne l'heure de départ, puis ouvre Waze. Le module tient dans `public/route/`, `src/route.js`, `src/tomtom.js` et `test/route.test.js`.

- `calcul.js` : les additions et le conseil, sans réseau. `src/route.js` choisit les trajets à demander.
- `src/tomtom.js` est le seul fichier qui connaît TomTom. Pour changer de service, écrire un autre fichier avec `pret`, `chercher` et `trajet`, et le brancher dans `src/worker.js`.
- Avec une voiture garée (« Je me gare ici »), le calcul part de la voiture. Sinon, il passe par la borne.
- La position n'est lue que sur cet écran, après un appui. `_headers` la bloque partout ailleurs.
- La borne, le domicile et la voiture garée restent sur le téléphone. Pour un calcul, les points utiles passent par le serveur de La Gare et vont chez TomTom. Rien n'est écrit dans Notion ni dans le journal.
- Le mode deux-roues de TomTom est en test (bêta). Google ne propose pas ce calcul en France.

## Miniatures

Pour YouTube, l'image de la vidéo s'affiche dans La Gare et devient la couverture de la fiche, par simple lien. La page n'accepte des images que de `i.ytimg.com`. Pour les autres plateformes, La Gare affiche leur nom.

## Prévu

Restos remplis automatiquement, playlists YouTube, bloc « À étudier » dans Docker.

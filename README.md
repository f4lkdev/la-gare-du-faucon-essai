# La Gare (0.5.16)

Mini-appli Android de David : partager un lien, choisir ses univers, dicter une note, et la fiche arrive dans la base Notion « Sources ».

## Fonctionnement

- `public/` : la page installable. Elle ne contient aucune clé.
- `public/icones.js` : les icônes au trait. Notion garde l'emoji, la page affiche le dessin.
- `public/theme.js` et `public/apparence.js` : choix des couleurs (3 thèmes) et du mode (automatique, clair, sombre), gardé sur l'appareil.
- `public/jost.woff2` : police Jost, licence libre dans `public/jost-licence.txt`.
- `public/accueil.js` : l'accueil, en tuiles et widgets. `public/reglage-accueil.js` : modules proposés, ordre, taille, tri de la saisie. Le réglage reste sur l'appareil.
- L'accueil s'adapte à l'écran : une colonne de widgets sur téléphone, deux dès 700 px, trois dès 1100 px. L'ordre choisi reste le même partout.
- « En ce moment », en haut de l'accueil : trajet en cours, d'aujourd'hui ou de demain, soldes, notes à classer. Deux éléments au plus, sans répéter un widget affiché. La ligne se masque dans « Personnaliser l'accueil » ; affichée, elle lit le Carnet et les Notes à l'ouverture de l'accueil. Aucune habitude d'usage n'est suivie.
- `public/glisser.js` : sur l'accueil, déplacer un bloc en restant appuyé dessus. Les univers ont leur propre ordre, gardé avec le réglage.
- `public/ecrans.js` : passage d'un écran à l'autre et bouton Retour. Un partage ouvre directement « Ranger un lien », sans passer par l'accueil.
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
| `NOTION_TOKEN` | Clé de la connexion Notion « La Gare », limitée aux bases Sources, Univers, Achats, Notes rapides et à celles du carnet |
| `CODE_ACCES` | Code long créé dans Bitwarden (24 caractères minimum) |

Changer `CODE_ACCES` déconnecte tous les appareils.

## Règles

- Une source déjà présente est signalée, jamais ajoutée en double.
- Dans Sources, l'appli crée des fiches et n'en supprime aucune. Modifications possibles : ajouter une note, modifier ou supprimer une note signée David, et renommer. Renommer un univers ou une sous-branche remplace l'ancienne étiquette sur les fiches concernées.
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

## Module Shopping list

Produits mis de côté, prix notés et comparaison, dans la base Notion « Achats & veille prix » (`ACHATS_ID` dans `wrangler.jsonc`). Le module tient dans `public/achats/`, `src/achats.js` et `test/achats.test.js`.

- La base doit être ajoutée à la connexion Notion « La Gare ».
- Colonnes remplies par La Gare, lisibles dans Notion : « Prix vus » (`date | prix | magasin`), « Critères » (un par ligne), « Comparaison » (`nom | prix | critère : oui ; critère : non`). Une ligne illisible bloque l'écriture de sa colonne, pour ne rien effacer.
- À l'ajout, et avec « Lire le prix du jour », le serveur lit la page du magasin une fois (`src/produit.js`) : nom, prix en euros, type et référence publiés en schema.org ou Open Graph. Aucune lecture automatique ni régulière.
- Un magasin qui refuse n'est pas contourné : le nom vient alors de l'adresse, et le prix se note à la main. Seuls les sites publics sont lus, redirections comprises.
- « Type de produit » et « Référence » : deux colonnes de texte, jamais remplacées une fois remplies.
- « Retirer le dernier prix » l'enlève et recalcule le meilleur prix.
- Aucun article n'est supprimé : « Acheté » et « Abandonné » le rangent dans « Réglés ».
- Dates des soldes : `SOLDES` dans `public/achats/suivi.js`, à compléter à chaque saison.

## Module Équipement

Matériel, logiciels, factures et classeur papier, dans deux bases Notion : « Inventaire matériel » (`MATERIEL_ID`) et « Bibliothèque des logiciels et outils numériques » (`LOGICIELS_ID`). Le module tient dans `public/equipement/`, `src/equipement.js` et `test/equipement.test.js`. La Shopping list en est le premier onglet, et l'icône « Équipement » de l'accueil garde l'identifiant `achats`.

- Les deux bases doivent être ajoutées à la connexion Notion « La Gare ». Une base absente est signalée à l'écran, l'autre s'affiche.
- Colonnes d'achat, dans les deux bases : « Acheté le » (date), « Magasin » (texte), « Prix payé (€) » (nombre), « Cadre » (Personnel ou Professionnel), « Facture » (URL), « Original papier » (texte). Pour le matériel seulement : « Vendu le » (date), « Prix de vente (€) » (nombre) et « Fin de garantie » (date, facultative à remplir).
- « Je l'ai acheté », dans la Shopping list, crée la fiche d'équipement puis passe l'article en « Acheté ». Un nom déjà présent est refusé, pour éviter les doublons.
- La Gare n'accède ni à Drive ni aux mails : elle garde le lien du fichier et prépare une consigne à coller dans n'importe quelle IA. La règle de rangement est dans `REGLE` (`public/equipement/regles.js`) et dans Notion.
- Un original papier reçoit un numéro par année d'achat (`2026-001`). Aucun numéro n'est donné si une des deux bases est illisible.
- Aucune fiche n'est supprimée : « Je l'ai vendu » la garde, avec sa facture, et met l'état « Vendu ». Un objet à l'état « Vendu » ou « Retourné » sort des listes et de l'assurance.
- Aucun objet, prix ni lien personnel dans ce dépôt.

## Module Notes

Notes écrites ou dictées, avec ou sans lien, dans la base Notion « Notes rapides (à classer) » (`NOTES_ID` dans `wrangler.jsonc`), la même que le widget de Notion. Le module tient dans `public/notes/`, `src/notes-rapides.js` et `test/notes-rapides.test.js`.

- La base doit être ajoutée à la connexion Notion « La Gare ».
- Une note courte tient dans le titre. Une note longue ou de plusieurs lignes garde son début en titre et son texte entier dans la page.
- La Gare affiche les notes qui ne sont pas « Classée ». Une note qui contient autre chose que du texte se modifie dans Notion.
- Supprimer une note la met à la corbeille de Notion.
- Sur l'écran Ranger, sans lien, le bouton devient « Garder comme note » : rien n'est refusé. Un texte partagé sans lien arrive dans la note.

## Module Petit Robert

Fiches à retrouver et à réviser : mots, méthodes, astuces, poèmes et références littéraires (`FICHES_ID`), citations (`CITATIONS_ID`), astuces et subtilités (`ASTUCES_ID`), speeches (`PITCHS_ID`). Le module tient dans `public/robert/`, `src/robert.js` et `test/robert.test.js`.

- Les quatre bases doivent être ajoutées à la connexion Notion « La Gare ». Une base absente est signalée à l'écran, les autres s'affichent.
- Le niveau de révision est gardé dans « Niveau » pour les fiches, et dans « Révision » pour les trois autres bases (« Niveau » a un autre sens dans les pitchs).
- Une nouvelle citation est marquée « À vérifier », un nouveau speech « Brouillon ». Les pitchs archivés ne s'affichent pas.
- Une fiche se corrige dans Notion. Aucune fiche n'est supprimée par La Gare.
- Aucun contenu de fiche dans ce dépôt.

## Module Projets

Ce qui attend David, puis l'avancement de chaque projet, à partir de trois bases Notion : projets (`PROJETS_ID`), tâches (`TACHES_ID`) et étapes (`ETAPES_ID`). Le module tient dans `public/projets/`, `src/projets.js` et `test/projets.test.js`.

- Les trois bases doivent être ajoutées à la connexion Notion « La Gare ». Une base absente est signalée à l'écran, les autres s'affichent.
- Lecture seule : La Gare ne modifie rien dans ces bases. Une tâche s'ouvre dans Notion.
- « Ce qui m'attend » : les tâches ouvertes de David (« David », « David puis IA » ou sans personne) et toutes celles en attente de validation. Retards en tête.
- Actifs : statuts Développement, Vitrine et Économique. Dans chaque groupe, le projet qui a bougé en dernier est en tête.
- Aucun nom de projet ni de tâche dans ce dépôt.

## Miniatures

Pour YouTube, l'image de la vidéo s'affiche dans La Gare et devient la couverture de la fiche, par simple lien. La page n'accepte des images que de `i.ytimg.com`. Pour les autres plateformes, La Gare affiche leur nom.

## Prévu

Restos remplis automatiquement, playlists YouTube, bloc « À étudier » dans Docker.

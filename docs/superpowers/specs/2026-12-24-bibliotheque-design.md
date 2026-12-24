# La Gare 0.4.0 : la Bibliothèque (validé par David le 24/12/2026)

**But.** Retrouver, revoir et annoter les vidéos rangées dans Sources, sans passer par Notion.
**Maquettes.** https://claude.ai/artifact/PnaK1JLcTHaP7GvhWCqP56 (A « liste » et C « branche » réunies).

## Contenu validé
- Deux onglets en bas : Ranger (écran actuel) et Bibliothèque.
- Univers, puis vue Liste (sous-branches en filtres, miniature à gauche, titre à droite) ou Branche (stations à ouvrir). La dernière vue est rouverte.
- Recherche dans le titre, la chaîne, le résumé et les notes, dans les deux vues.
- Revoir : lecture YouTube dans La Gare, Précédente et Suivante dans la même sous-branche. Autres plateformes : bouton d'ouverture.
- Notes : clavier ou dictée, ajoutées à la suite, datées et signées. Une note existante n'est jamais modifiée.
- Ordinateur : liste à gauche, vidéo et notes à droite.
- 3 thèmes et modes clair, sombre, automatique conservés.
- « Sans univers » pour les vidéos sans classement. Chargement par paquets, récentes d'abord. Aucune suppression de fiche.

## Hors de cette version
Base Sons, playlists YouTube, enrichissement et suivi des IA, Docker.

## Constaté dans la base Sources (24/12)
- Environ 230 fiches. La plupart des anciennes portent la sous-branche sans l'univers (92 « Veille clip », sans « Création vidéo »). Une fiche appartient donc à un univers si elle porte son nom OU le nom d'une de ses sous-branches.
- Les notes sont dans le corps des fiches, que l'API Notion ne permet pas de filtrer.
- La page envoie `Referrer-Policy: no-referrer` : le lecteur YouTube répond alors « erreur 153 ».

## Approches
| Approche | Pour | Contre |
|---|---|---|
| Recherche par Notion à chaque frappe | Peu de données | Lent, 3 demandes par seconde, pas de compte par sous-branche |
| **Tout charger par paquets de 100, trier dans la page (retenu)** | Recherche immédiate, sans accents, comptes exacts | À revoir vers 2 000 fiches |
| Copie dans une base Cloudflare | Très rapide | Synchronisation à maintenir |

Notes : le corps de la fiche fait foi, on y ajoute à la fin. Une colonne « Notes » en garde une copie pour la recherche. **Colonne à créer : accord de David demandé.**
Fiches « Écarté » (pub, faux) : non affichées. Choix de Claude.

# La Gare 0.5.15 : accueil adaptatif (validé par David le 25/12/2026)

**But.** Un accueil qui profite de chaque écran et signale ce qui compte aujourd'hui, sans déranger l'ordre choisi par David.
**Demandé par David.** S'adapter aux écrans et au contenu. Garder les réglages enregistrés et l'appui long. Des tests. Ni secret ni donnée personnelle dans le dépôt.

## Écrans
| Largeur | Page | Icônes par ligne | Widgets par ligne |
|---|---|---|---|
| Moins de 700 px | inchangée | inchangé (4 sur un téléphone) | 1 |
| 700 à 1099 px | 900 px au plus | 8 | 2 |
| 1100 px et plus | 1280 px au plus | 12 | 3 |

- Dès 700 px, le toit garde une hauteur fixe d'environ 44 px au lieu de grandir avec la page.
- Dès 700 px, un widget garde sa propre hauteur au lieu de s'étirer jusqu'à celle de son voisin.

## « En ce moment »
Une ligne sous le titre « La Gare », au-dessus du toit. Elle n'apparaît que s'il y a quelque chose à dire. Deux éléments au plus, dans cet ordre :
1. **Trajet** : en cours, ou prévu ou réservé pour aujourd'hui ou demain. Ouvre le Carnet.
2. **Soldes** : de la veille au dernier jour, avec les dates déjà dans `suivi.js`. Ouvre Shopping.
3. **Notes à classer** : leur nombre. Ouvre Notes.

- Un module déjà affiché en widget n'est pas répété ici.
- La ligne n'est pas un bloc : elle ne se déplace pas et ne gêne pas l'appui long.
- « Personnaliser l'accueil » permet de la masquer. Elle est affichée au départ, aussi avec un réglage déjà enregistré.
- Carnet et Notes sont lus à l'ouverture de l'accueil, puis au plus une fois par minute. Ligne masquée : aucune lecture pour elle.
- Si une lecture échoue, l'élément est absent, sans message d'erreur. Un code d'accès expiré ramène à la connexion, comme aujourd'hui.

## Réglages enregistrés
`gare-accueil-1` garde son nom et son format. Le choix d'afficher la ligne a sa propre clé, `gare-moment`. « Revenir à l'accueil de départ » réaffiche la ligne.

## Hors de cette version
- Icônes réordonnées selon l'usage : cela contredirait l'ordre choisi au doigt. Aucun suivi d'usage n'est enregistré.
- Contenu selon l'heure de la journée, météo, notifications.

## Approches
| Approche | Pour | Contre |
|---|---|---|
| **Ligne à part, au-dessus des blocs (retenu)** | Réglages et appui long intacts, visible tout de suite | Place fixe |
| Nouveau bloc « En ce moment » | Se déplace comme les autres | Absent des réglages déjà enregistrés, sauf à les modifier |
| Blocs réordonnés tout seuls | Le plus « intelligent » | Défait l'ordre choisi par David |

## Tests
- Choix et ordre des éléments, limite de deux, date de demain en fin de mois et d'année, veille et fin des soldes, module déjà en widget.
- Un réglage enregistré avant cette version est relu à l'identique.
- Appui long : rang visé avec trois widgets par ligne, de hauteurs différentes.
- À l'écran, avec le faux Notion : 390, 820 et 1440 px, réglage ancien, appui long, ligne masquée.

## Choix de Claude, à corriger si besoin
- Version 0.5.15, car la branche `module-projets` utilise déjà 0.5.14.
- Travail depuis `main`, sans les branches `accueil-suite` et `module-projets`, pas encore fusionnées.

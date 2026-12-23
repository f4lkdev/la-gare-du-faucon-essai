# La Gare du Faucon (essai 0.1.1)

Page de test pour Android, à installer depuis Chrome. Elle vérifie deux choses :

1. La Gare apparaît dans le menu Partager et reçoit le lien.
2. La dictée fonctionne.

La page n'envoie rien, n'enregistre rien et ne contient aucune clé. Pour la dictée, le navigateur peut passer par son propre service en ligne.

| Fichier | Rôle |
| --- | --- |
| `index.html`, `style.css` | La page |
| `partage.js` | Lit le lien reçu et reconnaît la plateforme |
| `app.js` | Affichage, dictée, copie du résultat |
| `manifest.webmanifest` | Installation et menu Partager |
| `sw.js` | Service minimal, sans mise en cache |

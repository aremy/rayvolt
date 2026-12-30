# Rayvolt

Jeu de rubans de lumière : HTML, CSS et modules JavaScript, sans compilation. three.js est copié dans `vendor/`. Le README décrit le jeu.

| Fichier | Rôle |
|---|---|
| `js/engine.js` | Les règles, sans affichage ni son. Émet des événements dans `game.events` |
| `js/ai.js` | Les trois niveaux d'adversaires |
| `js/modes.js` | Ce qu'est une partie. **Le mode campagne viendra ici**, à côté de `arena` |
| `js/city.js` | La carte Ville : pâtés tirés au sort, rues d'une case, caisses, départs |
| `js/view.js` | Rendu 3D, caméra, effets, couleurs (`HERO`, `FOES`) |
| `js/main.js` | Écrans, commandes, boucle |
| `js/sound.js`, `strings.js`, `store.js` | Sons et musique, textes, réglages |
| `sw.js` | Hors connexion. Tout nouveau fichier doit y être listé (un test le vérifie) |

## Décisions

- **Pas d'allure de site web** : plein écran, menus de console (flèches, manette, doigt), pas de boutons arrondis ni de cartes.
- **Création originale** : ne pas reprendre les noms, engins, décors ou musiques de Tron (Disney) ni de Nex Machina (Housemarque).
- **Vue** : aérienne et fixe, un peu inclinée, toute la carte visible (`frame`). La Ville cadre son quartier jouable. Écartées : caméra derrière la moto, caméra proche qui suit. En portrait la grille tourne d'un quart de tour (`view.turned`) et les commandes suivent l'écran. Essayée et écartée : la caméra derrière la moto.
- **Ville** : bombes, tirs et bonus n'existent que si `Game` reçoit une carte (`map`). `game.grid` est la seule vérité : le rendu la lit comme une texture (`uMask`), les trous dans les murs et les rubans suivent donc tout seuls. Ne pas reprendre les noms, dessins ou niveaux de Bomberman (Konami).
- **Moto** : un fuseau simple, à peine plus clair et plus épais que son ruban. L'auteur ne veut pas de détails.
- **Rubans** : ils s'effacent après `TRAIL` cases, qui s'allongent (`GROW`) pour que la manche finisse toujours.
- **Couleurs** : bleu cobalt contre rouges, propres au jeu.
- **Équité** : le joueur a un sursis de 0,11 s pour tourner au dernier moment, pas les rouges.
- `prefers-reduced-motion` supprime secousses et ralenti.

## Règles

- Tout texte existe en français et en anglais. Lancer `npm test` après toute modification.
- Essai dans un navigateur : ouvrir `/?essai`, puis `essai.game`, `essai.view`.

## À décider plus tard

- [ ] Mode campagne.
- [ ] Difficulté : à ajuster après de vraies parties (`SPEED`, `BOOST`, `ai.js`).

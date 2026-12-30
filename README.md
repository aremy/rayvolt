# Rayvolt

Duel de rubans de lumière sur une grille suspendue, à moto, vu de dessus. Téléphone, tablette et ordinateur, en français et en anglais. Gratuit, sans publicité, sans compte.

**Jouer : <https://aremy.github.io/rayvolt/>**

## Le jeu

Chaque moto laisse un ruban derrière lui. Toucher un ruban ou le bord élimine ; le ruban d'un éliminé vole en éclats et libère la grille. Les rubans s'effacent par la queue après une certaine distance, qui s'allonge au fil de la manche. Une manche est gagnée quand tous les rouges sont tombés, une partie en trois manches.

Deux cartes :

- **Grille** : le duel pur, sans arme.
- **Ville** : des rues d'une case de large, tirées au sort à chaque manche. Un virage demandé attend le prochain carrefour ; un immeuble arrête la moto sans l'éliminer, sauf si elle traîne. Rouler dans une caisse la brise et donne son bonus. On y lâche des **bombes**, qui explosent en croix ; la croix reste un instant, en mur de lumière mortel pour tous. Un **tir** désintègre le mur ou le ruban devant soi et ouvre un passage. Les immeubles du quartier se démolissent.

Bonus de la Ville, dans les caisses ou dans les rues : losange orange, une bombe de plus ; croix verte, souffle plus long ; double flèche blanche, deux tirs.

- **1 à 3 adversaires rouges**, sur trois niveaux : *Novice* voit court et se trompe, *Pilote* vient couper la route, *As* raisonne en territoire et ferme les portes.
- **Accélération** : elle vide la jauge, qui remonte surtout en longeant un ruban ou un bord.

| | Clavier | Doigt | Manette |
|---|---|---|---|
| Tourner | flèches, ZQSD ou WASD | glisser, sans lever le pouce | croix ou stick |
| Accélérer | Espace ou Maj | bouton à droite | A ou gâchette |
| Bombe (Ville) | X ou K | losange, à gauche | X |
| Tir (Ville) | C ou L | double flèche, à gauche | B |
| Pause | Échap ou P | bouton en haut | Start |

## Installer comme une application

- **iPhone, iPad** : Partager → Sur l'écran d'accueil.
- **Android, ordinateur** : menu du navigateur → Installer.

Le jeu s'ouvre alors en plein écran et marche hors connexion. Les réglages restent dans le navigateur (`localStorage`, clé `rayvolt`). Aucun service extérieur n'est appelé.

## Lancer chez soi

```sh
npm start   # puis http://localhost:8000
npm test    # Node 22 ou plus récent
```

## Mettre en ligne

Une seule fois : **Settings → Pages → Source : GitHub Actions**. Ensuite, chaque envoi sur `main` lance les tests, puis publie le site s'ils passent.

## Licences

[three.js](https://threejs.org) (MIT, `vendor/three/LICENSE`) et la police [Tektur](https://fonts.google.com/specimen/Tektur) (SIL OFL, `assets/LICENSE-fonts.txt`). Motos, décor, sons et musique sont produits par le code.

# Fayzen

Le menu qui regroupe les applis : il les installe, les met à jour et les ouvre. Une seule clé d'accès pour toutes.

**[Télécharger la dernière version](https://github.com/Fayzen78/fayzen/releases/latest)**

## Ajouter une appli

Ajoute-la dans `catalogue/catalogue.json`, avec ses deux images à côté. Elle apparaît chez tout le monde au lancement suivant, sans mise à jour du menu.

- Une appli Windows : `depot` (sur le même compte GitHub), `dossier` et `exe` (où elle s'installe), `donnees` (son dossier dans `%APPDATA%`, pour lui donner la clé).
- Un jeu Roblox : `lien` à la place, avec l'adresse de sa page.

## Développement

`npm install`, `npm start`, `npm test`. Test complet sous Linux : `xvfb-run node test/e2e.cjs`. Installeur : `npm run dist`.
Publier : changer `version` dans `package.json`, envoyer sur `main`, puis Actions > Windows > Run workflow.
Le fichier secret qui crée les clés n'est jamais dans ce dépôt.

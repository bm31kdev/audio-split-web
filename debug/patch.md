
# AudioSplit Studio — Suivi des patchs

Les numéros sont indépendants : les patchs résolus et non résolus ont chacun leur propre ordre chronologique.

## Patchs résolus

### PATCH RÉSOLU N°1 — Le projet est conservé après une retouche IA

**Statut :** résolu dans le code ; vérifications navigateur à compléter

**Date : 29 novembre 2026**

**Zone :** sauvegarde locale des projets et retouche IA

### Diagnostic

J’ai trouvé le défaut dans `app/static/app.js`. Après l’application d’une retouche IA, `applyRefinedStems` effaçait l’identifiant du projet actif. Le bouton d’enregistrement traitait alors le mix comme une nouvelle séparation et créait un doublon. La route `PUT` de `app/api/routes/projects.py` ne savait par ailleurs enregistrer que les réglages, pas remplacer les pistes issues de la retouche.

### Correctif appliqué

Je conserve l’identifiant, le nom et le dossier du projet d’origine pendant la retouche. Lors de l’enregistrement, le client transmet le job de retouche au `PUT`. Le serveur prépare les nouvelles pistes dans un dossier temporaire, garde le fichier source original, puis remplace le dossier du projet avec une sauvegarde de secours. Si le processus s’interrompt pendant l’échange, la récupération au démarrage termine le remplacement ou restaure l’ancien projet. Après une sauvegarde réussie, je détache le job temporaire afin qu’il ne soit pas réappliqué lors des enregistrements suivants.

### Fichiers modifiés

- `app/static/app.js` — conservation du projet actif et envoi du job de retouche lors de la sauvegarde.
- `app/api/routes/projects.py` — remplacement protégé des pistes et récupération après interruption.
- `app/static/index.html` — nouvelle version de cache pour charger le client corrigé.

### Vérifications

- Ruff sur `app/api/routes/projects.py` : réussi.
- Syntaxe JavaScript de `app/static/app.js` : réussie.
- `git diff --check` sur les fichiers modifiés : réussi.
- Parcours complet dans le navigateur : pas encore exécuté.

---

## Patchs non résolus

### PATCH NON RÉSOLU N°1 — Centrage du zoom de courbe

**Statut :** à traiter

**Urgence :** mineure

**Signalé le :** 29 novembre 2026

Le zoom de courbe devrait se centrer sur la position du pointeur. Ce comportement n’a pas été corrigé ni vérifié dans le patch résolu ci-dessus.

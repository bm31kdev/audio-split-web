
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

### PATCH RÉSOLU N°2 — Le zoom reste centré sous le pointeur

**Statut :** résolu dans le code ; interaction navigateur à confirmer

**Date : 29 novembre 2026**

**Zone :** zoom horizontal indépendant des pistes

#### Diagnostic

Le zoom Ctrl + molette changeait la largeur de la piste sans ajuster son défilement horizontal. Le point visé par le pointeur se retrouvait donc décalé et l’utilisateur devait recentrer manuellement la courbe.

#### Correctif appliqué

Je mémorise la position horizontale du pointeur dans la zone audio avant le zoom, puis je recalcule le défilement après le changement de largeur pour garder le même instant sous le pointeur. Le calcul reste indépendant pour chaque piste. Au retour au zoom normal, je retire aussi la largeur forcée.

#### Fichiers modifiés

- `app/static/js/audio-engine.js` — ancrage du zoom sur le pointeur.
- `app/static/app.js` — rechargement de la version corrigée du module.
- `app/static/js/diagnostics-modal.js` — alignement de la référence du module partagé.
- `app/static/js/stem-refinement.js` — alignement de la référence du module partagé.
- `app/static/js/track-state.js` — alignement de la référence du module partagé.
- `app/static/index.html` — rechargement du client corrigé.

#### Vérifications

- `node --check` sur `audio-engine.js`, `app.js`, `diagnostics-modal.js`, `stem-refinement.js` et `track-state.js` : réussi.
- `git diff --check` : réussi.
- Interaction réelle Ctrl + molette dans le navigateur : pas encore exécutée.

---

### PATCH RÉSOLU N°3 — Correctifs 1.7 détaillés avec leurs commits

**Statut :** résolu dans le code ; modal non vérifié dans un navigateur

**Date : 30 novembre 2026**

**Zone :** notes de version françaises et anglaises

#### Diagnostic

La section « Correctifs de bugs » regroupait plusieurs problèmes dans quatre paragraphes généraux. Les lecteurs ne pouvaient pas identifier chaque correction ni retrouver le commit qui l’avait apportée.

#### Correctif appliqué

J’ai remplacé ces résumés par une liste de 21 correctifs séparés, chacun relié à son commit GitHub. J’ai aussi traduit chaque entrée en anglais, actualisé les clés de cache du modal, des traductions et de la feuille de style, et corrigé la description 8D de secours pour indiquer la limite actuelle de cinq positions.

#### Fichiers modifiés

- app/static/components/release-details-modal.html — liste des correctifs et liens de commit.
- app/static/js/i18n.js — textes détaillés en français et en anglais.
- app/static/styles/modals.css — présentation de la liste et de ses liens.
- app/static/app.js — nouvelle clé de cache du client et de ses modules partagés.
- app/static/js/modal-manager.js, audio-engine.js, diagnostics-modal.js, library-text.js, spatial-scene.js, stem-refinement.js, track-state.js, ui-errors.js et ui/task-island.js — chargement cohérent des traductions et du moteur audio.
- app/static/index.html — nouvelle clé de cache du client et des styles.
- debug/patch.md — suivi du patch.

#### Vérifications

- Syntaxe JavaScript de i18n.js et modal-manager.js : réussie.
- Présence des 21 commits liés dans l’historique local : vérifiée.
- git diff --check : réussi.
- Ouverture des liens sur GitHub : les commits ne sont pas encore poussés.

---

### PATCH RÉSOLU N°4 — Ajout du bouton « Lisser les pistes »

**Statut :** résolu dans le code ; modal non vérifié dans un navigateur

**Date : 30 novembre 2026**

**Zone :** barre d’outils du mix et annonce de fonctionnalité

#### Correctif appliqué

J’ai ajouté « Lisser les pistes » à côté de « Retouche IA ». Le bouton ouvre un modal animé dans le style du studio, avec un aperçu décoratif flouté et l’état « En cours de développement ». Les textes sont traduits en français et en anglais ; le modal ne lance pas de traitement audio.

#### Fichiers modifiés

- app/static/index.html — bouton et invalidation du cache client.
- app/static/components/smooth-tracks-modal.html — nouveau modal d’annonce.
- app/static/js/modal-manager.js — chargement et insertion du composant.
- app/static/js/features/modal-setup.js — ouverture et fermeture accessibles.
- app/static/js/i18n.js — textes français et anglais.
- app/static/styles/transform.css — aperçu flouté et présentation responsive.
- debug/patch.md — suivi du patch.

#### Vérifications

- Syntaxe JavaScript : à vérifier.
- Présence du bouton, du composant et des traductions : à vérifier.
- git diff --check : à vérifier.
- Ouverture du modal dans un navigateur : pas encore exécutée.

---

## Patchs non résolus

Aucun patch non résolu actuellement répertorié.

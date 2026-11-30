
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

### PATCH RÉSOLU N°5 — Plage des courbes portée à 200

**Statut :** résolu dans le code ; redémarrage et vérification dans le navigateur requis

**Date : 30 novembre 2026**

**Zone :** courbes de volume, effets et sauvegarde des projets

#### Diagnostic

La sauvegarde du projet répondait avec une erreur 400 dès qu’un point de courbe dépassait l’ancienne limite. Le journal technique précisait « out-of-range parameter automation point » ; l’interface ne montrait qu’un message générique. Les scripts déjà chargés dans le navigateur affichaient des clés de cache plus anciennes que celles du correctif.

#### Correctif appliqué

J’ai aligné les courbes de volume et de tous les effets exprimés en pourcentage sur une plage de 0 à 200, côté moteur audio, modal et validation serveur. L’égaliseur garde sa plage en décibels et le panoramique sa plage gauche/droite. Les valeurs supérieures à 200 restent rejetées sans modifier le projet. J’ai aussi invalidé la clé de cache du client principal pour qu’il recharge les modules corrigés.

#### Fichiers modifiés

- `app/static/js/audio-engine.js` et `app/static/js/modal-manager.js` — plages de saisie et de génération des courbes.
- `app/static/js/effects/` — traitement des niveaux étendus à 200 ; retour du flanger borné pour éviter une rétroaction excessive.
- `app/services/project_store.py` — validation serveur des points jusqu’à 200.
- `app/static/app.js`, `app/static/index.html` et modules liés — clés de cache actualisées.
- `tests/test_projects.py` — acceptation de 200 et rejet de valeurs supérieures sans altérer les données.
- `debug/patch.md` — suivi du correctif.

#### Vérifications

- `tests/test_projects.py` : 18 réussis, 1 ignoré (Windows n’autorise pas le lien symbolique sans privilège).
- Ruff sur `project_store.py` et `test_projects.py` : réussi.
- Syntaxe JavaScript de `audio-engine.js`, `modal-manager.js`, `bass-boost.js` et `bass-saturation.js` : réussie.
- `git diff --check` : réussi.
- Le serveur déjà démarré doit être relancé ; le navigateur doit recharger la page pour utiliser la nouvelle validation.
- Écoute réelle des effets à 200 : pas encore vérifiée.

---

### PATCH RÉSOLU N°6 — Réécriture des guides et notes de version

**Statut :** contenu actualisé en français et en anglais ; affichage navigateur à vérifier

**Date : 30 novembre 2026**

**Zone :** README et modal des nouveautés

#### Correctif appliqué

J’ai réécrit les deux guides autour du parcours réel : Accueil pour importer et séparer, Projets pour classer et retrouver les sauvegardes locales, Studio pour écouter et façonner le mix. J’ai ajouté une capture et une explication pour chacune des trois pages, simplifié le démarrage Windows, documenté les limites et distingué les données persistantes du cache temporaire. J’ai complété le modal 1.7 avec les courbes jusqu’à 200, l’annonce « Lisser les pistes » clairement signalée comme non fonctionnelle pour l’instant, ainsi que les commits locaux correspondants. Les traductions et les clés de cache ont été alignées.

#### Fichiers modifiés

- `README.md` et `README.en.md` — guides complets et bilingues avec les trois captures.
- `app/static/components/release-details-modal.html` et `app/static/js/i18n.js` — fonctionnalités et correctifs 1.7 en français et en anglais.
- `app/static/styles/modals.css` — présentation des références de commits locales.
- `app/static/index.html`, `app/static/app.js` et modules JavaScript concernés — invalidation cohérente du cache des traductions et du modal.
- `debug/patch.md` — suivi du patch.

#### Vérifications

- Syntaxe JavaScript de i18n, modal-manager, app.js, moteur audio, états de piste, scène 8D, retouche, diagnostics, erreurs et Dynamic Island : réussie.
- Présence des quatre nouvelles clés dans les textes français et anglais : vérifiée.
- Présence des trois captures référencées par les README : vérifiée.
- `git diff --check` : réussi.
- Affichage du modal dans le navigateur : pas encore exécuté.

---

### PATCH RÉSOLU N°7 — Liens GitHub des nouveautés récentes

**Statut :** résolu dans le modal ; liens ouverts vers GitHub

**Date : 30 novembre 2026**

**Zone :** références de commits dans les nouveautés 1.7

#### Correctif appliqué

J’ai remplacé les mentions de commits « locaux » par des liens GitHub au même format que le reste du modal, puis retiré le libellé associé. Les hashes `743ad3a` et `5a42e08` restent identiques aux commits concernés.

#### Fichiers modifiés

- `app/static/components/release-details-modal.html` — liens des deux commits.
- `app/static/js/i18n.js` et modules consommateurs — libellé bilingue et clés de cache mises à jour.
- `app/static/styles/modals.css` — apparence cohérente avec les autres liens de commit.
- `app/static/index.html` — invalidation du cache client.
- `debug/patch.md` — suivi du patch.

#### Vérifications

- Présence des liens GitHub et absence de libellés « local » dans le modal : vérifiées.
- Syntaxe JavaScript et `git diff --check` : à exécuter.
- Ouverture réelle des commits depuis GitHub : pas vérifiée ; les commits sont locaux et ne sont pas poussés par ce patch.

---

## Patchs non résolus

Aucun patch non résolu actuellement répertorié.

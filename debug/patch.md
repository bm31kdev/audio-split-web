# Journal des patchs

## Patchs résolus

### PATCH RÉSOLU N°1 — Lancement et désinstallation Windows

**Date :** 2 décembre 2026
**Statut :** ✅ Résolu

#### Problème constaté

Le raccourci de l’installateur lançait PowerShell avec un chemin vers `first-run-ui.ps1` qui n’existait pas dans le dossier ciblé. La fenêtre se fermait aussitôt et AudioSplit ne démarrait pas. L’ancienne configuration pouvait également installer les fichiers à côté de l’installateur téléchargé.

#### Correction apportée

J’ai forcé l’installation du programme dans `%LOCALAPPDATA%\Programs\AudioSplit Studio` et placé les projets et données utilisateur dans `%LOCALAPPDATA%\AudioSplit Studio\data`. J’ai vérifié que l’interface de premier lancement et le script d’installation sont inclus dans le paquet, et que le raccourci les appelle en arrière-plan.

L’installateur ajoute AudioSplit Studio à la liste de désinstallation Windows. La désinstallation interactive demande si les projets, fichiers audio locaux, modèles, cache et journaux doivent être conservés ou supprimés. Une désinstallation silencieuse conserve les données par défaut. Les projets déjà présents dans l’ancien dossier d’installation sont copiés vers le nouvel emplacement sans écraser les fichiers existants.

#### Vérifications exécutées

- Compilation du programme d’installation avec Inno Setup.
- Installation silencieuse dans un dossier de test : scripts du raccourci présents et entrée de désinstallation Windows créée.
- Installation silencieuse avec le chemin par défaut : application placée sous `%LOCALAPPDATA%\Programs` et script de démarrage présent.
- Désinstallation silencieuse : fichiers du programme retirés, données utilisateur conservées.
- `pytest tests/test_config.py` : 3 tests réussis.
- Ruff sur `app/config.py` : aucune erreur.

#### Fichiers concernés

- `app/config.py` : choisit le dossier de données AppData dans une installation et conserve `data/` pour le développement.
- `packaging/windows/AudioSplitStudio.iss` et `packaging/windows/first-run-ui.ps1` : correctifs locaux du paquet Windows; ces fichiers restent exclus du suivi Git.

### PATCH RÉSOLU N°2 — Accents de l’écran de démarrage

**Date :** 2 décembre 2026
**Statut :** ✅ Résolu

#### Problème constaté

Windows PowerShell 5.1 interprète un script UTF-8 sans signature comme de l’ANSI. Les accents et caractères français du lanceur pouvaient donc apparaître mal encodés dans la fenêtre de démarrage.

#### Correction apportée

J’ai placé le code du lanceur dans `app/windows/first-run-ui.ps1` et l’ai enregistré en UTF-8 avec BOM, format reconnu par Windows PowerShell 5.1. Le fichier Inno Setup local pointe maintenant vers ce script suivi par Git; la recette Inno reste privée et non suivie.

#### Fichiers concernés

- `app/windows/first-run-ui.ps1` : source du lanceur avec encodage Windows compatible.
- `packaging/windows/AudioSplitStudio.iss` : chemin de source adapté localement, sans ajout au dépôt.

### PATCH RÉSOLU N°3 — Lisibilité de l’écran de démarrage

**Date :** 2 décembre 2026
**Statut :** ✅ Résolu

#### Problème constaté

La fenêtre de démarrage était étroite et regroupait le statut, l’estimation et les messages dans une zone compacte.

#### Correction apportée

J’ai agrandi la fenêtre, aligné le logo et les textes, et séparé visuellement l’état du traitement, l’estimation et la ligne de profil PC/réseau. Les actions en bas disposent maintenant d’un espacement cohérent.

#### Fichiers concernés

- `app/windows/first-run-ui.ps1` : tailles, marges, hiérarchie et libellés de la fenêtre.

### PATCH RÉSOLU N°4 — Profil du PC et débit réseau

**Date :** 2 décembre 2026
**Statut :** ✅ Résolu

#### Problème constaté

L’écran affichait la même prévision pour tous les ordinateurs et toutes les connexions, sans tenir compte de la machine.

#### Correction apportée

J’ai ajouté la détection locale du nom du processeur, du nombre de cœurs logiques et de la mémoire. Le lanceur mesure aussi le débit descendant en lisant au plus 2 Mio d’un paquet PyPI, sans envoyer de fichier ni de données personnelles. Cette mesure est facultative; si PyPI est inaccessible ou si le test échoue, l’installation continue et indique que le débit n’a pas pu être mesuré.

#### Fichiers concernés

- `install-and-run.ps1` : profil matériel et mesure limitée du débit descendant.
- `app/windows/first-run-ui.ps1` : affichage du processeur, des cœurs, de la RAM et du débit.

### PATCH RÉSOLU N°5 — Estimation variable et relance par raccourci

**Date :** 2 décembre 2026
**Statut :** ✅ Résolu

#### Problème constaté

L’estimation précédente était une durée fixe, sans lien avec le débit mesuré ni l’étape d’installation. Le premier raccourci pouvait aussi dépendre d’un chemin de script situé dans le dossier où l’installateur avait été téléchargé.

#### Correction apportée

J’ai calculé une fourchette de durée à partir du débit descendant, du nombre de cœurs, de la mémoire, des composants à installer et de l’état du moteur local. Le compte à rebours se recalcule à chaque étape et signale clairement un dépassement plutôt que de rester bloqué à zéro. Le test de débit ne se lance que si des composants doivent être téléchargés; au démarrage suivant, il est omis. Il lit un petit échantillon de paquet PyPI, sans envoyer de fichier.

J’ai aussi intégré le lanceur dans le dossier installé et pointé le raccourci vers ce fichier local. L’installateur téléchargé peut ainsi être supprimé après l’installation; les lancements suivants passent par le raccourci du menu Démarrer.

#### Fichiers concernés

- `install-and-run.ps1` : estimation par étapes, prise en compte du PC et de l’état des composants.
- `app/windows/first-run-ui.ps1` : fourchette décomptée, mise à jour par étape et message en cas de dépassement.
- `packaging/windows/AudioSplitStudio.iss` : inclusion locale du lanceur et création du raccourci; fichier de fabrication non suivi par Git.

### PATCH RÉSOLU N°6 — Ouvrir directement AudioSplit dans Chrome

**Date :** 2 décembre 2026
**Statut :** ✅ Résolu

#### Problème constaté

Le raccourci démarrait le serveur local, mais ouvrait ensuite l’adresse dans le navigateur par défaut de Windows. L’utilisateur voulait retrouver directement la page d’AudioSplit dans Chrome à chaque lancement.

#### Correction apportée

J’ai ajouté la détection de Chrome dans les emplacements habituels de Windows. Après le démarrage du serveur, le raccourci ouvre la page locale dans un nouvel onglet Chrome. Si Chrome n’est pas installé, l’application reste accessible dans le navigateur par défaut.

#### Fichiers concernés

- `install-and-run.ps1` : détection du chemin de Chrome et ouverture de l’adresse locale après vérification que le serveur répond.

### PATCH RÉSOLU N°7 — Remplacer le logo du site et de l’installateur

**Date :** 2 décembre 2026
**Statut :** ✅ Résolu

#### Problème constaté

Le site, l’écran de démarrage et les raccourcis Windows utilisaient encore l’ancien logo AudioSplit.

#### Correction apportée

J’ai remplacé l’image affichée dans l’en-tête et les icônes de navigateur. J’ai également créé une icône Windows multi-tailles avec fond transparent, puis relié celle-ci à l’installateur, au raccourci et à l’écran de démarrage.

#### Fichiers concernés

- `logo/audiosplit-logo.png` : nouvel asset pour le site et le lanceur.
- `logo/audiosplit.ico` : nouvelle icône Windows multi-tailles.
- `app/static/index.html` et `app/windows/first-run-ui.ps1` : références du site et du lanceur.
- `packaging/windows/AudioSplitStudio.iss` : icône de l’installateur et asset inclus; recette locale non suivie par Git.

## Patchs non résolus

Aucun patch non résolu consigné dans ce rapport.

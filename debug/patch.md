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

## Patchs non résolus

Aucun patch non résolu consigné dans ce rapport.

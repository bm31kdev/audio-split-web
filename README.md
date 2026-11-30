# AudioSplit Studio

**Séparez une musique en pistes, réglez votre mix et exportez-le en WAV stéréo.** AudioSplit Studio fonctionne localement sur Windows : vos fichiers et vos projets restent sur votre ordinateur.

[Lire ce guide en anglais](README.en.md) · [Dépôt GitHub](https://github.com/bm31kdev/audio-split)

## Les trois pages

### Accueil — importer et séparer

![Page d’accueil d’AudioSplit Studio](logo/photo_readme/home-page-AUDIOsplit.png)

Choisissez un fichier MP3, WAV, FLAC, M4A ou OGG, puis sélectionnez le type de séparation : **Voix + accompagnement** ou **Voix, batterie, basse et instruments**. Les modèles et leur téléchargement se gèrent dans **Paramètres**. Après le traitement, l’analyse musicale peut proposer le BPM et la tonalité à vérifier avant application.

### Projets — organiser et retrouver son travail

![Page Projets d’AudioSplit Studio](logo/photo_readme/projectpage-audiosplit.png)

La page **Projets** sert de bibliothèque locale. Créez des dossiers, enregistrez les séparations et leurs réglages, puis rouvrez un projet dans le Studio. Vous pouvez aussi rechercher, trier, renommer, supprimer, importer ou exporter un projet. Après le premier enregistrement, les changements du projet actif sont sauvegardés automatiquement toutes les 10 secondes.

### Studio — écouter et façonner le mix

![Pistes séparées dans le Studio](logo/photo_readme/studiopageaudiosplit.png)

Chaque piste possède ses commandes de lecture, volume, panoramique, sourdine et Solo. Les courbes automatisent le volume et les effets au fil du morceau ; leurs valeurs en pourcentage vont jusqu’à **200**. L’égaliseur reste exprimé en décibels et le panoramique en gauche/droite. Le bouton **Fx** ouvre les effets disponibles pour la piste.

Le Studio comprend aussi le tempo, la transposition de tonalité sur une seule piste, la spatialisation 8D (jusqu’à cinq positions), la retouche IA des pistes, l’annulation/rétablissement et l’export WAV stéréo. La touche **R** deux fois pendant la lecture crée une baisse temporaire de volume sur la piste survolée. L’effet 8D s’écoute de préférence au casque.

## Installation et lancement sur Windows

Il faut Windows, PowerShell et `winget` (fourni par **App Installer**). Une connexion Internet est nécessaire à l’installation et au premier téléchargement d’un modèle.

1. Téléchargez ou clonez le dépôt, puis ouvrez PowerShell dans le dossier `audio-split`.
2. Lancez la commande :

```powershell
powershell -ExecutionPolicy Bypass -File .\install-and-run.ps1
```

Au premier lancement, le script installe ou vérifie Python 3.11 et FFmpeg, crée l’environnement virtuel et installe les dépendances verrouillées du projet. Il valide ensuite le moteur audio et ouvre l’application dans le navigateur. Les poids du modèle choisi peuvent être téléchargés séparément au premier usage.

Pour les lancements suivants, réutilisez exactement la même commande : le script contrôle l’installation et ouvre l’instance existante si elle tourne déjà. Gardez la fenêtre PowerShell ouverte pendant l’utilisation ; **Ctrl+C** arrête le serveur. Si le script signale qu’une ancienne instance tourne, arrêtez-la dans sa fenêtre PowerShell puis relancez la commande.

## Stockage et limites

AudioSplit Studio n’utilise pas de base de données et n’envoie pas les musiques à un service cloud. Les fichiers de travail se trouvent dans le dossier `data/` :

- `data/library/` contient les projets enregistrés, leurs sources et leurs pistes séparées.
- `data/jobs/` et `data/uploads/` contiennent les séparations et copies temporaires.
- `data/logs/` contient les journaux techniques locaux.

Le bouton **Vider le cache AudioSplit** concerne les données temporaires ; il ne supprime pas la bibliothèque de projets. Les limites actuelles sont de **512 Mio** et **15 minutes** par fichier, **10 Gio** pour le cache temporaire et **20 Gio** pour la bibliothèque. L’export est un WAV stéréo PCM 16 bits.

Les modèles Demucs tournent sur le processeur dans la configuration actuelle. Le mode détaillé et les rendus audio peuvent demander beaucoup de mémoire et de temps. Les modèles téléchargés restent dans leur cache local pour les utilisations suivantes.

## Dépannage

- **`winget` introuvable :** installez *App Installer* depuis le Microsoft Store, rouvrez PowerShell et relancez le script.
- **Le port est déjà utilisé :** le lanceur cherche un port libre entre 8000 et 8010. Arrêtez une ancienne instance si le lanceur vous le demande.
- **Une erreur de sauvegarde ou de séparation apparaît :** ouvrez **Paramètres → Journaux techniques**. Le journal donne le détail local ; l’option de masquage des chemins personnels est activée par défaut lors du partage.
- **Une mise à jour du code vient d’être appliquée :** arrêtez le serveur avec `Ctrl+C`, relancez le script, puis actualisez la page avec `Ctrl+F5`.

## Vérifications du code

Le serveur utilise Python, FastAPI et Demucs. L’interface, le mixeur et les effets sont dans `app/static/`. Les routes HTTP se trouvent dans `app/api/routes/`, les protections HTTP dans `app/api/middleware/` et le stockage local dans `app/services/`.

Pour lancer les vérifications depuis PowerShell :

```powershell
\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
\.venv\Scripts\python.exe -m ruff check app
```

GitHub Actions exécute Ruff et vérifie la syntaxe JavaScript lors des push et des pull requests.

## Créer l’installateur Windows

L’installateur est construit avec Inno Setup 6. Installez le compilateur une seule fois avec WinGet :

```powershell
winget install --id JRSoftware.InnoSetup --exact --accept-package-agreements --accept-source-agreements
```

Depuis la racine du dépôt, compilez le setup :

```powershell
& "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe" .\packaging\windows\AudioSplitStudio.iss
```

Le fichier produit se trouve à la racine du dépôt : `AudioSplitStudioSetup-v1.7.exe`. Il installe AudioSplit Studio dans le profil Windows, puis le raccourci lance le serveur local et ouvre l’application dans le navigateur. Au premier lancement, une connexion Internet est nécessaire pour installer Python 3.11, FFmpeg et les dépendances audio ; les poids Demucs sont téléchargés lors de la première séparation. L’installateur ne les embarque pas. Les projets restent dans le dossier `data` et ne sont pas supprimés par la désinstallation.

## Licence

Le code AudioSplit Studio est publié sous licence [MIT](LICENSE). Les dépendances tierces restent soumises à leurs licences respectives.

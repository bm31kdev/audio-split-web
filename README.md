# AudioSplit Studio

**Séparez une musique en pistes, façonnez votre mix et exportez-le en WAV stéréo.** AudioSplit Studio 1.9 fonctionne sur votre ordinateur Windows : les fichiers audio, les projets et les traitements restent locaux.

[Lire ce guide en anglais](README.en.md) · [Dépôt GitHub](https://github.com/bm31kdev/audio-split) · [Téléchargements et versions](https://github.com/bm31kdev/audio-split/releases)

## Présentation

AudioSplit Studio est un studio audio local qui combine séparation de stems, bibliothèque de projets et mixage dans le navigateur. Le serveur et les modèles audio tournent sur le PC ; les morceaux ne sont pas envoyés à un service cloud. Une connexion Internet reste nécessaire pour installer les dépendances et télécharger les modèles lors de leur première utilisation.

### Séparer une musique

Importez un fichier **MP3, WAV, FLAC, M4A ou OGG**, puis choisissez :

- **Voix + accompagnement** pour une séparation en deux pistes.
- **Séparation détaillée** pour obtenir voix, batterie, basse et autres instruments.
- **Six pistes** pour séparer voix, batterie, basse, guitare, piano et autres instruments. Cette option est expérimentale : les pistes de guitare et de piano peuvent contenir des fuites d’autres instruments.

Plusieurs modèles Demucs sont proposés dans les paramètres, avec des variantes privilégiant la vitesse ou la précision. Le périphérique peut être réglé sur **Automatique**, **GPU NVIDIA** ou **CPU**. Le mode automatique utilise CUDA lorsqu’un GPU compatible est disponible ; sinon, le traitement utilise le CPU. En cas de mémoire GPU insuffisante, AudioSplit peut réessayer avec des segments plus courts et expliquer les options de reprise.

### Mixer et transformer les pistes

Dans le Studio, chaque piste dispose de commandes de volume, panoramique, sourdine, Solo, lecture et effets. Ajoutez des effets tels que l’égaliseur, les filtres, le compresseur, la réverbération, le délai et la largeur stéréo. Les courbes d’automatisation permettent de faire évoluer les réglages pendant le morceau.

Le Studio inclut également :

- Le **tempo** du mix et la transposition de tonalité d’une piste.
- L’**analyse musicale**, qui estime notamment le BPM et la tonalité et permet de vérifier ou corriger les résultats.
- La **spatialisation 8D** avec jusqu’à cinq positions. Ajustez le trajet entre les positions et écoutez le rendu au casque.
- La **retouche IA** par une seconde séparation pour tenter de réduire les fuites entre les pistes. Les fichiers sources et le projet d’origine restent conservés.
- Le **lissage des pistes**, avec réglages d’intensité, de clarté et de transitoires. Il est réversible et ses paramètres sont sauvegardés avec le projet.
- L’annulation et le rétablissement des modifications, ainsi que des raccourcis clavier personnalisables pour la lecture, la navigation, le zoom et la découpe.
- L’export du mix en **WAV stéréo PCM 16 bits**, avec protection du niveau de crête si nécessaire.

### Enregistrer et retrouver ses projets

La page **Projets** organise les créations dans une bibliothèque locale : créez des dossiers, recherchez et triez les projets, puis renommez, supprimez, importez ou exportez une archive complète. Les réglages du mix — pistes, effets, courbes, transformations, spatialisation et lissage — sont enregistrés avec le projet. Le projet actif est sauvegardé automatiquement après son premier enregistrement ; les sauvegardes interrompues peuvent être récupérées au redémarrage.

## Parcours de l’application

### Accueil — importer et séparer

![Page d’accueil d’AudioSplit Studio](logo/photo_readme/home-page-AUDIOsplit.png)

Choisissez votre fichier, votre mode de séparation et, au besoin, votre moteur dans **Paramètres**. La progression du téléchargement initial d’un modèle est indiquée séparément de la progression de séparation.

### Projets — organiser et rouvrir son travail

![Page Projets d’AudioSplit Studio](logo/photo_readme/projectpage-audiosplit.png)

Créez des dossiers, filtrez la bibliothèque par recherche ou tri et rouvrez un projet enregistré. Les archives permettent de transférer ou de sauvegarder un projet complet.

### Studio — écouter et façonner le mix

![Pistes séparées dans le Studio](logo/photo_readme/studiopageaudiosplit.png)

Écoutez les pistes, réglez leur son, ajoutez des effets et automatisez les paramètres sur la durée. Les changements effectués dans un projet enregistré sont sauvegardés automatiquement.

## Installation et lancement sous Windows

AudioSplit Studio est conçu pour Windows 64 bits. Il faut PowerShell et une connexion Internet lors de l’installation ; **winget** (*App Installer*) est utilisé pour installer Python ou FFmpeg s’ils sont absents.

### Avec un installateur Windows

Consultez la page [Téléchargements et versions](https://github.com/bm31kdev/audio-split/releases) et utilisez l’installateur Windows publié avec la version souhaitée, s’il est disponible. L’installateur s’installe dans le profil utilisateur et crée un raccourci de lancement. Les exécutables locaux de compilation ne font pas partie des fichiers du dépôt.

Si Windows affiche un avertissement SmartScreen, vérifiez que le fichier provient bien de la page officielle des versions. Un installateur non signé peut déclencher cet avertissement ; ne désactivez pas Microsoft Defender pour poursuivre. Pour signaler une détection que vous pensez erronée, utilisez le [formulaire Microsoft de soumission de fichier](https://www.microsoft.com/wdsi/filesubmission).

### Depuis les sources

1. Installez Git et ouvrez PowerShell.
2. Clonez le dépôt et placez-vous dans son dossier :

```powershell
git clone https://github.com/bm31kdev/audio-split.git
Set-Location .\audio-split
```

3. Lancez le script de préparation et de démarrage :

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-and-run.ps1
```

Au premier lancement, le script vérifie ou installe **Python 3.11** et **FFmpeg**, crée l’environnement virtuel `.venv`, installe les dépendances verrouillées et valide le moteur audio. Il démarre ensuite le serveur local et ouvre l’application dans le navigateur. Les poids du modèle choisi peuvent être téléchargés séparément lors de sa première utilisation.

Pour les utilisations suivantes, relancez la même commande. Le script vérifie l’installation et réutilise une instance déjà démarrée. Gardez la fenêtre PowerShell ouverte pendant l’utilisation ; **Ctrl+C** arrête le serveur. Si le lanceur détecte une ancienne instance bloquée, arrêtez-la dans sa fenêtre PowerShell puis relancez le script.

## Données, confidentialité et limites

AudioSplit Studio ne nécessite ni compte ni base de données distante. Le traitement audio est local et les morceaux ne sont pas téléversés. Les modèles téléchargés sont conservés dans le cache local pour les utilisations suivantes.

- Pour une installation, la bibliothèque se trouve sous `%LOCALAPPDATA%\AudioSplit Studio\data\library`. Elle est séparée du dossier de l’application ; le désinstalleur demande explicitement si vous souhaitez aussi supprimer les données locales.
- Depuis les sources, les données sont dans `data/` à la racine du dépôt : `library/` pour les projets, `jobs/` et `uploads/` pour les traitements temporaires, et `logs/` pour les journaux techniques.
- **Vider le cache AudioSplit** supprime des données temporaires, pas la bibliothèque des projets.

| Limite | Valeur |
| --- | ---: |
| Taille maximale d’un fichier audio importé | 512 Mio |
| Durée maximale d’un fichier audio | 15 minutes |
| Taille maximale du cache temporaire | 10 Gio |
| Taille maximale de la bibliothèque de projets | 20 Gio |
| Taille maximale d’une archive de projet | 2 Gio |
| Format d’export | WAV stéréo PCM 16 bits |

La séparation et le rendu peuvent prendre du temps et demander beaucoup de mémoire, surtout avec un modèle détaillé, les six pistes ou le CPU.

## Dépannage

- **`winget` est introuvable :** installez *App Installer* depuis le Microsoft Store, rouvrez PowerShell et relancez le script.
- **Le premier démarrage est long :** l’environnement Python, PyTorch et les dépendances audio doivent être préparés ; le modèle de séparation peut aussi être téléchargé séparément.
- **Le port local est déjà utilisé :** le lanceur cherche un port libre entre 8000 et 8010. Arrêtez une ancienne instance si le script le demande.
- **Le GPU manque de mémoire :** choisissez **CPU** dans **Paramètres**, ou relancez la séparation après la reprise proposée par l’application.
- **Une sauvegarde ou une séparation échoue :** consultez **Paramètres → Journaux techniques**. Les journaux sont stockés localement ; le masquage des chemins personnels est activé lors du partage.
- **Le code vient d’être mis à jour :** arrêtez le serveur avec **Ctrl+C**, relancez le script puis actualisez la page avec **Ctrl+F5**.

## Développement et vérifications

Le backend est écrit en Python avec FastAPI ; l’interface utilise des modules JavaScript natifs dans `app/static/`. Les routes HTTP se trouvent dans `app/api/routes/`, les protections des requêtes dans `app/api/middleware/` et les services de stockage et de traitement dans `app/services/`.

Avec Python 3.11, installez les dépendances de développement :

```powershell
python -m pip install -r requirements-dev.txt
```

Lancez Ruff et la suite de tests rapide :

```powershell
python -m ruff check app tests
python -m pytest -m "not slow"
```

Les tests navigateur utilisent Chromium via Playwright. Pour installer ce navigateur dans un environnement de développement :

```powershell
python -m playwright install chromium
```

Pour vérifier la syntaxe de tous les modules JavaScript suivis par Git, avec Node.js 24 :

```powershell
$files = @(git ls-files -- 'app/static/*.js' 'app/static/**/*.js')
foreach ($file in $files) {
    node --check $file
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
```

GitHub Actions exécute Ruff, les tests Pytest qui ne sont pas marqués `slow`, et `node --check` sur les modules JavaScript lors des push et des pull requests.

## Licence

Le code d’AudioSplit Studio est publié sous licence [MIT](LICENSE). Les modèles, bibliothèques et autres dépendances tierces restent soumis à leurs propres licences.

Pour signaler un problème ou proposer une amélioration, ouvrez une [issue GitHub](https://github.com/bm31kdev/audio-split/issues).

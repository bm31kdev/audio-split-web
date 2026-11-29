# AudioSplit Studio

**Séparez une musique, façonnez chaque piste et exportez un mix stéréo — directement sur votre PC.**

[Lire la version anglaise](README.en.md)

## Aperçu de l’application

### Accueil

![Page d’accueil d’AudioSplit Studio](logo/photo_readme/home-page-AUDIOsplit.png)

### Studio

![Vue Studio avec les pistes séparées](logo/photo_readme/studiopageaudiosplit.png)

## Démarrer

Téléchargez le dépôt, ouvrez PowerShell dans le dossier du projet et lancez :

```powershell
powershell -ExecutionPolicy Bypass -File .\install-and-run.ps1
```

Au premier lancement, le script installe Python 3.11, FFmpeg et les dépendances nécessaires s’ils manquent, puis ouvre AudioSplit Studio dans le navigateur. Il affiche l’adresse locale utilisée. Gardez la fenêtre PowerShell ouverte pendant l’utilisation ; `Ctrl+C` arrête le serveur.

Relancez la même commande pour ouvrir l’application plus tard. Le script vérifie l’installation existante et évite de réinstaller les dépendances si elles n’ont pas changé. Il choisit un port libre entre 8000 et 8010 si le port habituel est occupé.

> Le lanceur automatique est prévu pour Windows et utilise `winget`. Si `winget` est absent, installez **App Installer** depuis le Microsoft Store. Une connexion Internet est nécessaire à l’installation et au premier téléchargement des modèles Demucs.

## Faire un mix

1. Sur **Accueil**, choisissez le type de séparation et importez un fichier MP3, WAV, FLAC, M4A ou OGG.
2. Lancez le traitement local. Le mode simple produit la voix et l’accompagnement ; le mode détaillé sépare aussi batterie, basse et autres instruments.
3. Dans **Studio**, écoutez les pistes et ajustez leur volume, panoramique, sourdine ou Solo. Les changements s’entendent immédiatement.
4. Exportez le résultat en WAV stéréo.

Les courbes permettent d’automatiser le volume, le panoramique et les effets dans le temps : ajoutez ou déplacez des points avec la souris. Le bouton **Fx** de chaque piste ouvre les effets disponibles pour cette piste, comme l’égaliseur, le compresseur, la réverbération, le delay ou les effets de basse. Les réglages sont inclus dans l’écoute, les projets et l’export.

AudioSplit analyse aussi le tempo et la tonalité du morceau. Dans le Studio, vous pouvez préécouter puis appliquer un changement de tempo ou de tonalité au mix. La voix et la batterie séparée sont préservées lors de la transposition.

Le bouton globe en haut à droite permet de passer l’application du français à l’anglais.

## Projets et fichiers

Dans **Projets**, créez des dossiers et enregistrez vos séparations sous forme de projets. Un projet conserve les pistes et les réglages du mix ; après le premier enregistrement, il est sauvegardé automatiquement toutes les 10 secondes.

Tout reste sur cet ordinateur, sans base de données ni envoi de vos musiques à un service en ligne :

- Les projets sont dans `data/library/` et restent disponibles après redémarrage.
- Les séparations calculées et copies temporaires sont dans `data/jobs/` et `data/uploads/`.
- **Vider le cache AudioSplit** supprime les données temporaires, pas la bibliothèque de projets.

## À savoir

- Demucs fonctionne actuellement sur le processeur. Le premier traitement télécharge les poids du modèle ; les suivants peuvent réutiliser le cache local.
- Un fichier peut peser jusqu’à **512 Mio** et durer jusqu’à **15 minutes**. Le mode détaillé et l’export peuvent demander beaucoup de mémoire ; l’application bloque les rendus qui dépasseraient ses limites de sécurité.
- Le cache temporaire est limité à **10 Gio** et la bibliothèque de projets à **20 Gio**.
- L’export est un WAV stéréo PCM 16 bits.

## Si le démarrage échoue

Relancez la commande d’installation ci-dessus : elle vérifie l’environnement et peut réparer les dépendances. Si l’erreur indique que `winget` est introuvable, installez **App Installer**. Si tous les ports 8000 à 8010 sont occupés, fermez l’autre instance ou l’application qui les utilise, puis réessayez.

## Journaux techniques

Ouvrez **Paramètres → Journaux techniques** pour consulter ou télécharger les erreurs récentes du serveur et du navigateur. Si le message affiche une référence, recherchez-la dans le journal. L’option **Masquer les chemins personnels** est cochée par défaut et s’applique à l’aperçu et au fichier téléchargé. Relisez le fichier avant de le partager.

Les journaux sont conservés localement dans `data/logs/`. AudioSplit fait tourner les fichiers pour limiter leur taille. Vider le cache audio ne supprime pas les journaux.

## Tests automatiques

Depuis PowerShell, utilisez l’environnement virtuel d’AudioSplit avec Python 3.11.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m playwright install chromium --only-shell
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m pytest
```

GitHub Actions lance Ruff, la vérification de la syntaxe JavaScript avec Node.js et les tests Pytest à chaque push et pull request. Les parcours Chromium vérifient notamment l’import WAV, la lecture, l’export stéréo et la sauvegarde puis la réouverture d’un projet.

Les tests utilisent des WAV générés et des dossiers temporaires. Demucs et FFmpeg sont simulés. Pour lancer seulement les tests sans navigateur, ajoutez `-m 'not browser'` à la commande Pytest.

## Organisation du code

- `app/main.py` assemble l’application FastAPI et sert l’interface.
- `app/api/routes/` regroupe les routes de projets, de séparation, de transformation et de diagnostics.
- `app/api/middleware/` centralise les limites de requêtes et les protections HTTP locales.
- `app/services/` contient le stockage des projets, le runtime audio, les moteurs, l’état temporaire et les journaux.
- `app/static/js/features/` regroupe les contrôleurs d’analyse musicale, de tempo/tonalité et d’initialisation des modaux.
- `app/static/js/ui/` contient les éléments d’interface transversaux, comme la Dynamic Island ; `app/static/js/effects/` contient les effets audio.
- `tests/` contient les tests API, audio et navigateur.

## Pour contribuer

Le serveur est écrit en Python avec FastAPI ; Demucs réalise la séparation. L’interface et le mixeur Web Audio sont dans `app/static/`. Les routes et la bibliothèque locale sont organisées en modules sous `app/`. Il n’y a pas de base de données.

Le lanceur Windows utilise Python 3.11 et le fichier `requirements-windows-py311.lock` pour installer des dépendances verrouillées. Les dépendances directes sont listées dans `requirements.txt`.

## Licence

Le code du projet est sous licence [MIT](LICENSE). Les dépendances tierces conservent leurs licences respectives.

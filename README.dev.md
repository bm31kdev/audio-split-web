# Contribuer à AudioSplit Studio

Ce guide s’adresse aux personnes qui souhaitent installer l’environnement de développement, modifier le code ou proposer une contribution. Pour installer et utiliser l’application, consultez le [guide utilisateur](README.md).

[English developer guide](README.dev.en.md) · [Dépôt GitHub](https://github.com/bm31kdev/audio-split) · [Issues](https://github.com/bm31kdev/audio-split/issues)

## Prérequis

- Windows 64 bits, PowerShell et Git.
- Python **3.11** et FFmpeg. Le script de lancement peut les installer avec `winget` s’ils sont absents.
- Node.js **24** pour vérifier la syntaxe JavaScript.
- Une connexion Internet pour les dépendances et, lors de leur première utilisation, les modèles audio.

## Préparer l’environnement

Clonez le dépôt et ouvrez PowerShell dans son dossier :

```powershell
git clone https://github.com/bm31kdev/audio-split.git
Set-Location .\audio-split
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-and-run.ps1
```

Le script configure l’environnement virtuel `.venv`, installe les dépendances verrouillées et démarre l’application locale. Il réutilise l’environnement lors des lancements suivants. Gardez la fenêtre PowerShell ouverte pendant le développement ; **Ctrl+C** arrête le serveur.

Installez ensuite les dépendances de test et de qualité :

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m playwright install chromium
```

## Architecture

- `app/main.py` configure l’application FastAPI et son shell web.
- `app/api/routes/` contient les routes HTTP ; `app/api/middleware/` contient les protections des requêtes.
- `app/services/` regroupe le stockage local, les projets, le registre des moteurs et les opérations audio.
- `app/static/` contient l’interface HTML/CSS et les modules JavaScript natifs.
- `tests/` contient les tests API, unitaires, audio et navigateur. Les outils audio sont simulés dans les tests qui n’ont pas besoin de vrais modèles.
- `.github/workflows/ci.yml` définit les vérifications CI sur Windows.

### Unités audio et timeline

Pour toute future édition de waveform, distinguez les unités suivantes :

- **Échantillon** : une valeur numérique pour un canal audio à un instant donné.
- **Frame audio** : l’ensemble des échantillons de tous les canaux au même index. La durée d’une frame est `1 / sampleRate`.
- **Seconde de timeline** : position commune aux pistes, mesurée depuis l’origine du morceau. C’est l’unité des positions partagées entre pistes et des interactions utilisateur.
- **Position de piste** : décalage d’une piste depuis l’origine de la timeline, exprimé en secondes.

Les index de frame sont locaux à un `AudioBuffer` et commencent à zéro. Pour convertir une position de timeline en frame source, calculer `round((timelineSeconds - trackOffsetSeconds) * sampleRate)`, puis borner le résultat à `[0, buffer.length]`. Les régions utilisent des bornes **début inclus, fin exclue** `[startFrame, endFrame)` ; leur longueur est donc `endFrame - startFrame`. Ne confondez pas nombre de frames et nombre d’échantillons intercalés (`frames * numberOfChannels`). Les durées et positions communes restent exprimées en secondes afin que des pistes de fréquences d’échantillonnage différentes restent alignées ; quantifiez seulement à la frontière du buffer concerné.

Une sélection temporelle non destructive est un objet immuable `{ startSeconds, endSeconds }` en secondes de timeline, avec une borne de fin exclue ; `null` signifie qu’aucune sélection n’est active. Elle ne contient ni buffer, ni index d’échantillon. Les bornes doivent être finies, non négatives et strictement croissantes. Convertissez-les en frames uniquement au moment d’une opération sur un buffer, sans modifier la source audio.

Les données de développement sont écrites dans `data/`. Ne soumettez pas de projets utilisateur, de fichiers audio, de modèles téléchargés, de journaux ou d’installateurs compilés.

## Vérifications

Lancez Ruff et la suite Pytest habituelle :

```powershell
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m pytest -m "not slow"
```

Vérifiez aussi la syntaxe de tous les modules JavaScript suivis par Git :

```powershell
$files = @(git ls-files -- 'app/static/*.js' 'app/static/**/*.js')
if ($LASTEXITCODE -ne 0 -or !$files.Count) { throw 'No JavaScript files found' }
foreach ($file in $files) {
    node --check $file
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
```

Les tests navigateur utilisent Chromium et font partie de la suite qui n’est pas marquée `slow`. Les tests marqués `slow` peuvent nécessiter des modèles ou des traitements longs ; lancez-les séparément lorsque votre changement les concerne :

```powershell
.\.venv\Scripts\python.exe -m pytest -m slow
```

GitHub Actions exécute Ruff, Pytest avec `-m "not slow"` et `node --check` sur les modules JavaScript lors des push et des pull requests.

## Version et installateur

`app/VERSION` est la source de vérité de la version locale ; l’API et l’interface la lisent directement. La source Inno Setup de l’installateur est exclue localement de Git et porte encore sa propre valeur : elle doit être synchronisée manuellement avant de compiler un nouvel installateur. La version locale n’est pas une publication ; une version devient disponible aux utilisateurs lorsque tu crées et publies une release GitHub portant le tag correspondant (`vMAJOR.MINOR.PATCH`).

## Contribuer

1. Ouvrez une issue pour décrire un problème ou discuter d’un changement important.
2. Créez une branche dédiée et ouvrez une pull request ; ne poussez pas directement sur `main`.
3. Attendez l’approbation du propriétaire avant toute fusion. [CODEOWNERS](.github/CODEOWNERS) désigne le propriétaire du dépôt.
4. Ajoutez des tests ciblés pour les comportements modifiés. Pour tout texte d’interface, mettez à jour les traductions française et anglaise.
5. Lancez les vérifications ci-dessus et indiquez leurs résultats dans votre pull request.
6. Pour une modification visible par les utilisateurs, actualisez également le [guide utilisateur](README.md).

**À configurer dans GitHub :** le fichier CODEOWNERS seul n’impose pas une approbation. Pour rendre cette règle obligatoire, le propriétaire doit activer une règle de branche pour `main` dans **Settings → Rules → Rulesets** (ou **Branches**), exiger une pull request, au moins une approbation et l’approbation des propriétaires de code, puis interdire les poussées directes. Cette configuration requiert un compte avec les droits d’administration du dépôt.

## Licence

Le code est publié sous licence [MIT](LICENSE). Les dépendances, modèles et autres composants tiers conservent leurs licences respectives.

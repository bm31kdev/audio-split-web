# AudioSplit Studio

**Séparez une musique en pistes, façonnez votre mix et exportez-le en WAV stéréo.**

[English](README.en.md) · [Guide des développeurs](README.dev.md) · [Dépôt GitHub](https://github.com/bm31kdev/audio-split)

## Installer AudioSplit Studio

1. Ouvrez la page [Téléchargements et versions](https://github.com/bm31kdev/audio-split/releases).
2. Téléchargez l’installateur Windows **`.exe`** associé à la version souhaitée.
3. Double-cliquez sur le fichier **`.exe`**, suivez les étapes affichées, puis lancez AudioSplit Studio depuis le raccourci créé dans le menu Démarrer.

Vous n’avez pas besoin de cloner le dépôt ni d’installer Python ou FFmpeg vous-même : l’installateur prépare automatiquement l’environnement nécessaire. Une connexion Internet est requise pour l’installation initiale et le téléchargement des modèles. Les modèles sont ensuite conservés localement. La version disponible et son installateur sont indiqués sur la page des versions.

Le numéro affiché sur la page des versions est celui de l’installateur ; les fonctionnalités peuvent varier selon la version téléchargée.

## Fonctionnalités

- **Séparation audio :** importez des fichiers MP3, WAV, FLAC, M4A ou OGG. Choisissez deux pistes (voix et accompagnement), une séparation détaillée (voix, batterie, basse et autres instruments) ou le mode expérimental à six pistes (voix, batterie, basse, guitare, piano et autres instruments).
- **Choix du calcul :** dans **Paramètres**, consultez les modèles Demucs déjà téléchargés, téléchargez-en d’autres avec leur taille indicative et suivez leur progression dans l’îlot dynamique. Seuls les modèles installés sont proposés pour les prochaines séparations. Choisissez aussi le mode automatique, un GPU NVIDIA compatible ou le CPU. Le mode six pistes est expérimental ; la guitare et le piano peuvent contenir des fuites d’autres instruments.
- **Mixage multipiste :** réglez volume, panoramique, sourdine et Solo ; ajoutez des effets et automatisez les réglages au fil du morceau.
- **Outils musicaux :** analyse du BPM et de la tonalité, réglage du tempo, transposition d’une piste et spatialisation 8D réglable, à écouter de préférence au casque.
- **Retouche et lissage :** relancez HTDemucs FT sur la source originale, comparez les versions avant/après par piste et choisissez une qualité recommandée (adaptée au CPU/GPU) ou maximale (plus lente). Le gain dépend du morceau. Le lissage reste réversible et réglable.
- **Projets locaux :** organisez les projets dans des dossiers, retrouvez-les par recherche, sauvegardez automatiquement le mix et importez ou exportez une archive complète.
- **Édition et export :** annulez ou rétablissez vos changements, utilisez les raccourcis clavier personnalisables (niveaux réglables : R entre 0 et 100 %, V entre 100 et 200 %, entre deux positions) et exportez un WAV stéréo PCM 16 bits.

## Fichiers et confidentialité

AudioSplit Studio traite les morceaux sur votre ordinateur et ne les envoie pas à un service cloud. Les projets et les fichiers audio locaux restent sur le PC. Vous pouvez choisir de conserver ou de supprimer les données locales lors de la désinstallation.

La taille maximale d’un fichier audio est de **512 Mio**, pour une durée maximale de **15 minutes**. Les modèles téléchargés sont conservés dans le cache local pour les utilisations suivantes.

Pour un problème ou une question, consultez les [issues du projet](https://github.com/bm31kdev/audio-split/issues). Pour contribuer au code, utilisez le [guide des développeurs](README.dev.md).

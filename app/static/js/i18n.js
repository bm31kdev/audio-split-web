// UI strings live in one place so French and English always evolve together.



const messages = {

  fr: {
    'shortcuts.volumeSettings': 'Niveaux de volume des raccourcis',
    'shortcuts.cutVolumeTarget': 'Niveau cible R · 0–100 %',
    'shortcuts.restoreVolumeTarget': 'Niveau cible V · 100–200 %',
    'status.finishedOnDevice': 'Séparation terminée · périphérique utilisé : {device}.', 'status.cachedOnDevice': 'Résultat chargé depuis le cache · calcul précédent : {device}.',
    'status.cacheWaiting': 'Une piste termine son chargement… nouvelle tentative.',
    'releaseDetails.gpuFix': 'Le périphérique CPU ou GPU NVIDIA est sélectionnable. Le mode automatique détecte CUDA avec PyTorch et indique le périphérique réellement utilisé.', 'releaseDetails.gpuCommit': 'Commit ef81d60 · GitHub', 'releaseDetails.pathFix': 'Le tracé 8D reste visible pendant le déplacement des courbes ; le repère pointillé signale le passage à l’arrière.', 'releaseDetails.pathCommit': 'Commit 006cbb6 · GitHub',
    'errors.memory': 'Mémoire insuffisante dans le navigateur. Fermez d’autres onglets ou utilisez un morceau plus court.',
    'errors.file': 'Ce fichier audio ne peut pas être lu. Vérifiez son format et réessayez.',
    'errors.network': 'La connexion au serveur local a été interrompue. Vérifiez qu’AudioSplit Studio est lancé, puis réessayez.',
    'errors.cancelled': 'Opération annulée.', 'errors.reference': 'Réf. {id}',
    'diagnostics.title': 'Journaux techniques', 'diagnostics.description': 'Consultez les erreurs récentes du studio et téléchargez une copie à partager.',
    'diagnostics.redact': 'Masquer les chemins personnels', 'diagnostics.loading': 'Chargement du journal…', 'diagnostics.empty': 'Aucune erreur enregistrée.',
    'diagnostics.error': 'Impossible de lire le journal technique.', 'diagnostics.refresh': 'Actualiser', 'diagnostics.download': 'Télécharger le journal',
    'diagnostics.restart': 'Les journaux ne sont pas disponibles sur ce serveur. Redémarrez AudioSplit Studio, puis actualisez la page.',
    'spatial.serverOutdated': 'Le serveur AudioSplit est trop ancien pour ces réglages 8D. Redémarrez le serveur puis réessayez d’enregistrer.',
    'refine.open': 'Retouche IA', 'refine.title': 'Retoucher les pistes par IA', 'refine.description': 'Une seconde séparation avec HTDemucs FT cherche à réduire les fuites entre les pistes et les artefacts.',
    'refine.quality': 'Qualité de la retouche', 'refine.qualityRecommended': 'Recommandée · optimisée selon le périphérique', 'refine.qualityMaximum': 'Maximum · plus lent, surtout sur CPU', 'refine.qualityHint': 'Plus de décalages d’inférence peuvent améliorer la séparation, au prix d’un calcul plus long. Comparez le résultat avant de l’appliquer.',
    'refine.idle': 'Le calcul se fait sur cet ordinateur et peut prendre plusieurs minutes.', 'refine.track': 'Piste à comparer', 'refine.compare': 'Comparer les versions', 'refine.original': 'Avant', 'refine.refined': 'Après',
    'refine.queued': 'Retouche en attente…',
    'refine.serverOutdated': 'Le serveur AudioSplit est encore sur une ancienne version. Relancez-le, puis réessayez la retouche.',
    'refine.openTask': 'Ouvrir la retouche', 'refine.taskReady': 'Retouche IA prête à comparer', 'refine.restartRequired': 'Retouche IA · serveur à relancer', 'refine.cancelError': 'Impossible d’annuler la retouche',
    'refine.discard': 'Écarter le résultat', 'refine.originalMixHint': 'Rouvrez le mix d’origine pour appliquer ce résultat.',
    'refine.comparisonHint': 'Écoutez les pistes au tempo d’origine, sans les effets du mix.', 'refine.copyHint': 'La retouche pourra être enregistrée comme une nouvelle version dans Projets.', 'refine.play': 'Lire la retouche', 'refine.pause': 'Mettre en pause', 'refine.seek': 'Position de lecture',
    'smooth.open': 'Lisser les pistes', 'smooth.title': 'Lisser les pistes', 'smooth.eyebrow': 'NIVEAU & CLARTÉ', 'smooth.description': 'Stabilisez le niveau de toutes les pistes tout en préservant leur impact et leur clarté.', 'smooth.scopeHeading': 'Portée du traitement', 'smooth.scopeLabel': 'Portée', 'smooth.scopeAll': 'Toutes les pistes', 'smooth.scopeAutomatic': 'Toutes les pistes', 'smooth.previewTitle': 'Niveau plus régulier', 'smooth.previewDescription': 'Réduit les écarts de volume sans écraser les attaques.', 'smooth.previewTag': 'TRAITEMENT', 'smooth.before': 'Avant', 'smooth.after': 'Après', 'smooth.settingsHeading': 'Réglages', 'smooth.intensity': 'Intensité du lissage', 'smooth.intensityHint': 'Un réglage modéré pour garder un son naturel.', 'smooth.intensityValue': 'Intensité', 'smooth.keepClarity': 'Préserver la clarté', 'smooth.keepTransients': 'Préserver les attaques', 'smooth.previewOnly': 'Traitement réversible. Cliquez pour lisser toutes les pistes.', 'smooth.active': 'Lissage actif sur toutes les pistes · temps réel et réversible.', 'smooth.apply': 'Lisser toutes les pistes', 'smooth.remove': 'Retirer le lissage',
    'refine.run': 'Lancer la retouche', 'refine.cancel': 'Annuler la retouche', 'refine.preparing': 'Préparation de la retouche IA…', 'refine.modelLoading': 'Retouche IA · chargement du modèle…', 'refine.downloading': 'Retouche IA · téléchargement du modèle · {percent} %', 'refine.running': 'Retouche IA · {percent} %',
    'refine.cancelling': 'Annulation de la retouche…', 'refine.cancelled': 'Retouche annulée.', 'refine.ready': 'Retouche prête. Comparez les pistes avant d’appliquer le résultat.', 'refine.applying': 'Chargement des pistes retouchées dans le mix…',
    'refine.applied': 'Pistes retouchées chargées dans le mix.', 'refine.error': 'La retouche a échoué. Réessayez.', 'refine.audioError': 'Cette piste ne peut pas être lue.', 'refine.sourceChanged': 'Le mix a changé. Rouvrez la retouche depuis le mix actuel.', 'refine.savePending': 'Attendez la sauvegarde des réglages du projet avant d’appliquer la retouche.',
    'spatial.viewControls': 'Orientation du schéma', 'spatial.perspective': 'Perspective', 'spatial.topView': 'Vue du dessus', 'spatial.cameraHint': 'Fond : tourner la vue · glissez un segment pour modifier sa courbe.', 'spatial.pointHint': 'Déplacez les positions ou glissez un segment pour courber le trajet.', 'spatial.editCurve': 'Modifier la courbe entre deux positions',
    'spatial.frontLeft': 'Avant gauche', 'spatial.frontRight': 'Avant droite', 'spatial.backLeft': 'Arrière gauche', 'spatial.backRight': 'Arrière droite',
    'spatial.motion': 'Mouvement et relief', 'spatial.stereoFocus': 'Contraste gauche/droite', 'spatial.transition': 'Passage entre les points', 'spatial.gain': 'Gain 8D',
    'spatial.reset': 'Réinitialiser le 8D', 'spatial.resetDone': 'Effet 8D désactivé sur toutes les pistes.', 'spatial.empty': 'Ajoutez une position pour créer un trajet 8D.',
    'curveReset.title': 'Réinitialiser les courbes', 'curveReset.description': 'Choisissez les courbes à remettre à leurs valeurs par défaut sur la piste {track}.', 'curveReset.scope': 'Courbes de la piste',
    'curveReset.single': 'Une seule courbe', 'curveReset.all': 'Toutes les courbes', 'curveReset.choose': 'Courbe à réinitialiser', 'curveReset.confirm': 'Réinitialiser',
    'curveReset.allDone': 'Toutes les courbes de la piste ont été réinitialisées.', 'curveReset.singleDone': 'Courbe « {parameter} » réinitialisée.',
    'spatial.punchy': 'Très marqué', 'spatial.smooth': 'Progressif', 'spatial.sharp': 'Rapide au passage',
    'spatial.distance': 'Distance', 'spatial.near': 'Proche', 'spatial.far': 'Loin', 'spatial.preview': 'Préécouter', 'spatial.compare': 'Sans 8D', 'spatial.speed': 'Vitesse du trajet', 'spatial.slow': 'Lent', 'spatial.fast': 'Rapide', 'spatial.intensity': 'Intensité 8D', 'spatial.soft': 'Doux', 'spatial.strong': 'Prononcé', 'spatial.stopPreview': 'Arrêter la préécoute', 'spatial.previewFailed': 'La préécoute n’a pas pu démarrer.',

    'app.tagline': 'Séparez. Mixez. Exportez.', 'app.local': '● Traitement local', 'nav.home': 'Accueil', 'nav.studio': 'Studio', 'footer.telegram': 'Rejoindre sur Telegram', 'footer.telegramAria': 'Ouvrir le Telegram d’AudioSplit Studio dans un nouvel onglet', 'footer.discord': 'Rejoindre sur Discord', 'footer.discordAria': 'Ouvrir le serveur Discord d’AudioSplit Studio dans un nouvel onglet', 'projects.eyebrow': 'ESPACE DE TRAVAIL',

    'automation.eyebrow': 'AUTOMATISATION', 'automation.title': 'Automatisation', 'automation.description': 'Réglez le volume ou les effets au fil du morceau directement sur la courbe.', 'automation.hint': 'Cliquez pour créer un point · Glissez un point pour le déplacer', 'automation.curveLabel': 'Courbe d’automatisation : cliquez pour ajouter un point et faites-le glisser pour le déplacer.', 'automation.lane': 'Que voulez-vous régler ?', 'automation.position': 'Position du point', 'automation.playhead': 'Curseur de lecture', 'automation.add': 'Ajouter un point ici', 'automation.noPoints': 'Aucun point pour le moment. Cliquez sur la courbe pour en ajouter un.', 'automation.removePoint': 'Supprimer ce point', 'automation.open': 'Ouvrir la courbe de {track}', 'automation.button': 'Courbe', 'automation.effectAction': 'ACTION', 'automation.effectRemoveTitle': 'Supprimer cet effet ?', 'automation.effectRemoveConfirm': '« {effect} » et ses automatisations seront retirés de la piste {track}.', 'automation.effectRemove': 'Supprimer l’effet', 'automation.effectRemoveHint': 'L’effet et ses points d’automatisation seront retirés de cette piste.', 'automation.effectRemoved': 'Effet supprimé de la piste.', 'timeline.zoomHint': 'Maintenez Ctrl et utilisez la molette pour zoomer cette piste uniquement.', 'timeline.zoomControls': 'Zoom de la timeline de la piste', 'timeline.zoomIn': 'Zoomer', 'timeline.zoomOut': 'Dézoomer',

    'automation.param.pan': 'Panoramique', 'automation.param.volume': 'Volume', 'automation.param.saturation': 'Saturation basse', 'automation.param.bassBoost': 'Renfort des basses', 'automation.param.compressor': 'Compresseur', 'automation.param.eqLow': 'Égaliseur · graves', 'automation.param.eqMid': 'Égaliseur · médiums', 'automation.param.eqHigh': 'Égaliseur · aigus', 'automation.param.reverb': 'Réverbération', 'automation.param.delay': 'Delay', 'automation.param.highPass': 'Filtre passe-haut', 'automation.param.lowPass': 'Filtre passe-bas', 'automation.param.width': 'Largeur stéréo', 'automation.param.ducking': 'Ducking voix', 'automation.param.chorus': 'Chorus', 'automation.param.flanger': 'Flanger', 'automation.param.phaser': 'Phaser', 'automation.param.tremolo': 'Trémolo', 'automation.param.bitcrusher': 'Bitcrusher', 'automation.param.gate': 'Noise gate', 'automation.param.deEsser': 'De-esser', 'automation.param.limiter': 'Limiteur', 'automation.param.exciter': 'Exciter',

    'panCurves.eyebrow': 'AUTOMATISATION', 'panCurves.title': 'Courbes prédéfinies', 'panCurves.description': 'Courbe pour {parameter} : glissez un préréglage sur cette piste.', 'panCurves.open': 'Ouvrir les courbes prédéfinies', 'panCurves.openFor': 'Ouvrir les courbes prédéfinies pour {parameter}', 'panCurves.button': 'Courbes', 'panCurves.drag': 'À glisser', 'panCurves.dragHint': 'Déposez sur la courbe voulue, sur n’importe quelle piste', 'panCurves.dragOrClick': 'Glisser-déposer ou cliquer pour appliquer', 'panCurves.applied': 'Courbe appliquée à {parameter}.', 'panCurves.leftRight': 'Progression montante', 'panCurves.leftRightHint': 'Passe progressivement du minimum au maximum.', 'panCurves.rightLeft': 'Progression descendante', 'panCurves.rightLeftHint': 'Passe progressivement du maximum au minimum.', 'panCurves.centerLeft': 'Montée puis retour', 'panCurves.centerLeftHint': 'Monte jusqu’au maximum puis revient.', 'panCurves.centerRight': 'Descente puis retour', 'panCurves.centerRightHint': 'Descend jusqu’au minimum puis revient.', 'panCurves.pingPong': 'Oscillation lente', 'panCurves.pingPongHint': 'Oscille lentement entre les deux extrêmes.', 'panCurves.fastPingPong': 'Oscillation rapide', 'panCurves.fastPingPongHint': 'Oscille rapidement entre les deux extrêmes.', 'panCurves.sweep2s': 'Gauche ↔ droite · 2 s', 'panCurves.sweep2sHint': 'Passe de gauche à droite en 2 s, puis revient en 2 s sur toute la piste.',

    'key.eyebrow': 'TONALITÉ', 'key.title': 'Choisir la tonalité cible', 'key.description': 'La transposition conserve le mode majeur ou mineur et ne touche que la piste instrumentale choisie.', 'key.source': 'Tonalité d’origine', 'key.sourceMissing': 'Analysez le morceau ou choisissez sa tonalité d’origine avant de la transposer.', 'key.noInstrumentTracks': 'Aucune piste instrumentale à transposer dans ce projet.', 'key.modeMismatch': 'La transposition conserve le mode majeur ou mineur. Choisissez une tonalité du même mode.', 'transform.open': 'Tempo et tonalité', 'transform.eyebrow': 'RÉGLAGES DU MIX', 'transform.tempoSection': 'Tempo', 'transform.tempoHint': 'Ajustez la vitesse de toutes les pistes.', 'transform.keySection': 'Tonalité', 'transform.keyHint': 'Choisissez la piste et la tonalité cible.', 'transform.chooseKey': 'Choisir une tonalité', 'transform.pitchTrack': 'Piste à transposer',

    'interaction.cancel': 'Annuler', 'interaction.confirm': 'Confirmer', 'interaction.close': 'Fermer', 'interaction.newName': 'Nouveau nom', 'interaction.folderExact': 'Nom exact du dossier', 'interaction.projectExact': 'Nom exact du projet', 'interaction.exactHint': 'Le nom doit correspondre exactement pour continuer.', 'interaction.renameTitle': 'Renommer', 'interaction.renameDescription': 'Saisissez le nouveau nom.', 'interaction.rename': 'Renommer', 'interaction.save': 'Enregistrer', 'interaction.replaceTitle': 'Remplacer le mix actuel ?', 'interaction.replaceMessage': 'La séparation actuelle n’est pas enregistrée comme projet. Elle sera remplacée avec ses réglages de mixage.', 'interaction.exportWarningTitle': 'Niveau d’export élevé', 'interaction.exportAnyway': 'Exporter quand même', 'interaction.cacheDescription': 'Vérifiez les éléments qui seront supprimés avant de vider le cache.',

    'transform.title': 'Tempo et tonalité', 'transform.original': 'Origine', 'transform.result': 'Après modification', 'transform.semitonesValue': '{value} demi-tons', 'transform.qualityWarning': 'Cette variation importante de tempo ou de tonalité peut réduire la qualité sonore. Préécoutez le résultat avant de l’appliquer.', 'transform.description': 'Le tempo agit sur toutes les pistes ; la tonalité seulement sur la piste choisie.', 'transform.sourceBpm': 'Tempo d’origine (BPM)', 'transform.targetBpm': 'Tempo cible (BPM)', 'transform.pitch': 'Transposition (demi-tons)', 'transform.noPitchTracks': 'Aucune piste instrumentale', 'transform.preview': 'Préécouter', 'transform.reanalyze': 'Refaire l’analyse', 'transform.reanalyzeUnavailable': 'Le fichier audio d’origine n’est pas disponible.', 'transform.reanalyzed': 'Analyse actualisée', 'transform.apply': 'Appliquer au mix', 'transform.reset': 'Réinitialiser', 'transform.hint': 'Les pistes originales restent intactes. L’application conserve ces réglages dans le projet.', 'transform.ready': 'Prêt', 'transform.rendering': 'Rendu des pistes…', 'transform.decoding': 'Chargement des pistes dans le mixeur…', 'transform.previewReady': 'Préécoute prête · appliquez pour conserver', 'transform.applied': 'Réglages appliqués', 'transform.pending': 'Préécoute à mettre à jour', 'transform.error': 'Transformation impossible', 'transform.noSource': 'Les stems d’origine ne sont plus disponibles. Rechargez le projet ou relancez la séparation.', 'transform.memoryLimit': 'Le rendu dépasserait la limite mémoire du mixeur. Réduisez la durée du morceau.', 'transform.sourceBpmMissing': 'Indiquez le tempo d’origine pour modifier le BPM.', 'transform.tempoRangeError': 'Le tempo cible doit rester entre 50 % et 200 % du tempo d’origine.', 'transform.pitchRangeError': 'La transposition doit rester entre −12 et +12 demi-tons.',

    'analysis.title': 'Analyse musicale', 'analysis.description': 'Analyse locale des 90 premières secondes ; vérifiez les estimations après la séparation.', 'analysis.reviewTitle': 'Informations détectées', 'analysis.reviewDescription': 'Vérifiez ou corrigez le tempo et la tonalité avant de continuer.', 'analysis.accept': 'Accepter et ouvrir le studio', 'analysis.acceptNote': 'Les valeurs acceptées serviront de référence au tempo et à la tonalité du projet.', 'analysis.waiting': 'Analyse en attente', 'analysis.decoding': 'Lecture du fichier…', 'analysis.calculating': 'Calcul des estimations…', 'analysis.complete': 'Analyse terminée', 'analysis.lowConfidence': 'Estimation incertaine', 'analysis.error': 'Analyse indisponible', 'analysis.duration': 'Durée', 'analysis.channels': 'Canaux', 'analysis.channelsShort': 'canaux', 'analysis.mono': 'Mono', 'analysis.sampleRate': 'Fréquence', 'analysis.bitDepth': 'Profondeur', 'analysis.peak': 'Crête', 'analysis.rms': 'Niveau RMS', 'analysis.meter': 'Mesure probable', 'analysis.bpm': 'Tempo (BPM)', 'analysis.key': 'Tonalité', 'analysis.major': 'majeur', 'analysis.minor': 'mineur', 'analysis.unknown': 'Indéterminée', 'analysis.notAvailable': 'Indisponible', 'analysis.estimated': 'Estimée', 'analysis.corrected': 'Corrigée manuellement', 'analysis.confidenceHigh': 'confiance haute', 'analysis.confidenceMedium': 'confiance moyenne', 'analysis.confidenceLow': 'confiance faible', 'analysis.note': 'Les niveaux sont calculés sur cet extrait. Corriger les valeurs ne change pas encore la vitesse ni la hauteur du son.',

    'hero.eyebrow': 'STUDIO DE STEMS', 'hero.title': 'Redonnez de l’espace<br>à votre musique.', 'hero.description': 'Extrayez la voix, ajustez chaque piste et créez votre version stéréo.',

    'shortcuts.eyebrow': 'AUDIO SPLIT STUDIO', 'shortcuts.title': 'Raccourcis clavier', 'shortcuts.description': 'Cliquez sur Modifier pour choisir vos touches. Vos choix sont enregistrés sur cet ordinateur.', 'shortcuts.triggerTitle': 'Afficher les raccourcis clavier', 'shortcuts.space': 'Espace', 'shortcuts.play': 'Lecture / pause', 'shortcuts.seek': 'Reculer / avancer de 10 s', 'shortcuts.seekBack': 'Reculer de 10 s', 'shortcuts.seekForward': 'Avancer de 10 s', 'shortcuts.seekBackLarge': 'Reculer de 30 s', 'shortcuts.seekForwardLarge': 'Avancer de 30 s', 'shortcuts.start': 'Aller au début', 'shortcuts.end': 'Aller à la fin', 'shortcuts.change': 'Modifier', 'shortcuts.listening': 'Appuyez…', 'shortcuts.listeningHint': 'Appuyez sur la touche à attribuer. Échap annule.', 'shortcuts.cancelled': 'Modification annulée.', 'shortcuts.duplicate': 'Cette combinaison est déjà attribuée à une autre commande.', 'shortcuts.invalidKey': 'Choisissez une touche sans Ctrl, Alt ni touche système.', 'shortcuts.saved': 'Raccourci enregistré sur cet ordinateur.', 'shortcuts.reset': 'Réinitialiser les raccourcis', 'shortcuts.resetDone': 'Raccourcis par défaut restaurés.', 'shortcuts.keyboardHelp': 'Chaque combinaison ne peut être attribuée qu’à une seule commande.', 'shortcuts.undoKeys': 'Ctrl + Z', 'shortcuts.undo': 'Annuler la dernière modification', 'shortcuts.redoKeys': 'Ctrl + Y', 'shortcuts.redo': 'Rétablir la dernière modification', 'shortcuts.ctrlWheel': 'Ctrl + molette', 'shortcuts.zoom': 'Zoomer la piste sous le pointeur', 'shortcuts.doubleR': 'R · deux fois', 'shortcuts.cutTrack': 'Survolez une piste et appuyez deux fois sur R pour la couper', 'shortcuts.cutTarget': 'La piste sous le pointeur est détectée automatiquement. Aucune piste n’est à choisir dans ce modal.', 'shortcuts.cutNote': 'Pendant la lecture, placez le pointeur sur la piste voulue, appuyez sur R au début puis une seconde fois à la fin. Une séquence ne touche qu’une seule piste.', 'shortcuts.cutHoverRequired': 'Survolez une piste avec le pointeur et appuyez sur R pour marquer le début.', 'shortcuts.cutFirstPress': 'Début de coupure marqué sur {track}. Gardez le pointeur sur cette piste et appuyez de nouveau sur R à la fin.', 'shortcuts.cutTrackUnavailable': 'La piste {track} n’est pas chargée dans ce projet.', 'shortcuts.cutTooShort': 'Appuyez sur R une seconde fois au moins 0,06 s après la première pression.', 'shortcuts.cutAppliedTrack': 'Coupure créée sur {track}.', 'shortcuts.studioHint': 'Espace : lecture/pause · ←/→ : ±10 s',

    'import.title': 'Importez votre morceau', 'import.formats': 'MP3, WAV, FLAC, M4A ou OGG', 'split.type': 'Type de séparation', 'split.simple': 'Voix + accompagnement', 'split.detailed': 'Détaillée : voix, batterie, basse, instruments', 'split.sixStems': 'Six pistes : voix, batterie, basse, guitare, piano, autres instruments (expérimental)', 'split.sixStemsNote': 'Séparation expérimentale : guitare et piano peuvent contenir des fuites d’autres instruments. Comparez le résultat à la séparation détaillée avant de choisir.',

    'file.choose': 'Choisir un fichier', 'file.separate': 'Séparer la voix et l’accompagnement', 'file.cancel': 'Annuler la séparation',

    'cache.clear': 'Vider le cache AudioSplit', 'cache.title': 'Supprimer uniquement le cache temporaire. Les projets enregistrés dans Projets sont conservés.', 'cache.confirm': 'Vider le cache AudioSplit ?\n\nCela supprimera de ce PC :\n• les séparations déjà calculées (voix, accompagnement, batterie, basse, instruments) ;\n• les copies temporaires des musiques importées.\n\nLes fichiers audio originaux et les projets enregistrés dans Projets ne seront pas supprimés.',

    'mixer.eyebrow': 'MIXAGE', 'mixer.title': 'Vos pistes', 'mixer.toolsGroup': 'Outils du mix', 'mixer.playbackGroup': 'Commandes de lecture', 'play.title': 'Écouter le mix', 'pause.title': 'Mettre la lecture en pause', 'resume.title': 'Reprendre la lecture', 'stop.title': 'Arrêter', 'history.undo': 'Annuler la dernière modification · Ctrl+Z', 'history.redo': 'Rétablir la dernière modification · Ctrl+Y', 'history.undoFailed': 'Impossible d’annuler cette modification.', 'history.redoFailed': 'Impossible de rétablir cette modification.', 'export': 'Exporter le mixage WAV stéréo',

    'spatial.action': 'Transformer en 8D', 'spatial.description': 'Choisir une piste ou toutes pour appliquer la spatialisation 8D.', 'spatial.modalEyebrow': 'SCÈNE BINAURALE', 'spatial.modalTitle': 'Votre espace 8D', 'spatial.modalDescription': 'Placez jusqu’à cinq positions et choisissez les pistes concernées.', 'spatial.targetLabel': 'PISTES CONCERNÉES', 'spatial.allTracks': 'Toutes les pistes', 'spatial.sceneTitle': 'Scène audio tridimensionnelle', 'spatial.sceneDescription': 'Déplacez les positions ou glissez un segment pour courber le trajet sans ajouter de point.', 'spatial.front': 'Avant', 'spatial.back': 'Arrière', 'spatial.listenerLegend': 'Vous', 'spatial.sourcePositions': 'POSITIONS DU SON', 'spatial.addPoint': 'Ajouter une position', 'spatial.sourcePosition': 'Position audio {number}', 'spatial.left': 'Gauche', 'spatial.right': 'Droite', 'spatial.center': 'Centre', 'spatial.removePosition': 'Supprimer la position {number}', 'spatial.height': 'Hauteur', 'spatial.below': 'Sous vous', 'spatial.above': 'Au-dessus', 'spatial.headphones': 'Le relief se perçoit mieux au casque, avec la sortie stéréo activée.', 'spatial.apply': 'Appliquer et écouter', 'spatial.noTracks': 'Importez une musique ou ouvrez un projet avant d’appliquer l’effet 8D.', 'spatial.waitForTransform': 'Attendez la fin du rendu tempo et tonalité avant de lancer le mix 8D.', 'spatial.analyzing': 'Préparation de la scène 3D… {count} piste(s)', 'spatial.processing': 'Placement des sources · {current}/{total} · {track}', 'spatial.done': 'Parcours spatial 3D appliqué à {count} piste(s). Le mix démarre pour écouter le résultat au casque.', 'spatial.failed': 'La transformation 8D a échoué. Réessayez.', 'language.trigger': 'FR', 'language.triggerTitle': 'Changer la langue',     'settings.triggerTitle': 'Paramètres', 'settings.heading': 'Paramètres', 'settings.description': 'Réglez le moteur de séparation et la gestion du stockage local.', 'settings.versionDetails': 'AudioSplit Studio · v{version} · Voir les nouveautés', 'settings.modelsTitle': 'Modèles', 'settings.modelsDescription': 'Consultez les modèles présents sur cet ordinateur et téléchargez ceux que vous souhaitez utiliser.', 'settings.modelsInstalledHeading': 'Déjà téléchargés', 'settings.modelsAvailableHeading': 'À télécharger',

    'engine.settingsTitle': 'Moteur de séparation', 'engine.catalogLoading': 'Chargement des moteurs…', 'engine.catalogUnavailable': 'Moteurs indisponibles', 'engine.settingsDescription': 'Choisissez le moteur et le périphérique des prochaines séparations.', 'engine.settingsLabel': 'Modèle', 'engine.deviceLabel': 'Périphérique de calcul', 'engine.deviceAuto': 'Automatique · GPU NVIDIA si disponible', 'engine.deviceCuda': 'GPU NVIDIA', 'engine.deviceCpu': 'CPU', 'engine.deviceLastUsedNone': 'Aucune séparation effectuée dans cette session.', 'engine.deviceLastUsed': 'Dernier périphérique utilisé : {device}', 'engine.downloadNote': 'Seuls les modèles téléchargés sont disponibles pour les prochaines séparations.', 'engine.noDownloadedModels': 'Téléchargez un modèle pour pouvoir le sélectionner.', 'engine.downloadedBadge': 'Téléchargé', 'engine.downloadButton': 'Télécharger', 'engine.deleteButton': 'Supprimer', 'engine.deletePending': 'Suppression…', 'engine.deleteConfirmTitle': 'Supprimer le modèle téléchargé', 'engine.deleteConfirmDescription': 'Supprimer les fichiers du modèle {model} de cet ordinateur ? Cette action est irréversible.', 'engine.deleteComplete': 'Modèle supprimé : {model}.', 'engine.deleteError': 'Le modèle n’a pas pu être supprimé. Réessayez.', 'engine.estimatedSize': 'Environ {size} Go', 'engine.downloadPending': 'Préparation du téléchargement…', 'engine.downloadProgress': 'Téléchargement · {progress} %', 'engine.downloadError': 'Le téléchargement a échoué. Vérifiez la connexion puis réessayez.', 'engine.islandDownload': 'Téléchargement de {model} · {progress} %', 'engine.islandDownloadComplete': 'Téléchargement terminé : {model}.', 'engine.islandDownloadError': 'Échec du téléchargement : {model}.', 'engine.noModelsInstalled': 'Aucun modèle téléchargé pour le moment.', 'engine.allModelsInstalled': 'Tous les modèles sont téléchargés.',

    'language.eyebrow': 'LANGUE', 'language.heading': 'Choisir la langue', 'language.description': 'Choisissez la langue de l’interface.', 'language.french': 'Français', 'language.english': 'English', 'close': 'Fermer',

        'releaseDetails.eyebrow': "AUDIO SPLIT STUDIO · V{version}",
    'releaseDetails.title': "Version finalisée {version}",
    'releaseDetails.description': "Toutes les nouveautés, améliorations et corrections de la version {version}.",
    'releaseDetails.status': "VERSION FINALE",
    'releaseDetails.heroTitle': "Un studio plus fiable, de la séparation au rendu",
    'releaseDetails.heroText': "La version {version} consolide les projets locaux, les traitements audio et les parcours de séparation avec une interface plus lisible.",
    'releaseDetails.statFeatures': "nouveautés",
    'releaseDetails.statPatches': "améliorations et correctifs",
    'releaseDetails.statLanguages': "langues",
    'releaseDetails.featuresHeading': "Les nouveautés",
    'releaseDetails.featuresIntro': "Les fonctions marquantes de cette version, des pistes séparées aux projets locaux.",
    'releaseDetails.smoothingHeading': "Lissage des pistes · 17 améliorations",
    'releaseDetails.smoothingIntro': "Chaque commit correspond à une étape distincte : traitement, réglages, lecture, sauvegarde et finition.",
    'releaseDetails.fixesHeading': "Corrections et compatibilité",
    'releaseDetails.fixes1': "Sept correctifs complètent la version : trajectoire 8D, gestion mémoire GPU et compatibilité des projets existants.",
    'releaseDetails.featureTitle1': "Séparation en six pistes",
    'releaseDetails.featureTitle2': "Projets multipistes",
    'releaseDetails.featureTitle3': "Trajectoire 8D réglable",
    'releaseDetails.featureTitle4': "Choix CPU ou GPU",
    'releaseDetails.featureTitle5': "Retouche IA sûre",
    'releaseDetails.featureTitle6': "Lissage audio réversible",
    'releaseDetails.featureTitle7': "Projets locaux et archives",
    'releaseDetails.featureTitle8': "Raccourcis clavier",
    'releaseDetails.features1': "HTDemucs 6s sépare voix, batterie, basse, guitare, piano et autres instruments. Guitare et piano restent expérimentaux et peuvent contenir des fuites.",
    'releaseDetails.features2': "Les six pistes gardent chacune leur volume, panoramique, effets, courbes et transformations. Les réglages sont conservés dans le projet et son archive.",
    'releaseDetails.features3': "Déformez le trajet entre deux positions sans ajouter de point. Le schéma, la préécoute et le rendu utilisent la même courbe, sauvegardée avec le projet.",
    'releaseDetails.features4': "Choisissez le CPU, un GPU NVIDIA compatible ou le mode automatique. Si la mémoire GPU manque, AudioSplit réessaie avec des segments plus petits et indique les options de reprise.",
    'releaseDetails.features5': "La retouche IA conserve la structure du projet, y compris les six pistes. Les fichiers d’origine et les projets locaux restent préservés.",
    'releaseDetails.features6': "Adoucissez les écarts de niveau en lecture et à l’export stéréo. Réglez intensité, clarté et transitoires ; le traitement peut être modifié ou retiré et reste sauvegardé.",
    'releaseDetails.features7': "Enregistrez et retrouvez vos projets dans la bibliothèque locale, avec sauvegarde automatique et récupération après redémarrage. Importez ou exportez un projet complet sous forme d’archive.",
    'releaseDetails.features8': "Contrôlez la lecture, déplacez la tête de lecture, zoomez, annulez ou rétablissez vos modifications et découpez une piste avec des raccourcis personnalisables.",
    'releaseDetails.smoothPatch1': "Ajoute un compresseur doux, dédié au lissage et séparé du compresseur créatif.",
    'releaseDetails.smoothPatch2': "Définit les valeurs par défaut et borne correctement l’intensité du lissage.",
    'releaseDetails.smoothPatch3': "Insère le lissage dans la chaîne de lecture et d’export de chaque piste.",
    'releaseDetails.smoothPatch4': "Rend les réglages d’intensité, de clarté et d’attaques interactifs.",
    'releaseDetails.smoothPatch5': "Harmonise le style des réglages et rend leur état actif visible.",
    'releaseDetails.smoothPatch6': "Ajoute au modal les commandes pour appliquer ou retirer le lissage.",
    'releaseDetails.smoothPatch7': "Relie l’activation au mix en lecture et marque le projet comme modifié.",
    'releaseDetails.smoothPatch8': "Inclut les préférences de lissage dans les données de sauvegarde du projet.",
    'releaseDetails.smoothPatch9': "Valide les réglages de lissage reçus par le serveur.",
    'releaseDetails.smoothPatch10': "Enregistre et renvoie les réglages de lissage dans le manifeste du projet.",
    'releaseDetails.smoothPatch11': "Rétablit les réglages de lissage à l’ouverture du projet et après annulation.",
    'releaseDetails.smoothPatch12': "Actualise le modal selon les réglages du projet à chaque ouverture.",
    'releaseDetails.smoothPatch13': "Ajoute une option légère de brillance pour préserver la clarté.",
    'releaseDetails.smoothPatch14': "Ajoute les textes et états du lissage en français et en anglais.",
    'releaseDetails.smoothPatch15': "Actualise les messages du modal lorsque la langue change.",
    'releaseDetails.smoothPatch16': "Documente le lissage dans les nouveautés v1.8 et ajoute ses liens de commits.",
    'releaseDetails.smoothPatch17': "Finalise les liens du modal et renouvelle les versions de cache des fichiers concernés.",
    'releaseDetails.gpuFix': "Le mode automatique détecte CUDA avec PyTorch et indique le périphérique réellement utilisé ; le CPU et le GPU NVIDIA sont aussi sélectionnables.",
    'releaseDetails.pathFix': "La trajectoire 8D reste visible pendant son réglage ; le segment entre deux positions se déforme sans déplacer ni ajouter de point.",
    'releaseDetails.gpuCleanup': "Après un échec GPU, les sorties partielles sont nettoyées afin d’éviter leur réutilisation.",
    'releaseDetails.cpuFallback': "Quand CUDA manque de mémoire, les choix de reprise sur CPU sont expliqués.",
    'releaseDetails.legacyProjects': "Les anciens projets Demucs continuent de s’ouvrir après l’évolution du registre de modèles.",
    'releaseDetails.sixStemProjects': "Les manifestes, stems et réglages guitare/piano sont conservés dans les projets six pistes.",
    'releaseDetails.sixStemRefinement': "La retouche IA remplace les stems sans convertir un projet six pistes en quatre pistes.",
    'releaseDetails.gpuCommit': "Commit ef81d60 · GitHub",
    'releaseDetails.pathCommit': "Commit 006cbb6 · GitHub",
    'releaseDetails.gpuCleanupCommit': "Commit 4c094a7 · GitHub",
    'releaseDetails.cpuFallbackCommit': "Commit 2c4a840 · GitHub",
    'releaseDetails.legacyProjectsCommit': "Commit 45bead4 · GitHub",
    'releaseDetails.sixStemProjectsCommit': "Commit f940462 · GitHub",
    'releaseDetails.sixStemRefinementCommit': "Commit ee79b39 · GitHub",

    'library.recovered': '{count} projet(s) en cours de sauvegarde ont été récupérés après le redémarrage.', 'library.cleaned': '{count} sauvegarde(s) incomplète(s) ont été écartées ; les projets enregistrés restent intacts.',

    'fx.eyebrow': 'EFFETS', 'fx.close': 'Fermer les effets', 'fx.title': 'Fx · {track}', 'fx.description': 'Glissez une carte sur la courbe de cette piste pour ajouter l’effet.', 'fx.drag': 'Glisser-déposer', 'fx.dragHint': 'Glissez cette carte sur la courbe de sa piste.', 'fx.alreadyApplied': 'Déjà mis', 'fx.done': 'Fermer', 'fx.eq.title': 'Égaliseur 3 bandes', 'fx.eq.description': 'Ajustez rapidement la couleur de la piste.', 'fx.low': 'Graves', 'fx.mid': 'Médiums', 'fx.high': 'Aigus',

    'fx.filters.title': 'Filtres', 'fx.filters.description': 'Retirez les graves ou les aigus rapidement.', 'fx.highPass': 'Passe-haut', 'fx.lowPass': 'Passe-bas', 'fx.compressor.title': 'Compresseur', 'fx.compressor.description': 'Stabilise les écarts de niveau.', 'fx.compression': 'Compression',

    'fx.reverb.title': 'Reverb', 'fx.reverb.description': 'Ajoute de l’espace à la voix.', 'fx.delay.title': 'Delay', 'fx.delay.description': 'Ajoute un écho rythmique à la voix.', 'fx.mix': 'Mix', 'fx.width.title': 'Stéréo width', 'fx.width.description': '100 garde la largeur originale.', 'fx.width': 'Largeur',

    'fx.bassBoost.title': 'Boost basse', 'fx.bassBoost.description': 'Renforce les graves de la piste Basse avec un filtre linéaire, sans saturation.', 'fx.bassBoost.amount': 'Amplification',

    'fx.duck.title': 'Ducking voix', 'fx.duck.description': 'Baisse cette piste lorsque la voix chante.', 'fx.duck': 'Ducking', 'fx.bass.label': 'EFFET BASSE', 'fx.bass.title': 'Saturation basse', 'fx.bass.description': 'Ajoute du grain aux graves sans monter le volume.',

    'fx.empty.title': 'Aucun effet sur cette piste', 'fx.empty.description': 'La saturation basse est disponible uniquement sur {track} pour cette séparation.',

    'fx.availableHere': 'Disponible sur cette piste', 'fx.availableOnly': 'Disponible uniquement sur : {tracks}', 'fx.availableOn': 'Disponible sur : {tracks}', 'fx.availableAll': 'Toutes les pistes', 'fx.amount': 'Intensité',

    'fx.chorus.title': 'Chorus', 'fx.chorus.description': 'Épaissit le son avec un léger doublage modulé.', 'fx.flanger.title': 'Flanger', 'fx.flanger.description': 'Ajoute un balayage métallique avec un court délai en retour.', 'fx.phaser.title': 'Phaser', 'fx.phaser.description': 'Crée un mouvement doux grâce à des filtres déphasés.', 'fx.tremolo.title': 'Trémolo', 'fx.tremolo.description': 'Fait varier le volume de façon rythmique.', 'fx.bitcrusher.title': 'Bitcrusher', 'fx.bitcrusher.description': 'Réduit la résolution pour une texture numérique lo-fi.', 'fx.gate.title': 'Noise gate', 'fx.gate.description': 'Réduit le souffle et les sons faibles entre les frappes.', 'fx.deEsser.title': 'De-esser', 'fx.deEsser.description': 'Adoucit les sifflantes et les aigus trop agressifs de la voix.', 'fx.limiter.title': 'Limiteur', 'fx.limiter.description': 'Contrôle les crêtes rapides pour éviter les pics trop forts.', 'fx.exciter.title': 'Exciter', 'fx.exciter.description': 'Ajoute des harmoniques dans les aigus pour éclaircir la piste.',

    'stem.vocals': 'Voix', 'stem.vocalsDetail': 'Stem vocal extrait', 'stem.accompaniment': 'Accompagnement', 'stem.accompanimentDetail': 'Musique sans voix', 'stem.drums': 'Batterie & kicks', 'stem.drumsDetail': 'Batterie, percussions et kicks', 'stem.bass': 'Basse', 'stem.bassDetail': 'Bassline extraite', 'stem.guitar': 'Guitare', 'stem.guitarDetail': 'Partie de guitare estimée par HTDemucs 6 pistes', 'stem.piano': 'Piano', 'stem.pianoDetail': 'Partie de piano estimée par HTDemucs 6 pistes', 'stem.other': 'Instruments', 'stem.otherDetail': 'Autres instruments et nappes',

    'automation.pan': 'Pan {track}', 'automation.left': 'Gauche', 'automation.center': 'Centre', 'automation.right': 'Droite', 'automation.remove': 'Supprimer le point sélectionné', 'playhead.label': 'Position de lecture : {track}', 'control.pan': 'Panoramique : {track}', 'control.volume': 'Volume : {track}', 'control.volumeTitle': 'Volume', 'control.panTitle': 'Panoramique', 'control.mute': 'Couper {track}', 'control.unmute': 'Rétablir le son de {track}', 'control.solo': 'Solo {track}', 'control.unsolo': 'Retirer le solo de {track}', 'control.soloShort': 'Solo', 'control.reset': 'Réinitialiser les courbes de {track}', 'control.level': 'Niveau de sortie : {track}', 'control.levelShort': 'Niveau', 'fx.open': 'Ouvrir les effets de {track}',

    'status.rendering': 'Rendu stéréo en cours…', 'status.exported': 'Mixage WAV stéréo exporté.', 'status.exportedNormalized': 'Mixage WAV stéréo exporté avec réduction automatique des crêtes pour éviter l’écrêtage.', 'status.exportPeakWarning': 'La crête atteint {peak} dBFS, près du maximum numérique. La protection de l’export réduira le niveau si nécessaire.', 'status.exportCancelled': 'Export annulé.', 'status.exportMemoryLimit': 'Le rendu dépasserait la limite de mémoire prévue pour cet export. Réduisez la durée ou le nombre de pistes.', 'status.exportTooLarge': 'Le fichier WAV dépasserait la limite de taille prise en charge. Réduisez la durée du mix.', 'status.decodeMemoryLimit': 'Les pistes dépassent la limite de mémoire prévue pour le mixeur du navigateur.', 'status.exportError': 'L’export du mixage a échoué. Consultez les journaux techniques dans Paramètres.', 'status.separatingEngine': 'Séparation en cours · {engine}…', 'status.preparing': 'Préparation de la séparation…', 'status.queued': 'En attente du moteur audio…', 'status.loadingModel': 'Chargement du modèle de séparation…', 'status.downloadingModel': 'Téléchargement du modèle… {percent} % · première utilisation', 'status.finalizing': 'Séparation terminée, vérification des pistes…', 'status.progress': 'Séparation en cours… {percent} %', 'status.canceling': 'Annulation de la séparation…', 'status.cancelled': 'Séparation annulée.', 'status.cancelError': 'Impossible d’annuler la séparation. Elle est peut-être déjà terminée.', 'status.cached': 'Résultat chargé instantanément depuis le cache local.', 'status.finished': 'Séparation terminée. Glissez des points sur les courbes pour automatiser les réglages de chaque piste.',

    'status.uploading': 'Envoi du fichier audio…', 'status.uploadingProgress': 'Envoi du fichier audio… {percent} %', 'status.uploadReceived': 'Fichier envoyé · préparation de la séparation…', 'status.cacheCleared': 'Le cache AudioSplit a été vidé. {count} élément{plural} supprimé{plural}.', 'status.trackMissing': 'La piste {track} est introuvable.', 'status.playbackChange': 'Impossible de modifier la lecture. Réessayez.', 'status.playbackStart': 'La lecture n’a pas pu démarrer. Vérifiez que le navigateur autorise l’audio.', 'status.cacheError': 'Impossible de vider le cache.', 'status.separationError': 'La séparation a échoué. Vérifiez le fichier et réessayez.', 'status.actionError': 'Une opération a échoué. Réessayez.',

  },

  en: {
    'shortcuts.volumeSettings': 'Shortcut volume levels',
    'shortcuts.cutVolumeTarget': 'R target level · 0–100%',
    'shortcuts.restoreVolumeTarget': 'V target level · 100–200%',
    'status.finishedOnDevice': 'Separation complete · device used: {device}.', 'status.cachedOnDevice': 'Loaded from cache · original computation used: {device}.',
    'status.cacheWaiting': 'A track is finishing its load… retrying.',
    'releaseDetails.gpuFix': 'Choose CPU or an NVIDIA GPU. Automatic mode checks CUDA through PyTorch and reports the device actually used.', 'releaseDetails.gpuCommit': 'Commit ef81d60 · GitHub', 'releaseDetails.pathFix': 'The 8D path stays visible while you reshape it; a dashed line marks its rear section.', 'releaseDetails.pathCommit': 'Commit 006cbb6 · GitHub',
    'errors.memory': 'The browser ran out of memory. Close other tabs or use a shorter track.',
    'errors.file': 'This audio file cannot be read. Check its format and try again.',
    'errors.network': 'The connection to the local server was interrupted. Make sure AudioSplit Studio is running, then try again.',
    'errors.cancelled': 'Operation cancelled.', 'errors.reference': 'Ref. {id}',
    'diagnostics.title': 'Technical logs', 'diagnostics.description': 'Review recent studio errors and download a copy to share.',
    'diagnostics.redact': 'Hide personal file paths', 'diagnostics.loading': 'Loading the log…', 'diagnostics.empty': 'No errors recorded.',
    'diagnostics.error': 'The technical log could not be read.', 'diagnostics.refresh': 'Refresh', 'diagnostics.download': 'Download log',
    'diagnostics.restart': 'Logs are unavailable on this server. Restart AudioSplit Studio, then refresh the page.',
    'spatial.serverOutdated': 'The AudioSplit server is too old for these 8D settings. Restart the server and try saving again.',
    'refine.open': 'AI refinement', 'refine.title': 'Refine stems with AI', 'refine.description': 'A second separation with HTDemucs FT aims to reduce bleed between stems and separation artifacts.',
    'refine.quality': 'Refinement quality', 'refine.qualityRecommended': 'Recommended · adapted to the device', 'refine.qualityMaximum': 'Maximum · slower, especially on CPU', 'refine.qualityHint': 'More inference shifts may improve separation at the cost of longer processing. Compare the result before applying it.',
    'refine.idle': 'Processing runs on this computer and may take several minutes.', 'refine.track': 'Stem to compare', 'refine.compare': 'Compare versions', 'refine.original': 'Before', 'refine.refined': 'After',
    'refine.queued': 'Refinement queued…',
    'refine.serverOutdated': 'AudioSplit is still running an older server version. Restart it, then try refinement again.',
    'refine.openTask': 'Open refinement', 'refine.taskReady': 'AI refinement ready to compare', 'refine.restartRequired': 'AI refinement · server restart needed', 'refine.cancelError': 'Could not cancel refinement',
    'refine.discard': 'Discard result', 'refine.originalMixHint': 'Reopen the original mix to apply this result.',
    'refine.comparisonHint': 'Listen at the original tempo with the mix effects bypassed.', 'refine.copyHint': 'The refined stems can be saved as a new version in Projects.', 'refine.play': 'Play refinement', 'refine.pause': 'Pause refinement', 'refine.seek': 'Playback position',
    'smooth.open': 'Smooth tracks', 'smooth.title': 'Smooth tracks', 'smooth.eyebrow': 'LEVEL & CLARITY', 'smooth.description': 'Level all tracks more consistently while preserving their impact and clarity.', 'smooth.scopeHeading': 'Processing scope', 'smooth.scopeLabel': 'Scope', 'smooth.scopeAll': 'All tracks', 'smooth.scopeAutomatic': 'All tracks', 'smooth.previewTitle': 'More consistent levels', 'smooth.previewDescription': 'Reduces volume differences without flattening transients.', 'smooth.previewTag': 'PROCESSING', 'smooth.before': 'Before', 'smooth.after': 'After', 'smooth.settingsHeading': 'Settings', 'smooth.intensity': 'Smoothing amount', 'smooth.intensityHint': 'A moderate setting keeps the sound natural.', 'smooth.intensityValue': 'Amount', 'smooth.keepClarity': 'Preserve clarity', 'smooth.keepTransients': 'Preserve transients', 'smooth.previewOnly': 'Processing is reversible. Click to smooth all tracks.', 'smooth.active': 'Smoothing is active on every track · real-time and reversible.', 'smooth.apply': 'Smooth all tracks', 'smooth.remove': 'Remove smoothing',
    'refine.run': 'Run refinement', 'refine.cancel': 'Cancel refinement', 'refine.preparing': 'Preparing AI refinement…', 'refine.modelLoading': 'AI refinement · loading the model…', 'refine.downloading': 'AI refinement · downloading the model · {percent}%', 'refine.running': 'AI refinement · {percent}%',
    'refine.cancelling': 'Cancelling refinement…', 'refine.cancelled': 'Refinement cancelled.', 'refine.ready': 'Refinement ready. Compare the stems before applying.', 'refine.applying': 'Loading the refined stems into the mix…',
    'refine.applied': 'Refined stems loaded into the mix.', 'refine.error': 'Refinement failed. Try again.', 'refine.audioError': 'This stem could not be played.', 'refine.sourceChanged': 'The mix changed. Reopen refinement from the current mix.', 'refine.savePending': 'Wait for the project settings to finish saving before applying refinement.',
    'spatial.viewControls': 'Scene orientation', 'spatial.perspective': 'Perspective', 'spatial.topView': 'Top view', 'spatial.cameraHint': 'Background: rotate the view · drag a segment to reshape its curve.', 'spatial.pointHint': 'Move positions or drag a segment to bend the path.', 'spatial.editCurve': 'Edit the curve between two positions',
    'spatial.frontLeft': 'Front left', 'spatial.frontRight': 'Front right', 'spatial.backLeft': 'Back left', 'spatial.backRight': 'Back right',
    'spatial.motion': 'Motion and depth', 'spatial.stereoFocus': 'Left/right contrast', 'spatial.transition': 'Movement between points', 'spatial.gain': '8D gain',
    'spatial.reset': 'Reset 8D', 'spatial.resetDone': '8D disabled on all tracks.', 'spatial.empty': 'Add a position to create an 8D path.',
    'curveReset.title': 'Reset curves', 'curveReset.description': 'Choose which curves on the {track} track to restore to their defaults.', 'curveReset.scope': 'Track curves',
    'curveReset.single': 'One curve', 'curveReset.all': 'All curves', 'curveReset.choose': 'Curve to reset', 'curveReset.confirm': 'Reset',
    'curveReset.allDone': 'All curves on this track were reset.', 'curveReset.singleDone': '“{parameter}” curve reset.',
    'spatial.punchy': 'Very strong', 'spatial.smooth': 'Gradual', 'spatial.sharp': 'Fast crossing',
    'spatial.distance': 'Distance', 'spatial.near': 'Near', 'spatial.far': 'Far', 'spatial.preview': 'Preview', 'spatial.compare': 'Without 8D', 'spatial.speed': 'Path speed', 'spatial.slow': 'Slow', 'spatial.fast': 'Fast', 'spatial.intensity': '8D intensity', 'spatial.soft': 'Soft', 'spatial.strong': 'Strong', 'spatial.stopPreview': 'Stop preview', 'spatial.previewFailed': 'Could not start preview.',

    'app.tagline': 'Separate. Mix. Export.', 'app.local': '● Local processing', 'nav.home': 'Home', 'nav.studio': 'Studio', 'footer.telegram': 'Join us on Telegram', 'footer.telegramAria': 'Open AudioSplit Studio Telegram in a new tab', 'footer.discord': 'Join us on Discord', 'footer.discordAria': 'Open the AudioSplit Studio Discord server in a new tab', 'projects.eyebrow': 'WORKSPACE',

    'automation.eyebrow': 'AUTOMATION', 'automation.title': 'Automation', 'automation.description': 'Adjust volume or effects over the track directly on the curve.', 'automation.hint': 'Click to add a point · Drag a point to move it', 'automation.curveLabel': 'Automation curve: click to add a point and drag it to move it.', 'automation.lane': 'What do you want to adjust?', 'automation.position': 'Point position', 'automation.playhead': 'Playhead', 'automation.add': 'Add point here', 'automation.noPoints': 'No points yet. Click the curve to add one.', 'automation.removePoint': 'Remove this point', 'automation.open': 'Open {track} curve', 'automation.button': 'Curve', 'automation.effectAction': 'ACTION', 'automation.effectRemoveTitle': 'Remove this effect?', 'automation.effectRemoveConfirm': '“{effect}” and its automation will be removed from the {track} track.', 'automation.effectRemove': 'Remove effect', 'automation.effectRemoveHint': 'The effect and its automation points will be removed from this track.', 'automation.effectRemoved': 'Effect removed from track.', 'timeline.zoomHint': 'Hold Ctrl and scroll to zoom only this track.', 'timeline.zoomControls': 'Track timeline zoom', 'timeline.zoomIn': 'Zoom in', 'timeline.zoomOut': 'Zoom out',

    'automation.param.pan': 'Pan', 'automation.param.volume': 'Volume', 'automation.param.saturation': 'Bass saturation', 'automation.param.bassBoost': 'Bass boost', 'automation.param.compressor': 'Compressor', 'automation.param.eqLow': 'Equalizer · low', 'automation.param.eqMid': 'Equalizer · mid', 'automation.param.eqHigh': 'Equalizer · high', 'automation.param.reverb': 'Reverb', 'automation.param.delay': 'Delay', 'automation.param.highPass': 'High-pass filter', 'automation.param.lowPass': 'Low-pass filter', 'automation.param.width': 'Stereo width', 'automation.param.ducking': 'Vocal ducking', 'automation.param.chorus': 'Chorus', 'automation.param.flanger': 'Flanger', 'automation.param.phaser': 'Phaser', 'automation.param.tremolo': 'Tremolo', 'automation.param.bitcrusher': 'Bitcrusher', 'automation.param.gate': 'Noise gate', 'automation.param.deEsser': 'De-esser', 'automation.param.limiter': 'Limiter', 'automation.param.exciter': 'Exciter',

    'panCurves.eyebrow': 'AUTOMATION', 'panCurves.title': 'Curve presets', 'panCurves.description': 'Curve for {parameter}: drag a preset onto this track.', 'panCurves.open': 'Open curve presets', 'panCurves.openFor': 'Open curve presets for {parameter}', 'panCurves.button': 'Curves', 'panCurves.drag': 'Drag', 'panCurves.dragHint': 'Drop onto the desired curve on any track', 'panCurves.dragOrClick': 'Drag and drop or click to apply', 'panCurves.applied': 'Curve applied to {parameter}.', 'panCurves.leftRight': 'Rising progression', 'panCurves.leftRightHint': 'Moves smoothly from the minimum to the maximum.', 'panCurves.rightLeft': 'Falling progression', 'panCurves.rightLeftHint': 'Moves smoothly from the maximum to the minimum.', 'panCurves.centerLeft': 'Rise and return', 'panCurves.centerLeftHint': 'Rises to the maximum, then returns.', 'panCurves.centerRight': 'Fall and return', 'panCurves.centerRightHint': 'Falls to the minimum, then returns.', 'panCurves.pingPong': 'Slow oscillation', 'panCurves.pingPongHint': 'Slowly oscillates between both extremes.', 'panCurves.fastPingPong': 'Fast oscillation', 'panCurves.fastPingPongHint': 'Quickly oscillates between both extremes.', 'panCurves.sweep2s': 'Left ↔ right · 2 s', 'panCurves.sweep2sHint': 'Moves left to right in 2 s, then back in 2 s for the full track.',

    'key.eyebrow': 'KEY', 'key.title': 'Choose target key', 'key.description': 'Transposition preserves major or minor mode and affects only the selected instrument track.', 'key.source': 'Original key', 'key.sourceMissing': 'Analyze the track or select its original key before transposing it.', 'key.noInstrumentTracks': 'There are no instrument tracks to transpose in this project.', 'key.modeMismatch': 'Transposition preserves the major or minor mode. Choose a key with the same mode.', 'transform.open': 'Tempo and key', 'transform.eyebrow': 'MIX SETTINGS', 'transform.tempoSection': 'Tempo', 'transform.tempoHint': 'Adjust the speed of every track.', 'transform.keySection': 'Key', 'transform.keyHint': 'Choose the track and target key.', 'transform.chooseKey': 'Choose key',

    'interaction.cancel': 'Cancel', 'interaction.confirm': 'Confirm', 'interaction.close': 'Close', 'interaction.newName': 'New name', 'interaction.folderExact': 'Exact folder name', 'interaction.projectExact': 'Exact project name', 'interaction.exactHint': 'The name must match exactly to continue.', 'interaction.renameTitle': 'Rename', 'interaction.renameDescription': 'Enter the new name.', 'interaction.rename': 'Rename', 'interaction.save': 'Save', 'interaction.replaceTitle': 'Replace the current mix?', 'interaction.replaceMessage': 'The current separation has not been saved as a project. It will be replaced along with its mix settings.', 'interaction.exportWarningTitle': 'High export level', 'interaction.exportAnyway': 'Export anyway', 'interaction.cacheDescription': 'Review the items that will be deleted before clearing the cache.',

    'transform.title': 'Tempo and key', 'transform.original': 'Original', 'transform.result': 'After changes', 'transform.semitonesValue': '{value} semitones', 'transform.qualityWarning': 'This large tempo or pitch change may reduce audio quality. Preview the result before applying it.', 'transform.description': 'Tempo affects every track; key changes affect only the selected track.', 'transform.sourceBpm': 'Original tempo (BPM)', 'transform.targetBpm': 'Target tempo (BPM)', 'transform.pitch': 'Pitch shift (semitones)', 'transform.noPitchTracks': 'No instrument track available', 'transform.preview': 'Preview', 'transform.reanalyze': 'Re-analyze', 'transform.reanalyzeUnavailable': 'The original audio file is not available.', 'transform.reanalyzed': 'Analysis refreshed', 'transform.apply': 'Apply to mix', 'transform.reset': 'Reset', 'transform.hint': 'Original stems stay untouched. Applied settings are saved with the project.', 'transform.ready': 'Ready', 'transform.rendering': 'Rendering tracks…', 'transform.decoding': 'Loading tracks into the mixer…', 'transform.previewReady': 'Preview ready · apply to keep', 'transform.applied': 'Settings applied', 'transform.pending': 'Preview needs updating', 'transform.error': 'Could not transform audio', 'transform.noSource': 'Original stems are no longer available. Reopen the project or separate the track again.', 'transform.memoryLimit': 'This render exceeds the mixer memory limit. Shorten the track.', 'transform.sourceBpmMissing': 'Enter the original tempo to change BPM.', 'transform.tempoRangeError': 'Target tempo must stay between 50% and 200% of the original tempo.', 'transform.pitchRangeError': 'Pitch shift must stay between −12 and +12 semitones.',

    'analysis.title': 'Music analysis', 'analysis.description': 'Local analysis of the first 90 seconds; review the estimates after separation.', 'analysis.reviewTitle': 'Detected information', 'analysis.reviewDescription': 'Review or edit the tempo and key before continuing.', 'analysis.accept': 'Accept and open Studio', 'analysis.acceptNote': 'Accepted values will be used as the project tempo and key reference.', 'analysis.waiting': 'Waiting for analysis', 'analysis.decoding': 'Decoding audio…', 'analysis.calculating': 'Calculating estimates…', 'analysis.complete': 'Analysis complete', 'analysis.lowConfidence': 'Low confidence', 'analysis.error': 'Analysis unavailable', 'analysis.duration': 'Duration', 'analysis.channels': 'Channels', 'analysis.channelsShort': 'channels', 'analysis.mono': 'Mono', 'analysis.sampleRate': 'Sample rate', 'analysis.bitDepth': 'Bit depth', 'analysis.peak': 'Peak', 'analysis.rms': 'RMS level', 'analysis.meter': 'Likely meter', 'analysis.bpm': 'Tempo (BPM)', 'analysis.key': 'Key', 'analysis.major': 'major', 'analysis.minor': 'minor', 'analysis.unknown': 'Undetermined', 'analysis.notAvailable': 'Unavailable', 'analysis.estimated': 'Estimated', 'analysis.corrected': 'Manually corrected', 'analysis.confidenceHigh': 'high confidence', 'analysis.confidenceMedium': 'medium confidence', 'analysis.confidenceLow': 'low confidence', 'analysis.note': 'Levels are calculated from this excerpt. Correcting values does not yet change playback speed or pitch.',

    'hero.eyebrow': 'STEM STUDIO', 'hero.title': 'Give your music<br>more space.', 'hero.description': 'Extract vocals, adjust every track, and create your own stereo version.',

    'import.title': 'Import your track', 'import.formats': 'MP3, WAV, FLAC, M4A or OGG', 'split.type': 'Separation type', 'split.simple': 'Vocals + accompaniment', 'split.detailed': 'Detailed: vocals, drums, bass, instruments', 'split.sixStems': 'Six stems: vocals, drums, bass, guitar, piano, other instruments (experimental)', 'split.sixStemsNote': 'Experimental separation: guitar and piano may contain bleed from other instruments. Compare the result with Detailed mode before choosing it.',

    'file.choose': 'Choose a file', 'file.separate': 'Separate vocals and accompaniment', 'file.cancel': 'Cancel separation',

    'cache.clear': 'Clear AudioSplit cache', 'cache.title': 'Delete only the temporary cache. Saved projects in Projects are kept.', 'cache.confirm': 'Clear the AudioSplit cache?\n\nThis will remove from this PC:\n• previously generated stems (vocals, accompaniment, drums, bass, instruments);\n• temporary copies of imported tracks.\n\nYour original audio files and saved projects in Projects will not be deleted.',

    'mixer.eyebrow': 'MIXING', 'mixer.title': 'Your tracks', 'mixer.toolsGroup': 'Mix tools', 'mixer.playbackGroup': 'Playback controls', 'play.title': 'Play mix', 'pause.title': 'Pause playback', 'resume.title': 'Resume playback', 'stop.title': 'Stop', 'history.undo': 'Undo last change · Ctrl+Z', 'history.redo': 'Redo last change · Ctrl+Y', 'history.undoFailed': 'Could not undo this change.', 'history.redoFailed': 'Could not redo this change.', 'export': 'Export stereo WAV mix',

    'spatial.action': 'Transform to 8D', 'spatial.description': 'Choose one track or all tracks for 8D spatialization.', 'spatial.modalEyebrow': 'BINAURAL SCENE', 'spatial.modalTitle': 'Your 8D space', 'spatial.modalDescription': 'Place up to five positions and choose which tracks to affect.', 'spatial.targetLabel': 'APPLY TO', 'spatial.allTracks': 'All tracks', 'spatial.sceneTitle': '3D audio scene', 'spatial.sceneDescription': 'Move the positions or drag a segment to bend the path without adding a point.', 'spatial.front': 'Front', 'spatial.back': 'Back', 'spatial.listenerLegend': 'You', 'spatial.sourcePositions': 'SOUND POSITIONS', 'spatial.addPoint': 'Add a position', 'spatial.sourcePosition': 'Audio position {number}', 'spatial.left': 'Left', 'spatial.right': 'Right', 'spatial.center': 'Center', 'spatial.removePosition': 'Remove position {number}', 'spatial.height': 'Height', 'spatial.below': 'Below you', 'spatial.above': 'Above you', 'spatial.headphones': 'For the clearest spatial effect, listen with headphones in stereo.', 'spatial.apply': 'Apply and listen', 'spatial.noTracks': 'Import a track or open a project before applying the 8D effect.', 'spatial.waitForTransform': 'Wait for the tempo and key render to finish before starting the 8D mix.', 'spatial.analyzing': 'Preparing the 3D scene… {count} track(s)', 'spatial.processing': 'Placing sources · {current}/{total} · {track}', 'spatial.done': '3D spatial path applied to {count} track(s). Playback starts so you can hear it on headphones.', 'spatial.failed': 'The 8D transformation failed. Try again.', 'language.trigger': 'EN', 'language.triggerTitle': 'Change the language',     'settings.triggerTitle': 'Settings', 'settings.heading': 'Settings', 'settings.description': 'Configure the separation engine and local storage.', 'settings.versionDetails': 'AudioSplit Studio · v{version} · What’s new', 'settings.modelsTitle': 'Models', 'settings.modelsDescription': 'See which models are on this computer and download the ones you want to use.', 'settings.modelsInstalledHeading': 'Downloaded', 'settings.modelsAvailableHeading': 'Available to download',

    'engine.settingsTitle': 'Separation engine', 'engine.catalogLoading': 'Loading engines…', 'engine.catalogUnavailable': 'Engines unavailable', 'engine.settingsDescription': 'Choose the engine and compute device for upcoming separations.', 'engine.settingsLabel': 'Model', 'engine.deviceLabel': 'Compute device', 'engine.deviceAuto': 'Automatic · NVIDIA GPU when available', 'engine.deviceCuda': 'NVIDIA GPU', 'engine.deviceCpu': 'CPU', 'engine.deviceLastUsedNone': 'No separation has run in this session.', 'engine.deviceLastUsed': 'Last device used: {device}', 'engine.downloadNote': 'Only downloaded models are available for upcoming separations.', 'engine.noDownloadedModels': 'Download a model to make it available here.', 'engine.downloadedBadge': 'Downloaded', 'engine.downloadButton': 'Download', 'engine.deleteButton': 'Delete', 'engine.deletePending': 'Deleting…', 'engine.deleteConfirmTitle': 'Delete downloaded model', 'engine.deleteConfirmDescription': 'Delete the files for {model} from this computer? This cannot be undone.', 'engine.deleteComplete': 'Model deleted: {model}.', 'engine.deleteError': 'The model could not be deleted. Try again.', 'engine.estimatedSize': 'About {size} GB', 'engine.downloadPending': 'Preparing download…', 'engine.downloadProgress': 'Downloading · {progress}%', 'engine.downloadError': 'The download failed. Check your connection and try again.', 'engine.islandDownload': 'Downloading {model} · {progress}%', 'engine.islandDownloadComplete': 'Download complete: {model}.', 'engine.islandDownloadError': 'Download failed: {model}.', 'engine.noModelsInstalled': 'No models have been downloaded yet.', 'engine.allModelsInstalled': 'All models are downloaded.',

    'language.eyebrow': 'LANGUAGE', 'language.heading': 'Choose language', 'language.description': 'Choose the interface language.', 'language.french': 'Français', 'language.english': 'English', 'close': 'Close',

    'shortcuts.eyebrow': 'AUDIO SPLIT STUDIO', 'shortcuts.title': 'Keyboard shortcuts', 'shortcuts.description': 'Select Change to assign keys. Your choices are saved on this computer.', 'shortcuts.triggerTitle': 'Show keyboard shortcuts', 'shortcuts.space': 'Space', 'shortcuts.play': 'Play / pause', 'shortcuts.seek': 'Seek backward / forward 10 s', 'shortcuts.seekBack': 'Seek back 10 s', 'shortcuts.seekForward': 'Seek forward 10 s', 'shortcuts.seekBackLarge': 'Seek back 30 s', 'shortcuts.seekForwardLarge': 'Seek forward 30 s', 'shortcuts.start': 'Go to the beginning', 'shortcuts.end': 'Go to the end', 'shortcuts.change': 'Change', 'shortcuts.listening': 'Press a key…', 'shortcuts.listeningHint': 'Press the key to assign. Esc cancels.', 'shortcuts.cancelled': 'Shortcut change canceled.', 'shortcuts.duplicate': 'This key combination is already assigned to another command.', 'shortcuts.invalidKey': 'Choose a key without Ctrl, Alt, or a system modifier.', 'shortcuts.saved': 'Shortcut saved on this computer.', 'shortcuts.reset': 'Reset shortcuts', 'shortcuts.resetDone': 'Default shortcuts restored.', 'shortcuts.keyboardHelp': 'Each key combination can only be assigned to one command.', 'shortcuts.undoKeys': 'Ctrl + Z', 'shortcuts.undo': 'Undo the last change', 'shortcuts.redoKeys': 'Ctrl + Y', 'shortcuts.redo': 'Redo the last change', 'shortcuts.ctrlWheel': 'Ctrl + scroll', 'shortcuts.zoom': 'Zoom the track under the pointer', 'shortcuts.doubleR': 'R · twice', 'shortcuts.cutTrack': 'Hover a track and press R twice to cut it', 'shortcuts.cutTarget': 'The track under the pointer is detected automatically. No track needs to be selected here.', 'shortcuts.cutNote': 'During playback, place the pointer over the target track and press R at the start, then again at the end. One sequence affects only one track.', 'shortcuts.cutHoverRequired': 'Hover a track and press R to mark the cut start.', 'shortcuts.cutFirstPress': 'Cut start marked on {track}. Keep the pointer on that track and press R again at the end.', 'shortcuts.cutTrackUnavailable': 'Track {track} is not loaded in this project.', 'shortcuts.cutTooShort': 'Press R again at least 0.06 seconds after the first press.', 'shortcuts.cutAppliedTrack': 'Cut created on {track}.', 'shortcuts.studioHint': 'Space: play/pause · ←/→: ±10 s',

        'releaseDetails.eyebrow': "AUDIO SPLIT STUDIO · V{version}",
    'releaseDetails.title': "Finalized version {version}",
    'releaseDetails.description': "All version {version} features, improvements, and fixes.",
    'releaseDetails.status': "FINAL RELEASE",
    'releaseDetails.heroTitle': "A more reliable studio, from stems to final render",
    'releaseDetails.heroText': "Version {version} strengthens local projects, audio processing, and separation workflows with a clearer interface.",
    'releaseDetails.statFeatures': "new features",
    'releaseDetails.statPatches': "improvements and fixes",
    'releaseDetails.statLanguages': "languages",
    'releaseDetails.featuresHeading': "What’s new",
    'releaseDetails.featuresIntro': "Highlights of this release, from separated stems to local projects.",
    'releaseDetails.smoothingHeading': "Track smoothing · 17 improvements",
    'releaseDetails.smoothingIntro': "Each commit is a separate step covering processing, controls, playback, saving, and final polish.",
    'releaseDetails.fixesHeading': "Fixes and compatibility",
    'releaseDetails.fixes1': "Seven fixes complete the release: 8D paths, GPU memory handling, and compatibility with existing projects.",
    'releaseDetails.featureTitle1': "Six-stem separation",
    'releaseDetails.featureTitle2': "Multitrack projects",
    'releaseDetails.featureTitle3': "Editable 8D path",
    'releaseDetails.featureTitle4': "CPU or GPU processing",
    'releaseDetails.featureTitle5': "Safe AI refinement",
    'releaseDetails.featureTitle6': "Reversible audio smoothing",
    'releaseDetails.featureTitle7': "Local projects and archives",
    'releaseDetails.featureTitle8': "Keyboard shortcuts",
    'releaseDetails.features1': "HTDemucs 6s separates vocals, drums, bass, guitar, piano, and other instruments. Guitar and piano are experimental stems and may contain bleed.",
    'releaseDetails.features2': "Each of the six tracks keeps its own volume, panning, effects, curves, and transformations. Settings are saved in the project and its archive.",
    'releaseDetails.features3': "Reshape the path between two positions without adding a point. The scene, preview, and render share the same curve, which is saved with the project.",
    'releaseDetails.features4': "Choose CPU, a compatible NVIDIA GPU, or automatic mode. If GPU memory runs short, AudioSplit retries with smaller segments and explains recovery options.",
    'releaseDetails.features5': "AI refinement preserves the project structure, including all six tracks. Original audio and local projects remain intact.",
    'releaseDetails.features6': "Smooth level changes during playback and stereo export. Adjust intensity, clarity, and transients; processing can be changed or removed and is saved with the project.",
    'releaseDetails.features7': "Save and find projects in the local library, with automatic saving and recovery after a restart. Import or export a complete project as an archive.",
    'releaseDetails.features8': "Control playback, seek, zoom, undo or redo edits, and cut a track with customizable keyboard shortcuts.",
    'releaseDetails.smoothPatch1': "Adds a gentle compressor dedicated to leveling, separate from the creative compressor.",
    'releaseDetails.smoothPatch2': "Defines safe defaults and keeps the smoothing intensity within range.",
    'releaseDetails.smoothPatch3': "Places smoothing in every track’s playback and export chain.",
    'releaseDetails.smoothPatch4': "Makes intensity, clarity, and transient controls interactive.",
    'releaseDetails.smoothPatch5': "Unifies the controls’ styling and makes their active state visible.",
    'releaseDetails.smoothPatch6': "Adds modal actions to apply or remove smoothing.",
    'releaseDetails.smoothPatch7': "Connects smoothing to live playback and marks the project as changed.",
    'releaseDetails.smoothPatch8': "Includes smoothing preferences in the project save payload.",
    'releaseDetails.smoothPatch9': "Validates smoothing settings received by the server.",
    'releaseDetails.smoothPatch10': "Stores and returns smoothing preferences in the project manifest.",
    'releaseDetails.smoothPatch11': "Restores smoothing preferences when opening a project or undoing a change.",
    'releaseDetails.smoothPatch12': "Refreshes the modal from project settings whenever it opens.",
    'releaseDetails.smoothPatch13': "Adds a subtle brightness option to help preserve clarity.",
    'releaseDetails.smoothPatch14': "Adds smoothing labels and statuses in French and English.",
    'releaseDetails.smoothPatch15': "Refreshes the modal’s smoothing messages when the language changes.",
    'releaseDetails.smoothPatch16': "Documents smoothing in the v1.8 notes and adds its commit links.",
    'releaseDetails.smoothPatch17': "Finishes the modal commit list and refreshes the cache versions for related files.",
    'releaseDetails.gpuFix': "Automatic mode checks CUDA through PyTorch and reports the device actually used; CPU and NVIDIA GPU can also be selected.",
    'releaseDetails.pathFix': "The 8D path stays visible while edited; reshaping a segment does not move or add points.",
    'releaseDetails.gpuCleanup': "After a GPU failure, partial outputs are cleaned up so they cannot be reused.",
    'releaseDetails.cpuFallback': "When CUDA runs out of memory, the CPU recovery options are explained.",
    'releaseDetails.legacyProjects': "Older Demucs projects still open after the model registry changes.",
    'releaseDetails.sixStemProjects': "Manifests, stems, and guitar/piano settings are preserved in six-stem projects.",
    'releaseDetails.sixStemRefinement': "AI refinement replaces the stems without converting a six-stem project to four tracks.",
    'releaseDetails.gpuCommit': "Commit ef81d60 · GitHub",
    'releaseDetails.pathCommit': "Commit 006cbb6 · GitHub",
    'releaseDetails.gpuCleanupCommit': "Commit 4c094a7 · GitHub",
    'releaseDetails.cpuFallbackCommit': "Commit 2c4a840 · GitHub",
    'releaseDetails.legacyProjectsCommit': "Commit 45bead4 · GitHub",
    'releaseDetails.sixStemProjectsCommit': "Commit f940462 · GitHub",
    'releaseDetails.sixStemRefinementCommit': "Commit ee79b39 · GitHub",

    'library.recovered': '{count} interrupted project save(s) were recovered after restart.', 'library.cleaned': '{count} incomplete temporary save(s) were removed; saved projects are unchanged.',

    'fx.eyebrow': 'EFFECTS', 'fx.close': 'Close effects', 'fx.title': 'Fx · {track}', 'fx.description': 'Drag a card onto this track’s curve to add the effect.', 'fx.drag': 'Drag and drop', 'fx.dragHint': 'Drag this card onto its track curve.', 'fx.alreadyApplied': 'Already added', 'fx.done': 'Close', 'fx.eq.title': '3-band EQ', 'fx.eq.description': 'Quickly adjust the track tone.', 'fx.low': 'Low', 'fx.mid': 'Mid', 'fx.high': 'High',

    'fx.filters.title': 'Filters', 'fx.filters.description': 'Quickly remove low or high frequencies.', 'fx.highPass': 'High-pass', 'fx.lowPass': 'Low-pass', 'fx.compressor.title': 'Compressor', 'fx.compressor.description': 'Smooths level differences.', 'fx.compression': 'Compression',

    'fx.reverb.title': 'Reverb', 'fx.reverb.description': 'Adds space to vocals.', 'fx.delay.title': 'Delay', 'fx.delay.description': 'Adds a rhythmic echo to vocals.', 'fx.mix': 'Mix', 'fx.width.title': 'Stereo width', 'fx.width.description': '100 keeps the original width.', 'fx.width': 'Width',

    'fx.bassBoost.title': 'Bass boost', 'fx.bassBoost.description': 'Boosts the Bass track lows with a linear filter, without saturation.', 'fx.bassBoost.amount': 'Boost amount',

    'fx.duck.title': 'Vocal ducking', 'fx.duck.description': 'Lowers this track while vocals are playing.', 'fx.duck': 'Ducking', 'fx.bass.label': 'BASS EFFECT', 'fx.bass.title': 'Bass saturation', 'fx.bass.description': 'Adds grit to low frequencies without raising the volume.',

    'fx.empty.title': 'No effect on this track', 'fx.empty.description': 'Bass saturation is only available on {track} in this separation.',

    'fx.availableHere': 'Available on this track', 'fx.availableOnly': 'Available only on: {tracks}', 'fx.availableOn': 'Available on: {tracks}', 'fx.availableAll': 'All tracks', 'fx.amount': 'Amount',

    'fx.chorus.title': 'Chorus', 'fx.chorus.description': 'Thickens the sound with a lightly modulated doubling.', 'fx.flanger.title': 'Flanger', 'fx.flanger.description': 'Adds a metallic sweep with a short feedback delay.', 'fx.phaser.title': 'Phaser', 'fx.phaser.description': 'Creates gentle movement with phase-shifted filters.', 'fx.tremolo.title': 'Tremolo', 'fx.tremolo.description': 'Moves the volume up and down rhythmically.', 'fx.bitcrusher.title': 'Bitcrusher', 'fx.bitcrusher.description': 'Reduces resolution for a digital lo-fi texture.', 'fx.gate.title': 'Noise gate', 'fx.gate.description': 'Reduces noise and quiet sounds between hits.', 'fx.deEsser.title': 'De-esser', 'fx.deEsser.description': 'Softens vocal sibilance and harsh high frequencies.', 'fx.limiter.title': 'Limiter', 'fx.limiter.description': 'Controls fast peaks to keep sudden levels in check.', 'fx.exciter.title': 'Exciter', 'fx.exciter.description': 'Adds high-frequency harmonics to brighten the track.',

    'stem.vocals': 'Vocals', 'stem.vocalsDetail': 'Extracted vocal stem', 'stem.accompaniment': 'Accompaniment', 'stem.accompanimentDetail': 'Music without vocals', 'stem.drums': 'Drums & kicks', 'stem.drumsDetail': 'Drums, percussion, and kicks', 'stem.bass': 'Bass', 'stem.bassDetail': 'Extracted bassline', 'stem.guitar': 'Guitar', 'stem.guitarDetail': 'Guitar part estimated by HTDemucs 6-stem', 'stem.piano': 'Piano', 'stem.pianoDetail': 'Piano part estimated by HTDemucs 6-stem', 'stem.other': 'Instruments', 'stem.otherDetail': 'Other instruments and pads',

    'automation.pan': 'Pan {track}', 'automation.left': 'Left', 'automation.center': 'Center', 'automation.right': 'Right', 'automation.remove': 'Remove selected point', 'playhead.label': 'Playback position: {track}', 'control.pan': 'Pan: {track}', 'control.volume': 'Volume: {track}', 'control.volumeTitle': 'Volume', 'control.panTitle': 'Pan', 'control.mute': 'Mute {track}', 'control.unmute': 'Unmute {track}', 'control.solo': 'Solo {track}', 'control.unsolo': 'Remove solo from {track}', 'control.soloShort': 'Solo', 'control.reset': 'Reset curves on {track}', 'control.level': 'Output level: {track}', 'control.levelShort': 'Level', 'fx.open': 'Open effects for {track}',

    'status.rendering': 'Rendering stereo mix…', 'status.exported': 'Stereo WAV mix exported.', 'status.exportedNormalized': 'Stereo WAV mix exported with automatic peak reduction to prevent clipping.', 'status.exportPeakWarning': 'The mix peaks at {peak} dBFS, close to the digital maximum. Export protection will reduce the level if needed.', 'status.exportCancelled': 'Export cancelled.', 'status.exportMemoryLimit': 'This render exceeds the memory limit for a safe export. Shorten the track or reduce the number of stems.', 'status.exportTooLarge': 'The WAV file would exceed the supported size. Shorten the mix.', 'status.decodeMemoryLimit': 'These stems exceed the browser mixer memory limit.', 'status.exportError': 'Mix export failed. Open Technical logs in Settings for details.', 'status.separatingEngine': 'Separation in progress · {engine}…', 'status.preparing': 'Preparing separation…', 'status.queued': 'Waiting for the audio engine…', 'status.loadingModel': 'Loading the separation model…', 'status.downloadingModel': 'Downloading model… {percent}% · first use', 'status.finalizing': 'Separation finished; checking tracks…', 'status.progress': 'Separation in progress… {percent}%', 'status.canceling': 'Cancelling separation…', 'status.cancelled': 'Separation cancelled.', 'status.cancelError': 'Could not cancel separation. It may have already finished.', 'status.cached': 'Result loaded instantly from the local cache.', 'status.finished': 'Separation complete. Drag points onto curves to automate each track setting.',

    'status.uploading': 'Uploading audio…', 'status.uploadingProgress': 'Uploading audio… {percent}%', 'status.uploadReceived': 'File sent · preparing separation…', 'status.cacheCleared': 'AudioSplit cache cleared. {count} item{plural} deleted.', 'status.trackMissing': 'Track {track} was not found.', 'status.playbackChange': 'Could not change playback. Try again.', 'status.playbackStart': 'Playback could not start. Check that the browser allows audio.', 'status.cacheError': 'Could not clear the cache.', 'status.separationError': 'Separation failed. Check the file and try again.', 'status.actionError': 'The operation failed. Please try again.',

  },

};



const shortcutActionMessages = {
  fr: {
    'shortcuts.cutTrack': 'Régler le volume entre 0 et 100 % entre deux positions',
    'shortcuts.cutNote': 'Pendant la lecture, le raccourci de coupure règle le volume au niveau choisi (0–100 %) entre deux positions, puis le ramène à son niveau précédent.',
    'shortcuts.cutHoverRequired': 'Survolez une piste avant d’utiliser {shortcut} pour marquer le début.',
    'shortcuts.cutFirstPress': 'Début marqué pour {shortcut} sur {track}. Gardez le pointeur sur cette piste et appuyez de nouveau sur {shortcut} à la fin.',
    'shortcuts.cutTooShort': 'Attendez au moins 0,06 s entre les deux pressions sur {shortcut}.',
    'shortcuts.cutAppliedTrack': 'Volume réglé à {volume} % sur {track}.',
    'shortcuts.restoreTrack': 'Régler le volume à un niveau choisi entre 100 et 200 %',
    'shortcuts.restoreNote': 'Pendant la lecture, survolez la piste voulue et utilisez le raccourci de rétablissement au début puis à la fin. Le volume passe au niveau choisi (100–200 %) entre les deux positions, puis revient à son niveau précédent.',
    'shortcuts.restoreHoverRequired': 'Survolez une piste avant de marquer le début du rétablissement.',
    'shortcuts.restoreFirstPress': 'Début du rétablissement marqué sur {track}. Gardez le pointeur sur cette piste et appuyez de nouveau sur {shortcut} à la fin.',
    'shortcuts.restoreTooShort': 'Attendez au moins 0,06 s entre les deux pressions sur {shortcut}.',
    'shortcuts.restoreAppliedTrack': 'Volume réglé à {volume} % sur {track}.',
  },
  en: {
    'shortcuts.cutTrack': 'Set volume between 0 and 100% between two positions',
    'shortcuts.cutNote': 'During playback, the cut shortcut sets volume to the selected level (0–100%) between two positions, then returns it to its previous level.',
    'shortcuts.cutHoverRequired': 'Hover a track before pressing {shortcut} to mark the start.',
    'shortcuts.cutFirstPress': '{shortcut} start marked on {track}. Keep the pointer on this track and press {shortcut} again at the end.',
    'shortcuts.cutTooShort': 'Wait at least 0.06 seconds between the two {shortcut} presses.',
    'shortcuts.cutAppliedTrack': 'Volume set to {volume}% on {track}.',
    'shortcuts.restoreTrack': 'Set volume to a selected level between 100 and 200%',
    'shortcuts.restoreNote': 'During playback, hover the target track and use the volume restore shortcut at the start and end. Volume rises to the selected level (100–200%) between those positions, then returns to its previous level.',
    'shortcuts.restoreHoverRequired': 'Hover a track before marking the volume restore start.',
    'shortcuts.restoreFirstPress': 'Volume restore start marked on {track}. Keep the pointer on this track and press {shortcut} again at the end.',
    'shortcuts.restoreTooShort': 'Wait at least 0.06 seconds between the two {shortcut} presses.',
    'shortcuts.restoreAppliedTrack': 'Volume set to {volume}% on {track}.',
  },
};

const listeners = new Set();

let language = 'fr';
const appVersion = document.querySelector('meta[name="audiosplit-version"]').content;

try { language = localStorage.getItem('audiosplit-language') === 'en' ? 'en' : 'fr'; } catch { /* Keep the default language if browser storage is unavailable. */ }



export function getLanguage() { return language; }



export function t(key, values = {}) {

  const template = shortcutActionMessages[language][key] ?? messages[language][key] ?? messages.fr[key] ?? key;

  return template.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? (name === 'version' ? appVersion : `{${name}}`)));

}



export function applyTranslations(root = document) {

  document.documentElement.lang = language;

  root.querySelectorAll('[data-i18n]').forEach((element) => { element.textContent = t(element.dataset.i18n); });

  root.querySelectorAll('[data-i18n-html]').forEach((element) => { element.innerHTML = t(element.dataset.i18nHtml); });

  root.querySelectorAll('[data-i18n-title]').forEach((element) => { element.title = t(element.dataset.i18nTitle); });

  root.querySelectorAll('[data-i18n-aria-label]').forEach((element) => { element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel)); });

}



export function setLanguage(nextLanguage) {

  language = nextLanguage === 'en' ? 'en' : 'fr';

  try { localStorage.setItem('audiosplit-language', language); } catch { /* The choice remains active for this page session. */ }

  applyTranslations();

  listeners.forEach((listener) => listener(language));

}



export function onLanguageChange(listener) {

  listeners.add(listener);

  return () => listeners.delete(listener);

}

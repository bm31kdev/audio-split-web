export function createLibraryView({ state, deps }) {
  const {
    $, libraryLabels, getLanguage, t, formatBytes, updateStudioProjectButton, tracks,
    apiJson, getInteractionModal, userFacingError, status, lucideIcon, renameLibraryItem,
    refreshLibrary, openSavedProject, saveCurrentProject,
  } = deps;
  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  function libraryActionIcon(action) {
    const names = { open: 'folder-open', duplicate: 'copy', export: 'download', rename: 'pencil', delete: 'trash-2' };
    return lucideIcon(names[action], { size: 17 });
  }

  function renderLibrary() {
    const labels = libraryLabels(), workspace = $('#libraryWorkspace'), select = $('#saveFolderSelect');
    const warnings = state.libraryData.warnings || [];
    const recovery = state.libraryData.recovery || {};
    const warningHtml = warnings.length ? `<p class="library-warning" role="alert">${getLanguage() === 'en' ? `${warnings.length} local item${warnings.length === 1 ? '' : 's'} could not be read. A manifest backup was checked when available.` : `${warnings.length} élément${warnings.length === 1 ? '' : 's'} local${warnings.length === 1 ? '' : 'aux'} n’a pu être lu. Une sauvegarde de manifeste a été essayée lorsqu’elle était disponible.`}</p>` : '';
    const recoveryHtml = recovery.restored ? `<p class="library-recovery" role="status">${t('library.recovered', { count: recovery.restored })}</p>` : recovery.discarded ? `<p class="library-recovery" role="status">${t('library.cleaned', { count: recovery.discarded })}</p>` : '';
    $('#libraryTitle').textContent = labels.title;
    $('#libraryDescription').textContent = labels.description;
    $('#newFolderName').placeholder = labels.folder;
    $('#createFolderButton').textContent = labels.create;
    $('#importProjectButton').textContent = labels.importArchive;
    $('#saveProjectHeading').textContent = labels.currentTitle;
    $('#saveProjectHint').textContent = labels.hint || (getLanguage() === 'en' ? 'A project includes separated tracks and all mixer settings.' : 'Un projet contient les pistes séparées et tous les réglages du mixeur.');
    updateStudioProjectButton();
    $('#projectNameInput').placeholder = labels.name;
    $('#saveProjectButton').textContent = state.activeProjectId ? labels.update : labels.save;
    $('#saveProjectPanel').classList.toggle('hidden', !Object.keys(tracks).length || (!state.currentJobId && !state.activeProjectId));
    const storage = state.libraryData.storage || {};
    const storageLabel = getLanguage() === 'en' ? 'Projects' : 'Projets';
    $('#libraryStorage').innerHTML = `<span>${storageLabel} : <strong>${formatBytes(storage.libraryBytes)}</strong> / ${formatBytes(storage.libraryLimitBytes)}</span><span>${getLanguage() === 'en' ? 'Separations to clear' : 'Séparations temporaires'} : <strong>${formatBytes(storage.jobBytes)}</strong></span><span>${getLanguage() === 'en' ? 'Imported audio copies to clear' : 'Copies audio temporaires'} : <strong>${formatBytes(storage.uploadBytes)}</strong> / ${formatBytes(storage.cacheLimitBytes)} ${getLanguage() === 'en' ? 'cache limit total' : 'limite cache totale'}</span><span>${getLanguage() === 'en' ? 'Free disk space' : 'Espace disque libre'} : <strong>${formatBytes(storage.freeBytes)}</strong></span>`;
    $('#projectSearchInput').placeholder = getLanguage() === 'en' ? 'Search projects…' : 'Rechercher un projet…';
    const sortSelect = $('#projectSortSelect');
    const previousSort = sortSelect.value;
    sortSelect.setAttribute('aria-label', getLanguage() === 'en' ? 'Sort projects' : 'Trier les projets');
    sortSelect.innerHTML = getLanguage() === 'en' ? '<option value="updated">Recently updated</option><option value="name">Name</option><option value="size">Size</option><option value="created">Created</option>' : '<option value="updated">Plus récents</option><option value="name">Nom</option><option value="size">Taille</option><option value="created">Date de création</option>';
    sortSelect.value = previousSort || 'updated';
    select.innerHTML = state.libraryData.folders.length ? state.libraryData.folders.map(folder => `<option value="${folder.id}" ${folder.id === state.selectedFolderId ? 'selected' : ''}>${escapeHtml(folder.name)}</option>`).join('') : `<option value="">${labels.select}</option>`;
    const current = state.libraryData.folders.find(folder => folder.id === state.selectedFolderId);
    const query = $('#projectSearchInput').value.trim().toLocaleLowerCase();
    const allProjects = state.libraryData.folders.flatMap(folder => folder.projects.map(project => ({ ...project, folderName: folder.name })));
    const matches = allProjects.filter(project => !query || `${project.name} ${project.sourceName || ''} ${project.folderName}`.toLocaleLowerCase().includes(query));
    const sortBy = sortSelect.value || 'updated';
    matches.sort((a, b) => sortBy === 'name' ? a.name.localeCompare(b.name) : sortBy === 'size' ? (b.sizeBytes || 0) - (a.sizeBytes || 0) : sortBy === 'created' ? String(b.createdAt).localeCompare(String(a.createdAt)) : String(b.updatedAt).localeCompare(String(a.updatedAt)));
    if (!current) { workspace.innerHTML = `${warningHtml}${recoveryHtml}<p class="library-empty">${labels.empty}</p>`; return; }
    const projectCards = query ? [...matches] : [...current.projects];
    projectCards.sort((a, b) => sortBy === 'name'
      ? a.name.localeCompare(b.name)
      : sortBy === 'size'
        ? (b.sizeBytes || 0) - (a.sizeBytes || 0)
        : sortBy === 'created'
          ? String(b.createdAt).localeCompare(String(a.createdAt))
          : String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const projectsWithFolder = projectCards.map(project => ({ ...project, folderName: project.folderName || current.name }));
    const actionButton = (projectId, action, label, variant = 'modal') => `<button type="button" class="library-action" data-button-size="library-action" data-button-variant="${variant}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" data-${action}-project="${projectId}">${libraryActionIcon(action)}</button>`;
    const projectHtml = projectsWithFolder.length ? projectsWithFolder.map(project => `<article class="library-project"><div class="library-project-info"><h4>${escapeHtml(project.name)}</h4><p>${escapeHtml(project.folderName)} · ${escapeHtml(project.sourceName || '')} · ${formatBytes(project.sizeBytes)} · ${new Date(project.updatedAt).toLocaleDateString(getLanguage() === 'en' ? 'en-US' : 'fr-FR')}</p></div><div class="library-project-actions">${actionButton(project.id, 'open', labels.open)}${actionButton(project.id, 'duplicate', getLanguage() === 'en' ? 'Duplicate project' : 'Dupliquer le projet')}${actionButton(project.id, 'export', labels.exportArchive)}${actionButton(project.id, 'rename', labels.rename)}${actionButton(project.id, 'delete', labels.remove, 'danger')}</div></article>`).join('') : `<p class="library-empty">${query ? (getLanguage() === 'en' ? 'No projects match your search.' : 'Aucun projet ne correspond à cette recherche.') : labels.noProjects}</p>`;
    workspace.innerHTML = `${warningHtml}${recoveryHtml}<nav class="library-folders">${state.libraryData.folders.map(folder => `<button type="button" data-button-variant="modal" data-folder="${folder.id}" class="library-folder ${folder.id === current.id ? 'active' : ''}"><span>${escapeHtml(folder.name)}</span><small>${folder.projects.length}</small></button>`).join('')}</nav><section class="library-projects"><div class="library-folder-heading"><h3>${query ? (getLanguage() === 'en' ? 'Search results' : 'Résultats de recherche') : escapeHtml(current.name)}</h3><div>${!query ? `<button type="button" data-button-variant="modal" data-export-folder="${current.id}">${libraryActionIcon('export')}<span>${labels.exportFolder}</span></button><button type="button" data-button-variant="modal" data-rename-folder="${current.id}">${labels.rename}</button><button type="button" data-button-variant="danger" data-delete-folder="${current.id}">${labels.remove}</button>` : ''}</div></div>${projectHtml}</section>`;
    workspace.querySelectorAll('[data-folder]').forEach(button => button.onclick = () => { state.selectedFolderId = button.dataset.folder; renderLibrary(); });
    workspace.querySelectorAll('[data-export-folder]').forEach(button => button.onclick = () => { window.location.href = `/api/library/folders/${button.dataset.exportFolder}/archive`; });
    workspace.querySelectorAll('[data-rename-folder]').forEach(button => button.onclick = () => void renameLibraryItem(`/api/library/folders/${button.dataset.renameFolder}`, current.name));
    workspace.querySelectorAll('[data-delete-folder]').forEach(button => button.onclick = async () => {
      const dialogs = await getInteractionModal();
      const confirmation = await dialogs.prompt({ title: labels.remove, description: labels.confirmFolder, inputLabel: t('interaction.folderExact'), expectedValue: current.name, exactHint: t('interaction.exactHint'), danger: true, acceptLabel: labels.remove });
      if (confirmation !== current.name) return;
      try {
        await apiJson(`/api/library/folders/${button.dataset.deleteFolder}`, { method: 'DELETE', body: JSON.stringify({ confirmation }) });
        if (state.activeProjectId && current.projects.some(project => project.id === state.activeProjectId)) { state.activeProjectId = null; state.currentJobId = null; }
        state.selectedFolderId = null;
        await refreshLibrary();
      } catch (error) { status(userFacingError(error, 'status.actionError'), true); }
    });
    workspace.querySelectorAll('[data-open-project]').forEach(button => button.onclick = () => void openSavedProject(button.dataset.openProject));
    workspace.querySelectorAll('[data-export-project]').forEach(button => button.onclick = () => { window.location.href = `/api/library/projects/${button.dataset.exportProject}/archive`; });
    workspace.querySelectorAll('[data-rename-project]').forEach(button => button.onclick = () => { const project = allProjects.find(item => item.id === button.dataset.renameProject); void renameLibraryItem(`/api/library/projects/${project.id}`, project.name); });
    workspace.querySelectorAll('[data-duplicate-project]').forEach(button => button.onclick = async () => { try { if (state.activeProjectId === button.dataset.duplicateProject && state.projectDirty && !(await saveCurrentProject())) return; const copy = await apiJson(`/api/library/projects/${button.dataset.duplicateProject}/duplicate`, { method: 'POST', body: '{}' }); state.selectedFolderId = copy.folderId; await refreshLibrary(); status(getLanguage() === 'en' ? 'Project duplicated.' : 'Projet dupliqué.'); } catch (error) { status(userFacingError(error, 'status.actionError'), true); } });
    workspace.querySelectorAll('[data-delete-project]').forEach(button => button.onclick = async () => {
      const project = allProjects.find(item => item.id === button.dataset.deleteProject);
      if (!project) return;
      const dialogs = await getInteractionModal();
      const confirmation = await dialogs.prompt({ title: labels.remove, description: labels.confirmProject, inputLabel: t('interaction.projectExact'), expectedValue: project.name, exactHint: t('interaction.exactHint'), danger: true, acceptLabel: labels.remove });
      if (confirmation !== project.name) return;
      try {
        await apiJson(`/api/library/projects/${project.id}`, { method: 'DELETE', body: JSON.stringify({ confirmation }) });
        if (state.activeProjectId === project.id) { state.activeProjectId = null; state.currentJobId = null; state.projectDirty = false; }
        await refreshLibrary();
      } catch (error) { status(userFacingError(error, 'status.actionError'), true); }
    });
  }
  return { renderLibrary };
}

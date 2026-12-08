const pageRoutes = { home: '/', projects: '/projects', studio: '/studio', settings: '/settings' };

export function createLocationRouting(location, history) {
  function pageFromLocation() {
    const hashPage = location.hash.replace(/^#/, '').split('/')[0];
    if (['home', 'projects', 'studio', 'settings'].includes(hashPage)) return hashPage;
    if (/^\/studio\/[^/]+$/.test(location.pathname)) return 'studio';
    if (/^\/projects\/[^/]+$/.test(location.pathname)) return 'projects';
    return Object.entries(pageRoutes).find(([, route]) => route === location.pathname)?.[0] || 'projects';
  }

  function projectIdFromLocation() {
    const match = location.pathname.match(/^\/(?:studio|projects)\/([^/]+)$/);
    return match ? decodeURIComponent(match[1]) : null;
  }

  function navigateToPage(page, { replace = false } = {}) {
    const url = new URL(location.href);
    url.pathname = pageRoutes[page] || pageRoutes.projects;
    url.hash = '';
    url.searchParams.delete('launch');
    history[replace ? 'replaceState' : 'pushState'](null, '', `${url.pathname}${url.search}`);
  }

  function navigateToProject(projectId, { replace = false } = {}) {
    const url = new URL(location.href);
    url.pathname = `/studio/${encodeURIComponent(projectId)}`;
    url.hash = '';
    url.searchParams.delete('launch');
    history[replace ? 'replaceState' : 'pushState'](null, '', `${url.pathname}${url.search}`);
  }

  return { pageFromLocation, projectIdFromLocation, navigateToPage, navigateToProject };
}

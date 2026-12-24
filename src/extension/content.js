// Puts a green dot beside people who are online, anywhere on codeforces.com.
(() => {
  const known = new Map(); // lowercase handle -> last seen, or 0 when offline
  let timer;

  const handleOf = (link) => {
    const match = /^\/profile\/([\w.-]{1,24})\/?$/.exec(new URL(link.href, location.href).pathname);
    return match?.[1].toLowerCase();
  };

  function paint(link, last) {
    if (!last || link.querySelector('.cfgd-dot')) return;
    const dot = document.createElement('span');
    dot.className = 'cfgd-dot';
    const minutes = Math.max(0, Math.round((Date.now() / 1000 - last) / 60));
    dot.title = minutes ? `Online ${minutes} min ago` : 'Online now';
    link.append(dot);
  }

  async function scan() {
    const links = [...document.querySelectorAll('a.rated-user[href*="/profile/"]:not([data-cfgd])')];
    const todo = new Set();
    for (const link of links) {
      const handle = handleOf(link);
      if (handle && !known.has(handle) && todo.size < 200) todo.add(handle);
    }
    if (todo.size) {
      const online = await chrome.runtime.sendMessage({ type: 'presence', handles: [...todo] }).catch(() => null);
      if (!online) return;
      for (const handle of todo) known.set(handle, online[handle] ?? 0);
    }
    for (const link of links) {
      const handle = handleOf(link);
      if (!known.has(handle)) continue;
      link.dataset.cfgd = '';
      paint(link, known.get(handle));
    }
  }

  // On your own friends page, offer to copy the list. No API key needed.
  function offerImport() {
    if (!/^\/friends\/?$/.test(location.pathname)) return;
    const table = document.querySelector('#pageContent .datatable');
    if (!table) return;
    const handles = [...new Set([...table.querySelectorAll('a[href*="/profile/"]')].map(handleOf).filter(Boolean))];
    if (!handles.length) return;
    const button = document.createElement('button');
    button.className = 'cfgd-import';
    button.textContent = `Add these ${handles.length} friends to Green Dot`;
    button.addEventListener('click', async () => {
      button.disabled = true;
      const result = await chrome.runtime.sendMessage({ type: 'addFriends', handles }).catch(() => null);
      button.textContent = result ? `Added ${result.added}. You now follow ${result.total}.` : 'Could not add them. Reload and try again.';
    });
    table.before(button);
  }

  offerImport();
  scan();
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(scan, 800); })
    .observe(document.body, { childList: true, subtree: true });
})();

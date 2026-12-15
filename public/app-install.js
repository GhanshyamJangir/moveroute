/* Optional, no-cost install affordances. Does not interfere with existing panels. */
(() => {
  'use strict';
  const path = window.location.pathname;
  if (path !== '/customer' && path !== '/picker') return;
  const captain = path === '/picker';
  const manifest = document.createElement('link');
  manifest.rel = 'manifest';
  manifest.href = captain ? '/captain.webmanifest' : '/customer.webmanifest';
  document.head.append(manifest);

  const style = document.createElement('style');
  style.textContent = `
    #mr-install-widget { position:fixed; bottom:calc(79px + env(safe-area-inset-bottom,0px)); right:14px; z-index:60; display:flex; align-items:center; gap:8px; max-width:calc(100vw - 28px); padding:9px 12px; border:1px solid #d8dfe6; border-radius:14px; box-shadow:0 7px 22px #142b4326; background:#fff; font:600 13px/1.25 system-ui,sans-serif; color:#142b43; }
    #mr-install-widget button { min-height:36px; padding:7px 11px; border-radius:10px; background:#f2ad3f; color:#142b43; border:0; font-weight:750; cursor:pointer; }
    #mr-install-widget .mr-close { background:transparent; padding:5px; }
    #mr-connection { position:fixed; top:0; inset-inline:0; z-index:500; padding:7px 12px; text-align:center; color:#fff; background:#9a2b24; font:600 13px system-ui,sans-serif; }
    @media (min-width:760px) { #mr-install-widget { bottom:16px; } }
    @media (prefers-reduced-motion: reduce) { #mr-install-widget * { animation:none!important; } }
  `;
  document.head.append(style);

  // Never cache authenticated HTML or API data; service worker only handles local static assets.
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/moveroute-sw.js', { scope:'/' }).catch(() => {});
    }, { once:true });
  }

  const offlineNotice = document.createElement('div');
  offlineNotice.id = 'mr-connection';
  offlineNotice.setAttribute('role','status');
  offlineNotice.hidden = true;
  offlineNotice.textContent = 'No internet connection. Reconnect to continue.';
  document.body.append(offlineNotice);
  const updateConnection = () => { offlineNotice.hidden = navigator.onLine !== false; };
  window.addEventListener('online', updateConnection);
  window.addEventListener('offline', updateConnection);
  updateConnection();

  let deferredInstall = null;
  let widget = null;
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const dismissed = window.sessionStorage?.getItem('mr-install-dismissed-' + path) === 'yes';
  const hide = () => { widget?.remove(); widget=null; };
  const offer = () => {
    if (standalone || dismissed || !deferredInstall || widget) return;
    widget = document.createElement('div');
    widget.id = 'mr-install-widget';
    widget.setAttribute('role','group');
    widget.setAttribute('aria-label','Install MoveRoute');
    widget.innerHTML = '<span>Use as an app</span><button type="button" data-install>Install</button><button type="button" class="mr-close" data-dismiss aria-label="Dismiss">✕</button>';
    document.body.append(widget);
    widget.querySelector('[data-install]').addEventListener('click', async () => {
      if (!deferredInstall) return;
      const prompt = deferredInstall;
      deferredInstall = null;
      hide();
      try { await prompt.prompt(); await prompt.userChoice; } catch (_) { /* Browser owns install result. */ }
    });
    widget.querySelector('[data-dismiss]').addEventListener('click', () => {
      try { window.sessionStorage.setItem('mr-install-dismissed-' + path, 'yes'); } catch (_) {}
      hide();
    });
  };
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstall = event;
    offer();
  });
  window.addEventListener('appinstalled', hide);
})();

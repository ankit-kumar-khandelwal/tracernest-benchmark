(() => {
  const key = 'tracernest-theme';
  const media = matchMedia('(prefers-color-scheme: dark)');
  let preference = 'system';

  function apply(value) {
    preference = ['light', 'dark'].includes(value) ? value : 'system';
    const root = document.documentElement;
    root.dataset.preference = preference;
    root.dataset.theme = preference === 'system' ? (media.matches ? 'dark' : 'light') : preference;
    document.querySelectorAll('button[data-theme-option]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.themeOption === preference));
    });
  }

  try { preference = localStorage.getItem(key); } catch { /* Storage can be disabled. */ }
  apply(preference);
  media.addEventListener('change', () => apply(preference));
  document.addEventListener('DOMContentLoaded', () => apply(preference));
  document.addEventListener('click', event => {
    const option = event.target instanceof Element && event.target.closest('button[data-theme-option]');
    if (!option) return;
    apply(option.dataset.themeOption);
    try { localStorage.setItem(key, preference); } catch { /* Keep the in-page preference. */ }
  });
  window.addEventListener('error', event => {
    if (!(event.target instanceof HTMLScriptElement) || event.target.type !== 'module') return;
    const message = document.getElementById('portal-loading-message');
    const retry = document.getElementById('portal-loading-retry');
    if (message && retry) {
      message.textContent = 'The benchmark portal could not start.';
      retry.hidden = false;
    }
  }, true);
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
})();

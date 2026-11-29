// Applies the stored/system theme before first paint (no flash). Same logic as the inline script of
// sibling subapps, kept in a file so the public share page can use a CSP without 'unsafe-inline'.
(function () {
  var stored = null;
  try { stored = localStorage.getItem('theme'); } catch (e) { /* storage blocked */ }
  var theme = stored === 'light' || stored === 'dark'
    ? stored
    : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
})();

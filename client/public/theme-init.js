(function () {
  try {
    var prefs = JSON.parse(localStorage.getItem('aghhabitu.prefs') || '{}');
    var root = document.documentElement;
    if (prefs.theme) root.setAttribute('data-theme', prefs.theme);
    if (prefs.uiScale) root.setAttribute('data-scale', prefs.uiScale);
  } catch (e) {
    /* sin preferencias guardadas: se usan las del sistema */
  }
})();

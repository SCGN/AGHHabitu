(function () {
  // Fondo de cada tema (primer valor de la paleta de styles.scss): se pinta antes de que cargue la hoja de estilos, para que no haya un destello blanco.
  var BACKGROUNDS = {
    light: '#f6f7fb', dark: '#12141c', dracula: '#21222c', nord: '#2e3440', 'catppuccin-mocha': '#181825', 'catppuccin-latte': '#e6e9ef',
    'tokyo-night': '#16161e', 'gruvbox-dark': '#1d2021', 'gruvbox-light': '#f2e5bc', 'one-dark': '#21252b', 'solarized-dark': '#001e26', 'solarized-light': '#eee8d5'
  };
  var prefs = {};
  try {
    prefs = JSON.parse(localStorage.getItem('aghhabitu.prefs') || '{}') || {};
  } catch (e) {
    /* sin preferencias guardadas: se usan las del sistema */
  }
  var root = document.documentElement;
  if (prefs.theme) root.setAttribute('data-theme', prefs.theme);
  if (prefs.uiScale) root.setAttribute('data-scale', prefs.uiScale);
  var systemDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  root.style.backgroundColor = BACKGROUNDS[prefs.theme] || (systemDark ? BACKGROUNDS.dark : BACKGROUNDS.light);
})();

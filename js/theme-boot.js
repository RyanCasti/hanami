// Runs in <head> before first paint so the page never flashes the wrong theme.
// Same rule as readChoice() and resolveTheme() in theme.js.
(function () {
  var choice = 'mist';
  try {
    var saved = localStorage.getItem('hanami:theme');
    if (saved === 'day') saved = 'mist';
    if (saved === 'night') saved = 'moonlit';
    if (saved === 'mist' || saved === 'moonlit' || saved === 'auto') choice = saved;
  } catch (e) { /* storage blocked: mist */ }
  var light = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
  var theme = choice === 'auto' ? (light ? 'mist' : 'moonlit') : choice;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.themeChoice = choice;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'moonlit' ? '#15142a' : '#f4f2f7');
})();

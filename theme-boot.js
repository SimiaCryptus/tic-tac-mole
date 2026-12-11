/**
 * Zero-FOUC synchronous theme boot script (external for strict CSP `script-src 'self'`).
 * Runs before `tokens.css` so initial paint matches the user's site/game theme polarity.
 */
(() => {
  try {
    const supported = new Set([
      'mainMenu',
      'newGame',
      'hardcoreMode',
      'synthwave',
      'hydroZone',
      'jungleBiome',
      'questLog',
      'powerUp',
      'rosewood',
      'amberCrt',
      'solstice',
    ]);
    const aliases = {
      dark: 'mainMenu',
      slate: 'mainMenu',
      midnight: 'mainMenu',
      cosmic: 'mainMenu',
      light: 'newGame',
      paper: 'newGame',
      ivory: 'newGame',
      classic: 'newGame',
      highContrast: 'hardcoreMode',
      contrast: 'hardcoreMode',
      blueprint: 'hydroZone',
      aegean: 'hydroZone',
      nile: 'hydroZone',
      forest: 'jungleBiome',
      emeraldCavern: 'jungleBiome',
      amazonia: 'jungleBiome',
      terracotta: 'questLog',
      ochrePaper: 'questLog',
      matcha: 'powerUp',
      solarpunk: 'powerUp',
      neon: 'synthwave',
      vaporwave: 'synthwave',
      saveRoom: 'hydroZone',
      voidRunner: 'mainMenu',
      finalBoss: 'synthwave',
      lavaLevel: 'synthwave',
      rainbowRoad: 'questLog',
      sakura: 'questLog',
    };
    const lightSet = new Set([
      'newGame',
      'questLog',
      'powerUp',
      'rainbowRoad',
      'light',
      'paper',
      'ivory',
      'classic',
      'terracotta',
      'ochrePaper',
      'matcha',
      'solarpunk',
      'sakura',
    ]);

    const params = new URLSearchParams(window.location.search);
    const urlTheme = params.get('theme');
    const override = localStorage.getItem('cognotik:theme:game:tic-tac-mole');
    const siteChoice = localStorage.getItem('cognotik:theme');
    const legacy = !siteChoice ? localStorage.getItem('tic-tac-mole-theme') : null;
    const choice =
      urlTheme ||
      (override && supported.has(override) ? override : null) ||
      siteChoice ||
      legacy ||
      'auto';

    const dark = !window.matchMedia || window.matchMedia('(prefers-color-scheme: dark)').matches;
    let resolved = choice === 'auto' ? (dark ? 'mainMenu' : 'newGame') : choice;
    if (!supported.has(resolved)) {
      resolved = aliases[resolved] || (lightSet.has(resolved) ? 'newGame' : 'mainMenu');
    }

    const scheme = lightSet.has(resolved) ? 'light' : 'dark';
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.dataset.themeChoice = choice;
    root.dataset.themeScheme = scheme;
    root.style.colorScheme = scheme;
  } catch (_) {
    const root = document.documentElement;
    root.setAttribute('data-theme', 'mainMenu');
    root.dataset.themeScheme = 'dark';
    root.style.colorScheme = 'dark';
  }
})();

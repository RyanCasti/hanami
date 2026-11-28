export const THEME_CHOICES = ['mist', 'moonlit', 'auto'];

const COLORS = { mist: '#f4f2f7', moonlit: '#15142a' };
const LEGACY = { day: 'mist', night: 'moonlit' };

export const readChoice = (raw) => {
  const value = LEGACY[raw] || raw;
  return THEME_CHOICES.includes(value) ? value : 'mist';
};

export const resolveTheme = (choice, prefersLight) => {
  if (choice === 'auto') return prefersLight ? 'mist' : 'moonlit';
  return choice === 'moonlit' ? 'moonlit' : 'mist';
};

export const themeColor = (resolved) => COLORS[resolved] || COLORS.mist;

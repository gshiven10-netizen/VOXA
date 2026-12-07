export type VoxaTheme = 'light' | 'night';

const THEME_KEY = 'voxa_theme';

export function getSavedTheme(): VoxaTheme {
  if (typeof window === 'undefined') return 'light';
  return localStorage.getItem(THEME_KEY) === 'night' ? 'night' : 'light';
}

export function applyTheme(theme: VoxaTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
}

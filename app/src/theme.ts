/** Design tokens — dark UI with magenta/violet accents (matches the portfolio card shots). */
export const C = {
  bg: '#0B0B10',
  card: '#15151D',
  card2: '#1D1D28',
  line: 'rgba(255,255,255,0.07)',
  text: '#F5F5FA',
  muted: '#8E8EA3',
  faint: '#5C5C70',
  magenta: '#FF2E7E',
  pink: '#FF5FA2',
  violet: '#9B5CFF',
  purple: '#8A2BE2',
  cyan: '#2DD4F0',
  green: '#00E599',
  orange: '#FF9A3D',
  red: '#FF4D6A',
};

/** Accent per program / session kind. */
export const ACCENT: Record<string, [string, string]> = {
  magenta: [C.magenta, C.violet],
  cyan: [C.cyan, '#3B82F6'],
  pink: [C.pink, C.magenta],
  violet: [C.violet, C.purple],
  strength: [C.violet, C.purple],
  run: [C.magenta, C.pink],
  hiit: [C.cyan, '#3B82F6'],
  mobility: [C.violet, '#6D5BFF'],
};

export const R = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };

export const F = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  black: 'Inter_800ExtraBold',
};

export const KIND_LABEL: Record<string, string> = { strength: 'Сила', run: 'Бег', hiit: 'Интервалы', mobility: 'Мобильность' };

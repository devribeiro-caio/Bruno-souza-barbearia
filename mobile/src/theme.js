/**
 * Tema visual do app Bruno Souza.
 * Grafite profundo + cobre queimado, inspirado no logo da barbearia.
 */
export const colors = {
  bg: '#11100F',
  bgDeep: '#171312',
  card: '#1B1816',
  cardHi: '#25201D',
  border: '#49362D',
  borderSoft: '#332720',

  gold: '#C8784D',
  goldBright: '#EFB184',
  goldDim: 'rgba(200, 120, 77, 0.14)',
  goldLine: 'rgba(200, 120, 77, 0.35)',

  text: '#FFF8F1',
  textDim: '#C8BDB3',
  textMute: '#9B887C',

  chemical: '#D98B6B',
  chemicalDim: 'rgba(217, 139, 107, 0.15)',
  ok: '#4FB383',
  okDim: 'rgba(79, 179, 131, 0.15)',
  warn: '#E0A32E',
  warnDim: 'rgba(224, 163, 46, 0.15)',
  danger: '#E56A60',
  dangerDim: 'rgba(229, 106, 96, 0.15)',
  info: '#5B9BD5',
  infoDim: 'rgba(91, 155, 213, 0.15)',
};

export const radius = { sm: 10, md: 14, lg: 20, pill: 999 };
export const gap = { xs: 4, sm: 8, md: 12, lg: 18, xl: 26 };

export const font = {
  h1: { fontSize: 24, fontWeight: '800', color: colors.text, letterSpacing: -0.4 },
  h2: { fontSize: 19, fontWeight: '800', color: colors.text, letterSpacing: -0.2 },
  h3: { fontSize: 15, fontWeight: '700', color: colors.text },
  body: { fontSize: 14, fontWeight: '400', color: colors.text },
  small: { fontSize: 12.5, fontWeight: '500', color: colors.textDim },
  tiny: { fontSize: 11, fontWeight: '600', color: colors.textMute, letterSpacing: 0.6 },
  price: { fontSize: 17, fontWeight: '800', color: colors.goldBright, letterSpacing: -0.3 },
  label: { fontSize: 10.5, fontWeight: '700', color: colors.textMute, letterSpacing: 1.1, textTransform: 'uppercase' },
};

export const shadow = {
  boxShadowColor: 'rgba(0,0,0,0.45)',
  boxShadowOffset: { width: 0, height: 6 },
  boxShadowRadius: 18,
};

export default { colors, radius, gap, font, shadow };







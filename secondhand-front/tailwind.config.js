/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

/**
 * Sistema de diseño «Informe de estado» (P5). Los valores viven en `src/styles.scss` como canales RGB; aquí solo se
 * nombran. `colors` NO es `extend`: sustituye la paleta de Tailwind, así que `red-600` o `slate-100` ya no existen y no
 * puede colarse un segundo sistema de color. Para un color nuevo, se añade el token en los dos sitios.
 */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      white: '#ffffff',
      black: '#000000',
      /** Marca: verde gris de caja de archivo. El 900 es la cabecera. */
      brand: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((n) => [n, token(`brand-${n}`)])),
      ink: { DEFAULT: token('ink'), muted: token('ink-muted') },
      line: { DEFAULT: token('line'), strong: token('line-strong') },
      canvas: token('canvas'),
      surface: token('surface'),
      /** Solo la reserva: botón, plazo, avisos de reserva. Un color, un trabajo. */
      accent: { DEFAULT: token('accent'), strong: token('accent-strong'), soft: token('accent-soft'), line: token('accent-line') },
      focus: token('focus'),
      reserve: { DEFAULT: token('reserve'), strong: token('reserve-strong'), soft: token('reserve-soft'), line: token('reserve-line') },
      success: { DEFAULT: token('success'), soft: token('success-soft'), line: token('success-line') },
      warning: { DEFAULT: token('warning'), soft: token('warning-soft'), line: token('warning-line') },
      danger: { DEFAULT: token('danger'), soft: token('danger-soft'), line: token('danger-line') },
      neutral: { DEFAULT: token('neutral'), soft: token('neutral-soft') },
      star: token('star'),
    },
    extend: {
      fontFamily: {
        sans: ['"Schibsted Grotesk"', '"Schibsted Fallback"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        /** Solo para datos medidos: estado, medidas, plazos. */
        mono: ['"Azeret Mono"', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      fontSize: {
        display: ['3rem', { lineHeight: '1.05', letterSpacing: '-0.03em', fontWeight: '600' }],
        price: ['2.5rem', { lineHeight: '1.05', letterSpacing: '-0.02em', fontWeight: '600' }],
      },
      borderRadius: {
        /** 4 px fotos y sellos · 6 px controles · 8 px tarjetas · 10 px diálogos. */
        sm: '0.25rem',
        DEFAULT: '0.25rem',
        md: '0.375rem',
        lg: '0.5rem',
        xl: '0.5rem',
        '2xl': '0.625rem',
      },
      boxShadow: {
        lift: '0 18px 48px rgb(29 35 33 / 0.22), 0 2px 6px rgb(29 35 33 / 0.08)',
      },
      transitionDuration: {
        fast: '150ms',
        base: '200ms',
        slow: '400ms',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        progress: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(250%)' },
        },
      },
      animation: {
        progress: 'progress 1.1s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

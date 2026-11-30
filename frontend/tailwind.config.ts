const config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#e3f1ed',
          100: '#c9e5dd',
          200: '#9ccdc1',
          300: '#6fb0a2',
          400: '#438f81',
          500: '#2a786c',
          600: '#1d6459',
          700: '#175148',
          800: '#123f38',
          900: '#0e302b',
        },
        paper: 'rgb(var(--paper-rgb) / <alpha-value>)',
        canvas: 'rgb(var(--canvas-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
        line: 'rgb(var(--line-rgb) / <alpha-value>)',
        ink: 'rgb(var(--ink-rgb) / <alpha-value>)',
        muted: 'rgb(var(--muted-rgb) / <alpha-value>)',
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        'accent-dark': 'rgb(var(--accent-dark-rgb) / <alpha-value>)',
        'accent-soft': 'rgb(var(--accent-soft-rgb) / <alpha-value>)',
        signal: {
          ok: 'rgb(var(--signal-ok-rgb) / <alpha-value>)',
          low: 'rgb(var(--signal-low-rgb) / <alpha-value>)',
        },
        danger: 'rgb(var(--danger-rgb) / <alpha-value>)',
        'success-bg': 'rgb(var(--success-bg-rgb) / <alpha-value>)',
        'success-ink': 'rgb(var(--success-ink-rgb) / <alpha-value>)',
        'success-line': 'rgb(var(--success-line-rgb) / <alpha-value>)',
        'warn-bg': 'rgb(var(--warn-bg-rgb) / <alpha-value>)',
        'warn-ink': 'rgb(var(--warn-ink-rgb) / <alpha-value>)',
        'warn-line': 'rgb(var(--warn-line-rgb) / <alpha-value>)',
        'warn-strong': 'rgb(var(--warn-strong-rgb) / <alpha-value>)',
        'danger-bg': 'rgb(var(--danger-bg-rgb) / <alpha-value>)',
        'danger-ink': 'rgb(var(--danger-ink-rgb) / <alpha-value>)',
        'danger-line': 'rgb(var(--danger-line-rgb) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 rgb(var(--shadow-rgb) / 0.04), 0 8px 24px rgb(var(--shadow-rgb) / 0.06)',
      },
    },
  },
}

export default config

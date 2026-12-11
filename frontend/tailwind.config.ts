const config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#e3f1f6',
          100: '#c5e2ec',
          200: '#93c6d9',
          300: '#5ba4bf',
          400: '#2d82a3',
          500: '#0d5c75',
          600: '#0a4a5e',
          700: '#083b4c',
          800: '#062d3a',
          900: '#04202a',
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
        sans: ['"Instrument Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        panel:
          '0 1px 2px rgb(var(--shadow-rgb) / 0.04), 0 6px 20px -4px rgb(var(--shadow-rgb) / 0.06)',
        elevated:
          '0 4px 12px -2px rgb(var(--shadow-rgb) / 0.08), 0 16px 36px -8px rgb(var(--shadow-rgb) / 0.12)',
      },
    },
  },
}

export default config

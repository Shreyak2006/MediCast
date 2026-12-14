const config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#e4f4e9',
          100: '#c6e8d2',
          200: '#95d3ab',
          300: '#5fb783',
          400: '#2d9660',
          500: '#137a45',
          600: '#0e6639',
          700: '#0c5230',
          800: '#0a4027',
          900: '#07301e',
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
        display: ['"Instrument Serif"', 'Georgia', 'ui-serif', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        panel:
          '0 1px 2px rgb(var(--shadow-rgb) / 0.05), 0 10px 24px -14px rgb(var(--shadow-rgb) / 0.14)',
        elevated:
          '0 2px 6px rgb(var(--shadow-rgb) / 0.06), 0 28px 50px -20px rgb(var(--shadow-rgb) / 0.24)',
      },
    },
  },
}

export default config

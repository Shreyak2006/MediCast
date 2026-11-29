const config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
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
        accent: '#0f6b60',
        'accent-dark': '#0b5048',
        'accent-soft': '#e3f1ed',
        canvas: '#f6f8f5',
        paper: '#f6f8f5',
        line: '#d7deda',
        ink: '#122b28',
        muted: '#5d6b67',
        signal: {
          ok: '#0f6b60',
          low: '#a24b16',
        },
        danger: '#a12b2b',
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 rgba(18, 43, 40, 0.03), 0 8px 24px rgba(18, 43, 40, 0.05)',
      },
    },
  },
}

export default config

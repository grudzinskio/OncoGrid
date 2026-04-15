import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Small semantic layer for a “clinical” UI feel.
        surface: {
          1: '#0b1220',
          2: '#0f172a',
          3: '#111c33',
        },
      },
      boxShadow: {
        panel: '0 12px 30px rgba(2,6,23,0.45)',
      },
    },
  },
  plugins: [],
} satisfies Config

import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        surface: {
          1: '#050c17',   // deepest navy-black
          2: '#07101d',
          3: '#08101f',
          4: '#0b1527',
          5: '#0f1e38',
        },
        sky: {
          950: '#0a1f30',
        },
      },
      spacing: {
        '13': '3.25rem',   // 52px — used for h-13 TopBar height
        '18': '4.5rem',    // 72px — used for w-[4.5rem] LeftNav width
      },
      height: {
        '13': '3.25rem',
      },
      width: {
        '18': '4.5rem',
      },
      boxShadow: {
        panel: '0 12px 30px rgba(2,6,23,0.45)',
        'panel-light': '0 6px 20px rgba(0,0,0,0.08)',
        'glow-red': '0 0 20px rgba(220, 38, 38, 0.25)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
} satisfies Config

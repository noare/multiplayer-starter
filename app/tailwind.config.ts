import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Karla', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
        // Display face. Kept under the `serif` key so every heading class picks it up.
        serif: ['"League Spartan"', 'Futura', '"Century Gothic"', 'sans-serif'],
      },
      colors: {
        // Tinted neutral ladder: warm paper to near-black ink.
        ink: {
          50: '#f8f6f1',
          100: '#edebe5',
          200: '#e0ddd5',
          300: '#cbc7be',
          400: '#8f8a81',
          500: '#6b655e',
          600: '#55504a',
          700: '#3a3733',
          800: '#24252a',
          900: '#14161a',
        },
        // The one accent: pen blue.
        accent: {
          DEFAULT: '#1f3fbf',
          soft: '#dfe5f7',
          ink: '#16308f',
        },

        // ─────────────────────────────────────────────────────────────
        // Warm palette: used by the visual blocks, the trackers and the
        // dashboards. Swap these for your brand's tokens (see brand-design).
        // ─────────────────────────────────────────────────────────────

        // Surfaces — warm neutral ladder
        cream: '#f8f6f1',           // page
        ivory: '#fffefc',           // panels (cards)
        'warm-white': '#fffefc',    // inputs / interactive surfaces
        'brand-border': '#cbc7be',  // hairline borders

        // Ink — navy spine (structural anchor)
        'ink-display': '#14161a',   // headings, structure, reverse
        'brand-ink': '#24252a',     // body primary text
        'brand-muted': '#6b655e',   // captions, metadata

        // Teal — lead accent (default when in doubt)
        teal: { DEFAULT: '#1f3fbf', soft: '#dce4e8' },

        // Terracotta — warm secondary accent (expressive / human moments)
        terracotta: { DEFAULT: '#4d595f', text: '#3d474c', soft: '#dce4e8' },

        // Ochre — highlight, decoration only
        ochre: { DEFAULT: '#8f8a81', text: '#55504a', soft: '#edebe5' },

        // Wine — UI risk register (destructive in the chrome)
        wine: '#7A2B3D',

        // Semantic — status / risk / infographics only (paired with icon or label)
        pos: { DEFAULT: '#2F7A4F', text: '#2B7048' },
        warn: { DEFAULT: '#E0A42C', text: '#8A6012' },
        danger: { DEFAULT: '#B53124', text: '#A02820' },

        thread: {
          unresolved: '#5b74d6',
          resolved: '#cbc7be',
          mine: '#1f3fbf',
        },
        // Heat palette: the digest activity heatmap and its icons.
        heat: {
          mint: '#1f3fbf',
          'mint-light': '#aebcf5',
          teal: '#16308f',
          beige: '#e0ddd5',
          cream: '#f8f6f1',
          yellow: '#aebcf5',
          coral: '#1f3fbf',
          peach: '#5b74d6',
          lavender: '#5b74d6',
          black: '#14161a',
        },
        // Digest activity heatmap. True temperature gradient cool → warm,
        // built from the heat palette above. Light days read calm,
        // active days read hot.
        heatmap: {
          0: '#e0ddd5', // beige        (no digest)
          1: '#dce4e8', // light mint   (quiet / 0 changes)
          2: '#aebcf5', // brand yellow (1–2 changes)
          3: '#5b74d6', // peach        (3–5 changes)
          4: '#1f3fbf', // coral        (6+ changes — peak)
        },
      },
      // Flat system: no drop shadows on resting surfaces. Hairlines separate;
      // only floating menus get a soft lift so they read above the page.
      boxShadow: {
        soft: 'none',
        ring: '0 0 0 1px #cbc7be',
        panel: 'none',
        elevated: '0 0 0 1px #cbc7be, 0 10px 28px rgba(20, 22, 26, 0.10)',
        prominent: '0 0 0 1px #cbc7be, 0 18px 48px rgba(20, 22, 26, 0.14)',
        sm: 'none', DEFAULT: 'none', md: '0 0 0 1px #cbc7be, 0 8px 20px rgba(20, 22, 26, 0.08)',
        lg: '0 0 0 1px #cbc7be, 0 10px 28px rgba(20, 22, 26, 0.10)',
        xl: '0 0 0 1px #cbc7be, 0 18px 48px rgba(20, 22, 26, 0.14)',
      },
      // Square boxes throughout; only dots and avatars stay round.
      borderRadius: { none: '0', sm: '0', DEFAULT: '0', md: '0', lg: '0', xl: '0', '2xl': '0', '3xl': '0', full: '9999px' },
    },
  },
  plugins: [],
};

export default config;

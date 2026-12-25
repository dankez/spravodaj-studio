/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: 'var(--sss-canvas)',
        ink: 'var(--sss-ink)',
        sss: {
          50: 'var(--sss-50)',
          100: 'var(--sss-100)',
          600: 'var(--sss-600)',
          700: 'var(--sss-700)',
          800: 'var(--sss-800)',
        },
        // Map warm neutral utilities directly to Stitch Daylight / Dark Editorial tokens
        stone: {
          50: 'var(--s-50)',
          100: 'var(--s-100)',
          200: 'var(--s-200)',
          300: 'var(--s-300)',
          400: 'var(--s-400)',
          500: 'var(--s-500)',
          600: 'var(--s-600)',
          700: 'var(--s-700)',
          800: 'var(--s-800)',
          900: 'var(--s-900)',
        },
      },
    },
  },
  plugins: [],
};

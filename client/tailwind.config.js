/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#f7f5f0',
        ink: '#18181b',
        sss: {
          50: '#f4f6f4',
          100: '#e5ebe6',
          600: '#2f5d3f',
          700: '#244831',
          800: '#1b3725',
        },
      },
    },
  },
  plugins: [],
};

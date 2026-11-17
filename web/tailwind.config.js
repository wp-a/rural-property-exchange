/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        gov: {
          50: '#f0f7ff',
          100: '#e0effe',
          600: '#0b5ed7',
          700: '#084298',
          800: '#052c65',
          900: '#031633',
        },
      },
    },
  },
  plugins: [],
};

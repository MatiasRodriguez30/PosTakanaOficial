/** @type {import('tailwindcss').Config} */
// Identidad Takana: la etiqueta de góndola. Amarillo con tinta = precio y cobrar;
// verde botella = marca, navegación y acciones; el resto, grises con una pizca de verde.
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
        // Precios y totales: angosta y pesada, como la etiqueta de la góndola.
        precio: ['"IBM Plex Sans Condensed"', '"IBM Plex Sans"', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#eef6f1', 100: '#d6e9de', 200: '#aed3bf', 300: '#7fb79b', 400: '#57a07e',
          500: '#2f8060', 600: '#1f6a4d', 700: '#17573f', 800: '#124532', 900: '#0d3426', 950: '#07211a',
        },
        // Reemplaza al gris azulado de Tailwind: las pantallas viejas toman la paleta sin tocarlas.
        slate: {
          50: '#f5f6f3', 100: '#eaece6', 200: '#dadcd4', 300: '#c0c4b9', 400: '#80877b',
          500: '#646b60', 600: '#4f564c', 700: '#383e37', 800: '#232823', 900: '#171b18', 950: '#0e110f',
        },
        etiqueta: { 100: '#fff3c4', 200: '#ffe78a', 300: '#ffd940', 400: '#ffcb14', 500: '#f0b800', 600: '#c99700' },
        tinta: '#171b18',
      },
      boxShadow: { hoja: '0 -2px 0 rgba(0,0,0,.04), 0 24px 60px -12px rgba(14,17,15,.35)' },
      screens: { '3xl': '1800px' },
    },
  },
  plugins: [],
};

import { DEFAULT_PAINT, PAINTS, paintVariables } from './src/theme/paints';

/** The colours come from the chosen paint set (src/theme/paints.ts), through CSS variables. */
const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const from = (name) => Object.fromEntries(steps.map((step) => [step, `rgb(var(--${name}-${step}) / <alpha-value>)`]));
const blue = from('body');
const yellow = from('sign');

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: blue[600], foreground: '#ffffff', ...blue },
        // Older screens name the brand colour "emerald"; it is the lorry blue now.
        emerald: blue,
        blue,
        amber: yellow,
        sign: yellow,
        red: {
          50: '#fdeeed', 100: '#fad6d4', 200: '#f3adaa', 300: '#ec8a86', 400: '#e2524d', 500: '#d63530',
          600: '#c51d1a', 700: '#9f1614', 800: '#7f1210', 900: '#630f0d', 950: '#360706',
        },
        green: {
          50: '#edf7ee', 100: '#d8efd9', 200: '#b2dcb5', 300: '#83c488', 400: '#4fa656', 500: '#38913f',
          600: '#2b7f31', 700: '#226528', 800: '#1c5121', 900: '#163f1a', 950: '#0c2410',
        },
        slate: {
          50: '#f4f5f7', 100: '#e9ebef', 200: '#d6dae0', 300: '#b8bec8', 400: '#6c7480', 500: '#555c68',
          600: '#434a55', 700: '#323842', 800: '#22262e', 900: '#14171c', 950: '#0b0d11',
        },
        ink: '#14171c',
        page: 'rgb(var(--page) / <alpha-value>)',
        trim: 'rgb(var(--trim) / <alpha-value>)',
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        destructive: { DEFAULT: '#c51d1a', foreground: '#ffffff' },
        warning: { DEFAULT: yellow[400], foreground: '#14171c' },
        info: { DEFAULT: blue[600], foreground: '#ffffff' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        stock: { out: '#c51d1a', low: yellow[400], sufficient: '#2b7f31' },
      },
      borderRadius: { sm: '3px', md: '5px', lg: '6px', xl: '7px', '2xl': '9px', '3xl': '12px' },
      boxShadow: {
        sm: 'none',
        md: '0 2px 6px rgb(20 23 28 / .14)',
        lg: '0 4px 14px rgb(20 23 28 / .16)',
        xl: '0 8px 26px rgb(20 23 28 / .2)',
        '2xl': '0 14px 44px rgb(20 23 28 / .28)',
      },
      fontFamily: {
        sans: ['Anek Latin Variable', 'Anek Kannada Variable', 'system-ui', 'sans-serif'],
        display: ['Akaya Kanadaka', 'Anek Kannada Variable', 'system-ui', 'sans-serif'],
      },
      fontSize: { xs: ['0.8438rem', '1.2rem'], sm: ['0.9688rem', '1.42rem'], base: ['1.0625rem', '1.6rem'] },
      fontWeight: { semibold: '560', bold: '620', extrabold: '700', black: '720' },
    },
  },
  plugins: [
    ({ addBase }) => addBase(Object.fromEntries(PAINTS.map((paint) => [
      paint.id === DEFAULT_PAINT ? `:root, [data-paint='${paint.id}']` : `[data-paint='${paint.id}']`,
      paintVariables(paint),
    ]))),
  ],
};

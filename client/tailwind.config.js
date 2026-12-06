/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: {
          50: '#FBFAF7',
          100: '#F6F4EE',
          200: '#EFECE3',
        },
        ink: {
          900: '#172433',
          700: '#2A3B4E',
          500: '#55677A',
          300: '#8FA0B0',
        },
        teal: {
          50: '#EEF6F5',
          100: '#DCEEEB',
          400: '#4FA69C',
          500: '#359187',
          600: '#2A756D',
          700: '#215C56',
        },
        lavender: {
          100: '#F1EDF8',
          300: '#CDBFE6',
          500: '#9B85C4',
        },
        peach: {
          100: '#FCF1E8',
          300: '#F3CFAF',
          500: '#E8A87C',
        },
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(23,36,51,0.05), 0 4px 16px rgba(23,36,51,0.06)',
        lift: '0 2px 4px rgba(23,36,51,0.06), 0 12px 32px rgba(23,36,51,0.10)',
      },
      borderRadius: {
        xl: '1rem',
        '2xl': '1.25rem',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(0.9)', opacity: '0.7' },
          '70%': { transform: 'scale(1.6)', opacity: '0' },
          '100%': { transform: 'scale(1.6)', opacity: '0' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'voice-bounce': {
          '0%, 100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 1.6s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'fade-up': 'fade-up 0.5s ease-out both',
        'voice-bounce': 'voice-bounce 1s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

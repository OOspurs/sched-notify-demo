import type { Config } from 'tailwindcss';

export default {
  content: [
    './src/app/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: { DEFAULT: '#ffffff', alt: '#F8FAFC', hover: '#F1F5F9' },
        border: { DEFAULT: '#E2E8F0', strong: '#CBD5E1' },
        ink: { 1: '#0F172A', 2: '#475569', 3: '#94A3B8' },
        primary: { DEFAULT: '#4F46E5', hover: '#4338CA', bg: '#EEF2FF' },
        scheduled: { DEFAULT: '#3B82F6', bg: '#DBEAFE' },
        completed: { DEFAULT: '#10B981', bg: '#D1FAE5' },
        conflict: { DEFAULT: '#DC2626', bg: '#FEE2E2' },
      },
      fontFamily: {
        display: ['Geist', 'Inter', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
} satisfies Config;

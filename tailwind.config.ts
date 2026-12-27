import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/modules/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        canvas: 'var(--canvas)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        'surface-soft': 'var(--surface-soft)',
        'surface-strong': 'var(--surface-strong)',
        'surface-dark': 'var(--surface-dark)',
        'surface-dark-elevated': 'var(--surface-dark-elevated)',
        border: 'var(--border)',
        hairline: 'var(--hairline)',
        'border-strong': 'var(--border-strong)',
        text: 'var(--text)',
        ink: 'var(--ink)',
        body: 'var(--body)',
        'text-muted': 'var(--text-muted)',
        muted: 'var(--muted)',
        primary: {
          DEFAULT: 'var(--primary)',
          hover: 'var(--primary-hover)',
        },
        'on-primary': 'var(--on-primary)',
        link: {
          DEFAULT: 'var(--link)',
          active: 'var(--link-active)',
        },
        'sig-coral': 'var(--sig-coral)',
        'sig-forest': 'var(--sig-forest)',
        'sig-cream': 'var(--sig-cream)',
        'sig-peach': 'var(--sig-peach)',
        'sig-mint': 'var(--sig-mint)',
        'sig-yellow': 'var(--sig-yellow)',
        'sig-mustard': 'var(--sig-mustard)',
        accent: {
          DEFAULT: 'var(--accent)',
          strong: 'var(--accent-strong)',
        },
        success: 'var(--success)',
        warning: 'var(--warning)',
        danger: 'var(--danger)',
        info: 'var(--info)',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Devanagari', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },
  plugins: [],
};
export default config;

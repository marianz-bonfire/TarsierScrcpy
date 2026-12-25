import { createVuetify } from 'vuetify';
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg';
import 'vuetify/styles';

export default createVuetify({
  theme: {
    defaultTheme: 'system',
    themes: {
      light: {
        dark: false,
        colors: {
          background: '#f3f6f6',
          surface: '#ffffff',
          primary: '#0f766e',
          secondary: '#526a6a',
          accent: '#d97706',
          success: '#15803d',
          warning: '#b45309',
          error: '#c62828',
          info: '#1d6fa5',
        },
      },
      dark: {
        dark: true,
        colors: {
          background: '#0b1214',
          surface: '#131d20',
          'surface-bright': '#eef6f5',
          primary: '#2dd4bf',
          'on-primary': '#04211d',
          secondary: '#93abab',
          accent: '#fbbf24',
          success: '#4ade80',
          warning: '#fbbf24',
          error: '#f87171',
          info: '#60b5e8',
        },
      },
    },
  },
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  defaults: {
    VBtn: { variant: 'flat', rounded: 'lg', class: 'text-none' },
    VCard: { flat: true, rounded: 'lg' },
    VTextField: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
    VSelect: { variant: 'outlined', density: 'compact', hideDetails: 'auto' },
    VSwitch: { color: 'primary', density: 'compact', hideDetails: true, inset: true },
    VCheckbox: { color: 'primary', density: 'compact', hideDetails: true },
    VList: { density: 'compact' },
    VTooltip: { openDelay: 400 },
    VAlert: { variant: 'tonal', density: 'compact' },
  },
});

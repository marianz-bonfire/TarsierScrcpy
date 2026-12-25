import js from '@eslint/js';
import vue from 'eslint-plugin-vue';
import globals from 'globals';

export default [
  { ignores: ['dist', 'coverage', 'node_modules'] },
  js.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      'vue/multi-word-component-names': 'off',
      // Vuetify data tables use slot names such as `item.name`.
      'vue/valid-v-slot': ['error', { allowModifiers: true }],
    },
  },
  {
    files: ['*.config.js', 'bridge/**/*.js', 'helper/**/*.js', 'tests/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
];

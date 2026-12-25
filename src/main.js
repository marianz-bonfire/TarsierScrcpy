import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import './styles/main.css';
import vuetify from './vuetify';

const start = () => createApp(App).use(createPinia()).use(vuetify).mount('#app');

// The build loads styles without blocking the loading screen (see vite.config.js).
const pendingStyles = document.querySelector('link[rel="stylesheet"][media="print"]');
if (pendingStyles) pendingStyles.addEventListener('load', start, { once: true });
else start();

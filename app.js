import { showScreen } from './screens.js';

for (const button of document.querySelectorAll('nav button')) {
  button.addEventListener('click', () => showScreen(button.dataset.tab));
}
showScreen('closet');

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.error('Offline setup failed', err));
}

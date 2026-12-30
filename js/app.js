import { showScreen, showSettings } from './screens.js';

for (const button of document.querySelectorAll('nav button')) {
  button.addEventListener('click', () => showScreen(button.dataset.tab));
}
showScreen('closet');
document.getElementById('settings').addEventListener('click', () => showSettings().catch(console.error));

// Ask the phone not to clear your data when space runs low.
navigator.storage?.persist?.().catch(err => console.error('Persistent storage request failed', err));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.error('Offline setup failed', err));
}

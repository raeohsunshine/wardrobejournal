// Screens: what you see. Text is only ever set with textContent, never innerHTML.
export const screens = {
  closet:  { title: 'Closet',  empty: 'Your closet is empty. Adding items comes in the next stage.' },
  journal: { title: 'Journal', empty: 'No entries yet. The journal comes in stage 5.' },
};

export function showScreen(name) {
  const screen = screens[name];
  document.getElementById('title').textContent = screen.title;
  const message = document.createElement('p');
  message.textContent = screen.empty;
  document.getElementById('screen').replaceChildren(message);
  for (const button of document.querySelectorAll('nav button')) {
    if (button.dataset.tab === name) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

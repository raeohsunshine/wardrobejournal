// Screens: what you see. Text is only ever set with textContent, never innerHTML.
import { addItem, getItem, getItems, getTags } from './data.js';
import { preparePhoto } from './images.js';

let filterTagId = null; // the tag chosen in the closet, or null for all
let visit = 0;          // goes up on every screen change
let photoUrls = [];     // temporary addresses for photos now on screen

// Makes an element. Strings given as children become plain text.
function el(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

function button(text, onClick, className = '') {
  return el('button', { type: 'button', textContent: text, onclick: onClick, className });
}

function photo(blob, alt) {
  const url = URL.createObjectURL(blob);
  photoUrls.push(url);
  return el('img', { src: url, alt });
}

// Starts a new screen. Returns its number, so slow work can tell if you have left.
function startScreen(title, tab) {
  visit += 1;
  photoUrls.forEach(url => URL.revokeObjectURL(url));
  photoUrls = [];
  document.getElementById('title').textContent = title;
  document.getElementById('screen').replaceChildren();
  document.getElementById('screen').scrollTop = 0;
  for (const tabButton of document.querySelectorAll('nav button')) {
    if (tabButton.dataset.tab === tab) tabButton.setAttribute('aria-current', 'page');
    else tabButton.removeAttribute('aria-current');
  }
  return visit;
}

function show(...elements) {
  document.getElementById('screen').replaceChildren(...elements);
}

function showProblem(error) {
  console.error(error);
  show(el('p', { className: 'message', textContent: 'Something went wrong. Close the app and open it again.' }));
}

export function showScreen(name) {
  if (name === 'closet') {
    showCloset().catch(showProblem);
  } else {
    startScreen('Journal', 'journal');
    show(el('p', { className: 'message', textContent: 'No entries yet. The journal comes in stage 5.' }));
  }
}

async function showCloset() {
  const mine = startScreen('Closet', 'closet');
  const tags = await getTags();
  const items = await getItems(filterTagId);
  if (mine !== visit) return;

  const parts = [button('Add item', showAddItem, 'primary')];

  if (tags.length) {
    const choices = [{ id: null, name: 'All' }, ...tags];
    parts.push(el('div', { className: 'chips' }, ...choices.map(tag => {
      const chip = button(tag.name, () => {
        filterTagId = tag.id;
        showCloset().catch(showProblem);
      }, 'chip');
      chip.setAttribute('aria-pressed', String(tag.id === filterTagId));
      return chip;
    })));
  }

  if (items.length) {
    parts.push(el('div', { className: 'grid' }, ...items.map(item =>
      el('button', { type: 'button', className: 'card', onclick: () => showItem(item.id).catch(showProblem) },
        photo(item.thumbnail, ''),
        el('span', { textContent: item.name })))));
  } else {
    parts.push(el('p', { className: 'message', textContent: 'Your closet is empty. Tap “Add item” to start.' }));
  }
  show(...parts);
}

async function showItem(id) {
  const mine = startScreen('Item', 'closet');
  const item = await getItem(id);
  if (mine !== visit) return;
  document.getElementById('title').textContent = item.name;
  show(
    button('Back to closet', () => showScreen('closet')),
    el('div', { className: 'large' }, photo(item.photo, item.name)),
    item.tags.length
      ? el('ul', { className: 'chips' }, ...item.tags.map(t => el('li', { className: 'bubble', textContent: t.name })))
      : el('p', { textContent: 'No tags' }),
  );
}

async function showAddItem() {
  const mine = startScreen('Add item', 'closet');
  const tags = await getTags();
  if (mine !== visit) return;

  let prepared = null; // the shrunk photo, once one is chosen
  let choice = 0;      // so only the latest chosen photo is used

  const nameInput = el('input', { type: 'text', maxLength: 100, autocomplete: 'off' });
  const fileInput = el('input', { type: 'file', accept: 'image/*' });
  const preview = el('div', { className: 'large' });
  const boxes = tags.map(tag => el('input', { type: 'checkbox', value: tag.name }));
  const newTags = el('input', { type: 'text', maxLength: 200, autocomplete: 'off', autocapitalize: 'none' });
  const note = el('p', { className: 'note' });
  note.setAttribute('role', 'status');
  const save = el('button', { type: 'submit', className: 'primary', textContent: 'Save item' });

  fileInput.onchange = async () => {
    const thisChoice = ++choice;
    prepared = null;
    preview.replaceChildren();
    const file = fileInput.files[0];
    if (!file) { note.textContent = ''; return; }
    note.textContent = 'Preparing photo…';
    try {
      const result = await preparePhoto(file);
      if (thisChoice !== choice || mine !== visit) return;
      prepared = result;
      preview.replaceChildren(photo(result.photo, 'Chosen photo'));
      note.textContent = '';
    } catch (error) {
      console.error(error);
      if (thisChoice === choice) note.textContent = 'That photo could not be opened. Try another one.';
    }
  };

  const form = el('form', { noValidate: true },
    el('label', {}, 'Photo', fileInput),
    preview,
    el('label', {}, 'Name', nameInput),
  );
  if (tags.length) {
    form.append(el('fieldset', {}, el('legend', { textContent: 'Tags' }),
      el('div', { className: 'chips' }, ...tags.map((tag, i) =>
        el('label', { className: 'check' }, boxes[i], tag.name)))));
  }
  form.append(
    el('label', {}, 'New tags (separate with commas, such as: top, work)', newTags),
    note,
    save,
    button('Cancel', () => showScreen('closet')),
  );

  form.onsubmit = async event => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (!prepared) { note.textContent = 'Choose a photo first.'; return; }
    if (!name) { note.textContent = 'Give the item a name.'; return; }

    const typed = newTags.value.split(',').map(t => t.trim()).filter(Boolean);
    const ticked = boxes.filter(box => box.checked).map(box => box.value);
    save.disabled = true; // stops a double tap saving twice
    try {
      await addItem({ name, ...prepared, tagNames: [...ticked, ...typed] });
      filterTagId = null;
      if (mine === visit) showScreen('closet');
    } catch (error) {
      console.error(error);
      save.disabled = false;
      note.textContent = 'Could not save. Your phone may be low on space.';
    }
  };

  show(form);
}

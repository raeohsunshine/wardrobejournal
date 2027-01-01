// Screens: what you see. Text is only ever set with textContent, never innerHTML.
import { addItem, getItem, getItems, getTags, getAll, replaceAll } from './data.js';
import { makeBackup, readBackup } from './backup.js';
import { loadPhoto, savePhoto, makeTracer, cropPhoto, rotatePhoto } from './images.js';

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
  let choice = 0;      // goes up on each photo step, so late results are ignored

  const nameInput = el('input', { type: 'text', maxLength: 100, autocomplete: 'off' });
  const fileInput = el('input', { type: 'file', accept: 'image/*' });
  const preview = el('div', { className: 'small' });
  const boxes = tags.map(tag => el('input', { type: 'checkbox', value: tag.name }));
  const newTags = el('input', { type: 'text', maxLength: 200, autocomplete: 'off', autocapitalize: 'none' });
  const note = el('p', { className: 'note' });
  note.setAttribute('role', 'status');
  const save = el('button', { type: 'submit', className: 'primary', textContent: 'Save item' });

  const photoNote = el('p', { className: 'note' });
  photoNote.setAttribute('role', 'status');

  // The photo editor: a page that opens on top of this one.
  const hint = el('p', { className: 'note' });
  hint.setAttribute('role', 'status');
  const stage = el('div', { className: 'large' }); // the photo being edited
  const tools = el('div', { className: 'tools' });
  let original = null;   // the chosen photo, with any rotation
  let cropped = null;    // the crop waiting to be accepted
  let opened = null;     // the photo as it was when the editor opened, for Back
  let rectangle = false; // false: trace a shape, true: drag a box

  const failed = error => {
    console.error(error);
    editor.close();
    photoNote.textContent = 'That photo could not be used. Try another one.';
  };

  // Puts the chosen result on the item form, with a small preview.
  const accept = async result => {
    editor.close();
    const thisChoice = ++choice;
    prepared = null;
    preview.replaceChildren();
    photoNote.textContent = 'Preparing photo…';
    const saved = await savePhoto(result);
    if (thisChoice !== choice || mine !== visit) return;
    prepared = saved;
    note.textContent = '';
    photoNote.textContent = '';
    preview.replaceChildren(photo(saved.photo, 'Photo to be saved'), button('Edit photo', () => trace()));
  };

  const acceptButton = button('Accept', () => accept(cropped ?? original).catch(failed));
  const editor = el('dialog', { className: 'editor' },
    el('div', { className: 'bar' },
      button('Back', () => { // throws away what was done since the editor opened
        original = opened;
        editor.close();
        if (!prepared) preview.replaceChildren(button('Edit photo', () => trace()));
      }),
      acceptButton),
    hint, stage, tools);
  editor.setAttribute('aria-label', 'Edit photo');
  editor.oncancel = event => event.preventDefault(); // only the buttons close it

  // Rotate if needed, then trace around the garment or drag a box.
  const trace = () => {
    if (!editor.open) opened = original;
    cropped = null;
    acceptButton.disabled = original === opened; // on only once something changed
    hint.textContent = rectangle
      ? 'Drag from one corner to the opposite corner, then lift.'
      : 'Draw around the garment with one finger, then lift.';
    stage.replaceChildren(makeTracer(original, points => {
      const result = cropPhoto(original, points, rectangle ? 0 : 0.04);
      if (!result) { hint.textContent = 'That shape was too small. Try a bigger one.'; return; }
      cropped = result;
      acceptButton.disabled = false;
      hint.textContent = 'Happy with it? Tap Accept.';
      stage.replaceChildren();
      result.toBlob(blob => {
        if (cropped === result && blob) stage.replaceChildren(photo(blob, 'Cropped photo'));
      }, 'image/jpeg', 0.8);
      tools.replaceChildren(button('Redo', trace));
    }, rectangle));
    tools.replaceChildren(
      button('Rotate', () => { original = rotatePhoto(original); trace(); }),
      button(rectangle ? 'Trace instead' : 'Rectangle crop', () => { rectangle = !rectangle; trace(); }),
      button('Use without cropping', () => accept(original).catch(failed)),
    );
    if (!editor.open) editor.showModal();
  };

  fileInput.onchange = async () => {
    const thisChoice = ++choice;
    prepared = null;
    preview.replaceChildren();
    photoNote.textContent = '';
    const file = fileInput.files[0];
    if (!file) return;
    photoNote.textContent = 'Opening photo…';
    try {
      const source = await loadPhoto(file);
      if (thisChoice !== choice || mine !== visit) return;
      original = source;
      photoNote.textContent = '';
      trace();
    } catch (error) {
      if (thisChoice === choice) failed(error);
    }
  };

  const form = el('form', { noValidate: true },
    el('label', {}, 'Photo', fileInput),
    photoNote,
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
    editor,
  );

  form.onsubmit = async event => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (!prepared) {
      note.textContent = 'Choose a photo and accept it first.';
      return;
    }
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

export async function showSettings() {
  const mine = startScreen('Settings', null);
  const { items } = await getAll();
  if (mine !== visit) return;

  const count = n => `${n} ${n === 1 ? 'item' : 'items'}`;
  const note = text => {
    const p = el('p', { className: 'note', textContent: text });
    p.setAttribute('role', 'status');
    return p;
  };
  const lastText = () => {
    const saved = localStorage.getItem('lastBackup');
    return saved ? `Last backup: ${new Date(saved).toLocaleString()}` : 'No backup yet.';
  };

  const last = note(lastText());
  const backupNote = note('');
  const ready = el('div');
  const saved = () => {
    localStorage.setItem('lastBackup', new Date().toISOString());
    last.textContent = lastText();
  };

  const create = button('Create backup', async () => {
    create.disabled = true;
    ready.replaceChildren();
    backupNote.textContent = 'Creating backup…';
    try {
      const file = await makeBackup(await getAll());
      const download = () => {
        const url = URL.createObjectURL(file);
        el('a', { href: url, download: file.name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        saved();
      };
      // Sharing needs its own tap, so these buttons appear once the file is ready.
      if (navigator.canShare?.({ files: [file] })) {
        ready.append(button('Save or share file', async () => {
          try {
            await navigator.share({ files: [file] });
            saved();
          } catch (error) {
            if (error.name !== 'AbortError') backupNote.textContent = 'Sharing did not work. Use “Download file”.';
          }
        }, 'primary'));
      }
      ready.append(button('Download file', download));
      backupNote.textContent = `${file.name} is ready. Now save it.`;
    } catch (error) {
      console.error(error);
      backupNote.textContent = 'Could not create the backup.';
    }
    create.disabled = false;
  }, 'primary');

  const restoreNote = note('');
  const confirmBox = el('div');
  const picker = el('input', { type: 'file', accept: '.zip,application/zip' });
  picker.onchange = async () => {
    const file = picker.files[0];
    confirmBox.replaceChildren();
    if (!file) return;
    picker.disabled = true;
    restoreNote.textContent = 'Checking file…';
    try {
      const backup = await readBackup(file);
      const current = (await getAll()).items.length;
      const replace = button('Replace everything', async () => {
        replace.disabled = cancel.disabled = picker.disabled = true;
        try {
          await replaceAll(backup);
          filterTagId = null;
          if (mine === visit) showScreen('closet');
        } catch (error) {
          console.error(error);
          restoreNote.textContent = 'Restore failed. Your closet has not changed.';
          confirmBox.replaceChildren();
          picker.disabled = false;
        }
      });
      const cancel = button('Cancel', () => showSettings().catch(showProblem));
      restoreNote.textContent = `This backup from ${backup.created.toLocaleString()} has ${count(backup.items.length)}. `
        + `It will replace the ${count(current)} on this phone. This cannot be undone.`;
      confirmBox.append(replace, cancel);
    } catch (error) {
      console.error(error);
      restoreNote.textContent = 'This file cannot be restored. It is damaged or not a Wardrobe backup. Nothing was changed.';
    }
    picker.disabled = false;
  };

  show(
    el('h2', { textContent: 'Back up' }),
    el('p', { textContent: `${count(items.length)} on this phone.` }),
    last, create, backupNote, ready,
    el('h2', { textContent: 'Restore' }),
    el('label', {}, 'Choose a backup file', picker),
    restoreNote, confirmBox,
    button('Back to closet', () => showScreen('closet')),
  );
}

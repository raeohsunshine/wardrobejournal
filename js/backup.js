// Backup files: making the zip, and checking one before it is restored. Uses JSZip.
const FORMAT = 1;
const MAX_BYTES = 500 * 1024 * 1024;

export async function makeBackup({ items, tags, itemTags }) {
  const zip = new window.JSZip();
  const list = [];
  for (const { photo, thumbnail, ...details } of items) {
    zip.file(`photos/${details.id}.jpg`, await photo.arrayBuffer());
    zip.file(`thumbnails/${details.id}.jpg`, await thumbnail.arrayBuffer());
    list.push(details);
  }
  zip.file('backup.json', JSON.stringify({
    app: 'wardrobe', format: FORMAT, created: new Date().toISOString(),
    items: list, tags, itemTags,
  }));
  // Photos are already compressed, so the zip just stores them.
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const day = new Date().toLocaleDateString('sv'); // looks like 2026-12-30
  return new File([blob], `wardrobe-backup-${day}.zip`, { type: 'application/zip' });
}

function check(ok, problem) {
  if (!ok) throw new Error(problem);
}

const isId = value => Number.isSafeInteger(value) && value > 0;
const isText = value => typeof value === 'string' && value.length > 0 && value.length <= 1000;

// Reads and checks the whole file. Throws if anything is wrong. Changes nothing.
export async function readBackup(file) {
  check(file.size <= MAX_BYTES, 'The file is too large.');
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer(), { checkCRC32: true });
  const listing = zip.file('backup.json');
  check(listing, 'This is not a Wardrobe backup.');
  const data = JSON.parse(await listing.async('string'));
  check(data?.app === 'wardrobe', 'This is not a Wardrobe backup.');
  check(data.format === FORMAT, 'This backup is from a different version of the app.');
  check([data.items, data.tags, data.itemTags].every(Array.isArray), 'The list is incomplete.');

  const tagIds = new Set();
  const tags = data.tags.map(tag => {
    check(isId(tag?.id) && !tagIds.has(tag.id) && isText(tag.name), 'A tag is damaged.');
    tagIds.add(tag.id);
    return { id: tag.id, name: tag.name };
  });

  const itemIds = new Set();
  const items = [];
  for (const item of data.items) {
    check(isId(item?.id) && !itemIds.has(item.id) && isText(item.name)
      && isText(item.dateAdded) && typeof item.archived === 'boolean', 'An item is damaged.');
    itemIds.add(item.id);
    items.push({
      id: item.id, name: item.name, dateAdded: item.dateAdded, archived: item.archived,
      photo: await readPhoto(zip, `photos/${item.id}.jpg`),
      thumbnail: await readPhoto(zip, `thumbnails/${item.id}.jpg`),
    });
  }

  const seen = new Set();
  const itemTags = data.itemTags.map(link => {
    const key = `${link?.itemId}-${link?.tagId}`;
    check(itemIds.has(link?.itemId) && tagIds.has(link?.tagId) && !seen.has(key), 'A tag link is damaged.');
    seen.add(key);
    return { itemId: link.itemId, tagId: link.tagId };
  });

  return { created: new Date(data.created), items, tags, itemTags };
}

async function readPhoto(zip, path) {
  const entry = zip.file(path);
  check(entry, 'A photo is missing.');
  const photo = new Blob([await entry.async('arraybuffer')], { type: 'image/jpeg' });
  const url = URL.createObjectURL(photo);
  try {
    const image = new Image();
    image.src = url;
    await image.decode(); // fails if this is not a readable picture
  } finally {
    URL.revokeObjectURL(url);
  }
  return photo;
}

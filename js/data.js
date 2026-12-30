// Data: all database queries live here. Uses Dexie, loaded in index.html.
const db = new window.Dexie('wardrobe');

// To change the tables later, add db.version(2) below. Never edit version 1,
// or items already on your phone may be lost.
db.version(1).stores({
  items: '++id',
  tags: '++id, name',
  item_tags: '[itemId+tagId], itemId, tagId',
});

// Saves the item and its tags together: either everything is saved or nothing.
export function addItem({ name, photo, thumbnail, tagNames }) {
  return db.transaction('rw', db.items, db.tags, db.item_tags, async () => {
    const itemId = await db.items.add({
      name, photo, thumbnail, dateAdded: new Date().toISOString(), archived: false,
    });
    for (const tagName of tagNames) {
      const existing = await db.tags.where('name').equalsIgnoreCase(tagName).first();
      const tagId = existing ? existing.id : await db.tags.add({ name: tagName });
      await db.item_tags.put({ itemId, tagId });
    }
    return itemId;
  });
}

export async function getTags() {
  const tags = await db.tags.toArray();
  return tags.sort((a, b) => a.name.localeCompare(b.name));
}

// Newest first. Give a tagId to get only the items with that tag.
export async function getItems(tagId = null) {
  let items;
  if (tagId === null) {
    items = await db.items.toArray();
  } else {
    const links = await db.item_tags.where('tagId').equals(tagId).toArray();
    items = await db.items.bulkGet(links.map(link => link.itemId));
  }
  return items.filter(item => item && !item.archived).sort((a, b) => b.id - a.id);
}

export async function getItem(id) {
  const item = await db.items.get(id);
  const links = await db.item_tags.where('itemId').equals(id).toArray();
  const tags = await db.tags.bulkGet(links.map(link => link.tagId));
  return { ...item, tags: tags.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)) };
}

// Everything, for a backup. When stage 5 adds journal tables, add them here,
// in replaceAll, and in backup.js.
export function getAll() {
  return db.transaction('r', db.items, db.tags, db.item_tags, async () => ({
    items: await db.items.toArray(),
    tags: await db.tags.toArray(),
    itemTags: await db.item_tags.toArray(),
  }));
}

// Swaps in a checked backup. If any step fails, your current data stays as it was.
export function replaceAll({ items, tags, itemTags }) {
  return db.transaction('rw', db.items, db.tags, db.item_tags, async () => {
    await Promise.all([db.items.clear(), db.tags.clear(), db.item_tags.clear()]);
    await db.items.bulkAdd(items);
    await db.tags.bulkAdd(tags);
    await db.item_tags.bulkAdd(itemTags);
  });
}

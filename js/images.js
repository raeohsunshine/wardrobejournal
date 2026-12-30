// Images: shrinking and saving photos. Cropping comes in stage 4.

// Turns a chosen photo into a full-size copy and a small thumbnail, both JPEG.
export async function preparePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return {
      photo: await shrink(image, 1200),
      thumbnail: await shrink(image, 300),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function shrink(image, longestSide) {
  const scale = Math.min(1, longestSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // see-through areas become white, not black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('Could not save the photo')),
    'image/jpeg', 0.8));
}

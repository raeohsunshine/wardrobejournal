// Images: shrinking, tracing, cropping and saving photos.

// Opens a chosen photo as a canvas, at most 1200 pixels on the longest side.
export async function loadPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return shrink(image, image.naturalWidth, image.naturalHeight, 1200);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Turns a canvas into the two JPEGs that are stored: the photo and a thumbnail.
export async function savePhoto(canvas) {
  return {
    photo: await toJpeg(canvas),
    thumbnail: await toJpeg(shrink(canvas, canvas.width, canvas.height, 300)),
  };
}

// Makes a canvas you can draw on with one finger. When you lift it,
// onDone gets the points of the shape, in photo pixels.
// With rectangle set, dragging from one corner to the other draws a box instead.
export function makeTracer(source, onDone, rectangle = false) {
  const canvas = newCanvas(source.width, source.height);
  canvas.className = 'tracer';
  canvas.setAttribute('aria-label', 'Your photo. Trace around the garment.');
  const context = canvas.getContext('2d');
  let points = [];
  let finger = null; // the finger that is drawing; others are ignored
  let start = null;  // first corner of a rectangle

  const draw = () => {
    context.drawImage(source, 0, 0);
    if (points.length < 2) return;
    const pixel = canvas.width / canvas.getBoundingClientRect().width;
    context.beginPath();
    points.forEach(p => context.lineTo(p.x, p.y));
    if (rectangle) context.closePath();
    context.lineJoin = context.lineCap = 'round';
    // A dark edge under a white line shows up on any photo.
    for (const [color, width] of [['#000', 5], ['#fff', 2.5]]) {
      context.strokeStyle = color;
      context.lineWidth = width * pixel;
      context.stroke();
    }
  };

  const addPoint = event => {
    const box = canvas.getBoundingClientRect();
    const clamp = (value, max) => Math.min(max, Math.max(0, value));
    const point = {
      x: clamp((event.clientX - box.left) * canvas.width / box.width, canvas.width),
      y: clamp((event.clientY - box.top) * canvas.height / box.height, canvas.height),
    };
    if (!rectangle) {
      points.push(point);
    } else {
      start ??= point;
      points = [start, { x: point.x, y: start.y }, point, { x: start.x, y: point.y }];
    }
    draw();
  };

  canvas.onpointerdown = event => {
    if (finger !== null) return;
    finger = event.pointerId;
    canvas.setPointerCapture(finger);
    points = [];
    start = null;
    addPoint(event);
  };
  canvas.onpointermove = event => {
    if (event.pointerId === finger) addPoint(event);
  };
  canvas.onpointerup = event => {
    if (event.pointerId !== finger) return;
    finger = null;
    onDone(points);
    points = [];
    draw();
  };
  // The phone interrupted the drawing (for example a notification): start over.
  canvas.onpointercancel = event => {
    if (event.pointerId !== finger) return;
    finger = null;
    points = [];
    draw();
  };

  draw();
  return canvas;
}

// Keeps only what is inside the shape, on white, trimmed with a small margin.
// Returns null if the shape is too small to be a garment.
export function cropPhoto(source, points, marginShare = 0.04) {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;

  let area = 0;
  points.forEach((p, i) => {
    const next = points[(i + 1) % points.length];
    area += p.x * next.y - next.x * p.y;
  });
  if (Math.abs(area / 2) < source.width * source.height * 0.01) return null;

  const margin = Math.round(Math.max(width, height) * marginShare);
  const canvas = newCanvas(Math.round(width) + 2 * margin, Math.round(height) + 2 * margin);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.translate(margin - left, margin - top);
  context.beginPath();
  points.forEach(p => context.lineTo(p.x, p.y));
  context.closePath();
  context.clip();
  context.drawImage(source, 0, 0);
  return canvas;
}

// Turns the photo a quarter turn to the right.
export function rotatePhoto(source) {
  const canvas = newCanvas(source.height, source.width);
  const context = canvas.getContext('2d');
  context.translate(canvas.width, 0);
  context.rotate(Math.PI / 2);
  context.drawImage(source, 0, 0);
  return canvas;
}

function newCanvas(width, height) {
  return Object.assign(document.createElement('canvas'), { width, height });
}

function shrink(image, width, height, longestSide) {
  const scale = Math.min(1, longestSide / Math.max(width, height));
  const canvas = newCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // see-through areas become white, not black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function toJpeg(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('Could not save the photo')),
    'image/jpeg', 0.8));
}

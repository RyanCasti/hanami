// Photos for food places. A picked photo is shrunk on the phone, saved to the data repo as photos/<name>.jpg,
// and shown from a cache on this device, so it isn't downloaded again on every visit. A photo can also be a
// plain https:// image link.
import { PHOTO_PATH } from './store.js';
import { safeUrl } from './safe.js';

export const PHOTO_CACHE = 'hanami-photos';
const MAX_SIDE = 1000;
const QUALITY = 0.82;
const srcs = new Map(); // photo path -> Promise of a blob: URL (or null)

// 'link' for an https:// image, 'file' for a photo saved in the data repo, else null.
export const photoKind = (value) => {
  if (safeUrl(value)) return 'link';
  return typeof value === 'string' && PHOTO_PATH.test(value) ? 'file' : null;
};

const openCache = async () => {
  try {
    return (await globalThis.caches?.open(PHOTO_CACHE)) ?? null;
  } catch {
    return null;
  }
};
const cacheKey = (path) => new URL(`./__photos/${path}`, globalThis.location.href).href;

const load = async (getStore, path) => {
  const cache = await openCache();
  const hit = await cache?.match(cacheKey(path)).catch(() => null);
  if (hit) return URL.createObjectURL(await hit.blob());
  const store = getStore();
  if (!store?.readFile) return null;
  const blob = await store.readFile(path);
  await cache?.put(cacheKey(path), new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } })).catch(() => {});
  return URL.createObjectURL(blob);
};

// What an <img> shows for a photo value: the link itself, or a blob: URL for a saved photo. null if none.
export const photoSrc = (getStore, value) => {
  const kind = photoKind(value);
  if (kind === 'link') return Promise.resolve(safeUrl(value));
  if (kind !== 'file') return Promise.resolve(null);
  if (!srcs.has(value)) {
    srcs.set(value, load(getStore, value).catch(() => {
      srcs.delete(value); // try again next time
      return null;
    }));
  }
  return srcs.get(value);
};

const readImage = (file) => new Promise((resolve, reject) => {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("That photo couldn't be read"));
  img.src = url;
});

// Shrinks a picked photo to at most 1000px on its long side, as a JPEG of about 100–200 KB.
export const shrinkPhoto = async (file) => {
  const img = await readImage(file);
  const w = img.naturalWidth;
  const hgt = img.naturalHeight;
  if (!w || !hgt) throw new Error("That photo couldn't be read");
  const scale = Math.min(1, MAX_SIDE / Math.max(w, hgt));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(hgt * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(img.src);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  if (!blob) throw new Error("That photo couldn't be read");
  return blob;
};

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = () => reject(new Error("That photo couldn't be read"));
  r.readAsDataURL(blob);
});

export const photoPath = (ideaId, now = Date.now()) => `photos/${String(ideaId).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'food'}-${now.toString(36)}.jpg`;

// Saves the photo to the data repo and returns its path, for the place's `photo` field.
export const uploadPhoto = async (store, ideaId, blob, message) => {
  const path = photoPath(ideaId);
  await store.putFile(path, await toBase64(blob), message);
  const cache = await openCache();
  await cache?.put(cacheKey(path), new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } })).catch(() => {});
  srcs.set(path, Promise.resolve(URL.createObjectURL(blob)));
  return path;
};

export const forgetPhotos = async () => {
  srcs.clear();
  try {
    await globalThis.caches?.delete(PHOTO_CACHE);
  } catch {
    /* nothing cached */
  }
};

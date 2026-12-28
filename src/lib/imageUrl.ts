// Remote pictures at the size of the screen, in a modern format, and a tiny version for the wait.
// Only for hosts that resize pictures (Unsplash, Cloudinary): the others are returned as they are.
const isWeb = typeof document !== 'undefined';

const isUnsplash = (uri: string) => uri.startsWith('https://images.unsplash.com/');
const isCloudinary = (uri: string) => uri.startsWith('https://res.cloudinary.com/') && uri.includes('/image/upload/');

// Few steps: neighbouring sizes share one file, already in the cache.
const STEPS = [320, 480, 640, 800, 1080];

export function sizedImage(uri: string, displayWidth: number, pixelRatio = 1): string {
  if (!isUnsplash(uri)) return uri;
  // Above 2 the eye sees no difference on a photo, the data plan does.
  const wanted = displayWidth * Math.min(pixelRatio, 2);
  const url = new URL(uri);
  const width = STEPS.find((step) => step >= wanted) ?? STEPS[STEPS.length - 1];
  // Browsers announce AVIF and WebP themselves; phones do not, so WebP is named.
  const format = isWeb ? 'auto=format' : 'fm=webp';
  return `${url.origin}${url.pathname}?w=${width}&${format}&fit=crop&q=70`;
}

/** About 3 KB, blurred on screen; null when the host cannot make one. */
export function tinyImage(uri: string): string | null {
  if (isUnsplash(uri)) return `${uri.split('?')[0]}?w=24&fm=webp&q=20`;
  // Only our own reduced versions (`w_480` in the first step): the rest of the address may hold anything.
  if (isCloudinary(uri) && /\/image\/upload\/[^/]*\bw_\d+/.test(uri)) return uri.replace(/(\/image\/upload\/[^/]*\bw_)\d+/, (_all, start: string) => `${start}24`);
  return null;
}

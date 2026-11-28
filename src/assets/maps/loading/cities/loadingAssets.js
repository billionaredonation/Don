// Loading art lives alongside this registry: <city-id>/1.webp and 2.webp.
// Vite resolves these URLs for the deployed base (e.g. /Don/).
const IMAGES = import.meta.glob('./*/{1,2}.{png,webp,avif,jpg,jpeg,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
});

const EXTENSIONS = ['webp', 'avif', 'svg', 'png', 'jpg', 'jpeg'];

function findImage(city, number) {
  const base = `${city}/${number}`;
  for (const ext of EXTENSIONS) {
    const found = IMAGES[`./${base}.${ext}`];
    if (found) return found;
  }
  return null;
}

export function getDefaultLoadingImages() {
  return [1, 2].map(number => findImage('default', number)).filter(Boolean);
}

export function getCityLoadingImages(cityId) {
  const city = String(cityId || '').trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(city)) return [];
  return [1, 2].map(number => findImage(city, number)).filter(Boolean);
}


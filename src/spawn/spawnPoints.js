export const CITY_SPAWN_POINTS = {
  zaporizhzhia: [
    { x: 48, y: 52, type: 'center' },
    { x: 43, y: 47, type: 'station' },
    { x: 56, y: 58, type: 'district' },
  ],

  kyiv: [
    { x: 50, y: 50, type: 'center' },
    { x: 45, y: 55, type: 'station' },
    { x: 58, y: 46, type: 'district' },
  ],

  odesa: [
    { x: 52, y: 54, type: 'center' },
    { x: 47, y: 49, type: 'port' },
    { x: 60, y: 58, type: 'district' },
  ],

  kharkiv: [
    { x: 50, y: 50, type: 'center' },
    { x: 44, y: 52, type: 'station' },
    { x: 57, y: 45, type: 'district' },
  ],

  dnipro: [
    { x: 50, y: 52, type: 'center' },
    { x: 45, y: 48, type: 'station' },
    { x: 58, y: 57, type: 'district' },
  ],
};

// City-specific replacements for water or boundary points on the current maps.
const DEFAULT_SPAWNS = [
  { x: 50, y: 50, type: 'center' },
  { x: 46, y: 54, type: 'default' },
  { x: 55, y: 48, type: 'default' },
];

const customSpawns = {
  lutsk: [[52.02,41.47],[44.31,50.11],[55,48]],
  ternopil: [[50,50],[46,54],[52.75,46.5]],
  mykolaiv: [[48.5,51.25],[46,54],[55,48]],
  sumy: [[48.75,50],[46,54],[55,48]],
  chernivtsi: [[50.75,52.25],[46,54],[55,48]],
};
for (const [cityId, points] of Object.entries(customSpawns)) {
  CITY_SPAWN_POINTS[cityId] = points.map(([x, y], i) => ({x, y, type: DEFAULT_SPAWNS[i].type}));
}

export function getSpawnPoints(cityId) {
  return CITY_SPAWN_POINTS[cityId] || DEFAULT_SPAWNS;
}

export function getRandomSpawnPoint(cityId) {
  const points = getSpawnPoints(cityId);
  return points[Math.floor(Math.random() * points.length)];
}

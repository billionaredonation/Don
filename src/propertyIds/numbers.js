// IDs are global per property type. Never derive them from positions, names or UUID suffixes.
let objects = new Map(), aliases = new Map(), numbers = new Map();
let client, pending, loaded = false;
const retired = new Set();
const trim = value => String(value ?? '').trim();
const invalid = () => new Error('Объект изменился или ID не найден. Открой карточку заново.');
export function initNumbers(db) { client = db; }
export function indexNumbers(rows) {
  if (!Array.isArray(rows)) throw invalid();
  const byId = new Map(), byAlias = new Map(), byNumber = new Map();
  for (const row of rows) {
    const key = row.kind + ':' + row.number;
    if (!row.id || !row.revision || !['house','business'].includes(row.kind) ||
        !Number.isSafeInteger(row.number) || row.number < 1 || byNumber.has(key) || byId.has(row.id)) throw invalid();
    byId.set(row.id, row);
    byNumber.set(key, row);
    for (const alias of new Set((row.aliases || []).map(trim).filter(Boolean))) {
      byAlias.set(alias, byAlias.has(alias) ? null : row);
    }
  }
  for (const key of [...objects.keys(),...aliases.keys()]) if (!byId.has(key) && !byAlias.has(key)) retired.add(key);
  objects = byId; aliases = byAlias; numbers = byNumber; loaded = true;
}
export async function refreshNumbers(force = false) {
  if (pending) {
    if (!force) return pending;
    await pending;
    if (pending) return pending;
  }
  if (loaded && !force) return;
  pending = (async () => {
    const { data,error } = await client.rpc('mn_property_index');
    if (error) throw error;
    indexNumbers(data);
  })().finally(() => { pending = null; });
  return pending;
}
export function lookup(value, kind) {
  const keys = typeof value === 'object' && value
    ? [value.id, value.mapObjectId, value.objectId, value.payload?.mapObjectId, value.payload?.objectId,
       value.payload?.houseId, value.payload?.businessId]
    : [value];
  for (const key of keys.map(trim)) {
    const row = objects.get(key) || aliases.get(key);
    if (row && (!kind || row.kind === kind)) return row;
  }
}
export function propertyNo(value, kind, fallback = '—') {
  return String(lookup(value,kind)?.number ?? fallback);
}
export function propertyLabel(value, fallback = '—') {
  const row = lookup(value);
  return row ? (row.kind === 'house' ? 'Дом' : 'Бизнес') + ' ID ' + row.number : fallback;
}
export function enteredNumber(kind, value, city) {
  const id = trim(value);
  if (!/^[1-9]\d*$/.test(id)) throw invalid();
  const found = numbers.get(kind + ':' + id);
  if (!found || (city && found.city !== String(city))) throw invalid();
  return found.id;
}
export function farmKey(value, city) {
  try { return enteredNumber('business',value,city); } catch { return ''; }
}
export function kindControl(kind = '') {
  return `<select data-mn-kind required aria-label="Тип объекта">
    <option value="" ${!kind?'selected':''} disabled>Дом / Бизнес</option>
    <option value="house" ${kind==='house'?'selected':''}>Дом</option>
    <option value="business" ${kind==='business'?'selected':''}>Бизнес</option>
  </select>`;
}
export function enteredConsumer(root, value, city) {
  const kind = root.querySelector('[data-mn-kind]')?.value;
  if (!kind) throw new Error('Выбери дом или бизнес.');
  return enteredNumber(kind,value,city);
}
export function reference(value, kind) {
  const row = lookup(value,kind);
  if (!row) {
    if (retired.has(trim(value)) || aliases.has(trim(value)) || objects.has(trim(value))) throw invalid();
    return null;
  }
  return { mnProperty: {kind:row.kind,number:row.number,revision:row.revision} };
}

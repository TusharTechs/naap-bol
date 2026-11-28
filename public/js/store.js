// Local-first order book: customers, measurement sets (orders), shop profile, settings.
// Everything lives on the tailor's phone. Versioned so older data upgrades cleanly.

const STORE_KEY = 'naapbol.v1';
const SCHEMA = 2;

const DEFAULTS = {
  schema: SCHEMA,
  consent: false,
  onboarded: false,
  nextOrderNo: 1,
  shop: { name: '', tailor: '', phone: '' },
  customers: [],
  settings: { lang: 'hi-IN', echo: true, beep: true, engine: 'browser', voice: 'auto', guided: true },
};

function migrate(data) {
  const s = { ...structuredClone(DEFAULTS), ...data };
  s.settings = { ...DEFAULTS.settings, ...(data.settings || {}) };
  s.shop = { ...DEFAULTS.shop, ...(data.shop || {}) };
  // schema 1 -> 2: order numbers and due dates on every saved set
  for (const c of s.customers) {
    for (const set of c.sets || []) {
      if (!set.orderNo) set.orderNo = s.nextOrderNo++;
      if (set.delivery && !set.dueDate) set.dueDate = dueDateFrom(set.delivery, new Date(set.date));
    }
  }
  s.schema = SCHEMA;
  return s;
}

export function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch { /* private mode or blocked storage: start fresh */ }
  return structuredClone(DEFAULTS);
}

export function saveStore(store) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function freshStore(keep = {}) {
  return { ...structuredClone(DEFAULTS), ...keep };
}

export const uid = () => Math.random().toString(36).slice(2, 10);

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Turn a spoken delivery day into a calendar date (next occurrence of that weekday). */
export function dueDateFrom(day, from = new Date()) {
  if (!day) return null;
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  if (day === 'Tomorrow') d.setDate(d.getDate() + 1);
  else if (day === 'Day after tomorrow') d.setDate(d.getDate() + 2);
  else {
    const target = WEEKDAYS.indexOf(day);
    if (target < 0) return null;
    let add = (target - d.getDay() + 7) % 7;
    if (add === 0) add = 7; // "shukravar" said on a Friday means next Friday
    d.setDate(d.getDate() + add);
  }
  return d.toISOString();
}

const dayStart = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
};

export function formatOrderNo(n) {
  return `NB-${String(n).padStart(4, '0')}`;
}

/** Every order across customers, newest first. */
export function allOrders(store) {
  const out = [];
  for (const c of store.customers) for (const s of c.sets || []) if (!s.imported) out.push({ customer: c, set: s });
  return out.sort((a, b) => new Date(b.set.date) - new Date(a.set.date));
}

/** Real statistics from this phone's data only. Nothing is invented. */
export function computeStats(store, now = new Date()) {
  const orders = allOrders(store);
  const today = dayStart(now);
  const weekAgo = today - 6 * 86400000;
  let handsFree = 0;
  let taps = 0;
  let seconds = 0;
  let timed = 0;
  for (const { set } of orders) {
    if (!set.stats) continue;
    handsFree += set.stats.handsFree || 0;
    taps += set.stats.taps || 0;
    if (set.stats.seconds > 0) {
      seconds += set.stats.seconds;
      timed += 1;
    }
  }
  const pending = orders.filter(({ set }) => set.dueDate && !set.delivered);
  return {
    customers: store.customers.length,
    orders: orders.length,
    ordersThisWeek: orders.filter(({ set }) => dayStart(set.date) >= weekAgo).length,
    dueToday: pending.filter(({ set }) => dayStart(set.dueDate) === today),
    overdue: pending.filter(({ set }) => dayStart(set.dueDate) < today),
    upcoming: pending.filter(({ set }) => dayStart(set.dueDate) > today)
      .sort((a, b) => new Date(a.set.dueDate) - new Date(b.set.dueDate)),
    handsFreeShare: handsFree + taps > 0 ? handsFree / (handsFree + taps) : null,
    avgSeconds: timed > 0 ? Math.round(seconds / timed) : null,
  };
}

/** One field's values across a customer's visits (for the change sparkline). */
export function fieldHistory(customer, field) {
  return (customer.sets || []).filter((s) => typeof s.values[field] === 'number')
    .map((s) => ({ date: s.date, value: s.values[field] }));
}

export function exportBackup(store) {
  return JSON.stringify({ app: 'naap-bol', exportedAt: new Date().toISOString(), data: store }, null, 2);
}

export function importBackup(text) {
  const parsed = JSON.parse(text);
  if (!parsed || parsed.app !== 'naap-bol' || !parsed.data || !Array.isArray(parsed.data.customers)) {
    throw new Error('Not a Naap Bol backup file');
  }
  return migrate(parsed.data);
}

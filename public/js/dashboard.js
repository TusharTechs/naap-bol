// Order book home: greeting, real statistics from this phone, deliveries due, customers.
import { GARMENTS } from '../shared/fields.js';
import { formatInches } from '../shared/numbers.js';
import { computeStats, fieldHistory, formatOrderNo } from './store.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AVATAR = ['#2b3a67', '#7a2e1d', '#1f7a4d', '#8a5a00', '#5b3a8c', '#0e6b74'];

function avatarColor(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length];
}
const initials = (name) => [...name.trim()][0]?.toUpperCase() || '?';

function greetingWord(now) {
  const h = now.getHours();
  if (h < 12) return 'सुप्रभात';
  if (h < 17) return 'नमस्ते';
  return 'शुभ संध्या';
}

function sparkline(points) {
  if (points.length < 2) return '';
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const xy = vals.map((v, i) => [2 + (i * 60) / (vals.length - 1), 19 - ((v - min) / span) * 16]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [lx, ly] = xy[xy.length - 1];
  return `<svg class="spark" viewBox="0 0 64 22" aria-label="waist over visits"><path d="${d}"/><circle cx="${lx}" cy="${ly}" r="2.4"/></svg>`;
}

const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

export function renderHome(store, { onOpen, onDelivered, query = '' }) {
  const now = new Date();
  $('todayLabel').textContent = now.toLocaleDateString('hi-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  $('greeting').textContent = `${greetingWord(now)}${store.shop.tailor ? `, ${store.shop.tailor}` : ''} 🙏`;

  const st = computeStats(store, now);
  const hf = st.handsFreeShare === null ? '–' : `${Math.round(st.handsFreeShare * 100)}%`;
  const avg = st.avgSeconds === null ? '' : `avg ${Math.floor(st.avgSeconds / 60)}m ${st.avgSeconds % 60}s per order`;
  $('stats').innerHTML = `
    <div class="stat"><div class="k">ग्राहक · Customers</div><div class="v">${st.customers}</div><div class="s">${st.orders} orders in total</div></div>
    <div class="stat"><div class="k">इस हफ़्ते · This week</div><div class="v">${st.ordersThisWeek}</div><div class="s">orders measured</div></div>
    <div class="stat ${st.dueToday.length + st.overdue.length ? 'alert' : ''}"><div class="k">आज देना · Due today</div><div class="v">${st.dueToday.length}</div><div class="s">${st.overdue.length ? `${st.overdue.length} overdue` : 'nothing overdue'}</div></div>
    <div class="stat"><div class="k">बिना हाथ · Hands-free</div><div class="v">${hf}</div><div class="s">${avg || 'of values entered by voice'}</div></div>`;

  // deliveries
  const due = [...st.overdue.map((o) => ({ ...o, kind: 'late' })), ...st.dueToday.map((o) => ({ ...o, kind: 'today' })),
    ...st.upcoming.slice(0, 6).map((o) => ({ ...o, kind: 'soon' }))];
  const dueList = $('dueList');
  dueList.innerHTML = due.length ? '' : '<li class="empty-state">No deliveries scheduled. Say “delivery shukravar” while measuring.</li>';
  for (const { customer, set, kind } of due) {
    const li = document.createElement('li');
    const tag = kind === 'late' ? '<span class="tag late">Overdue</span>' : kind === 'today' ? '<span class="tag today">Today</span>' : `<span class="tag">${fmtDay(set.dueDate)}</span>`;
    li.innerHTML = `<div class="row-card" role="group">
      <span class="avatar" style="background:${avatarColor(customer.name)}">${esc(initials(customer.name))}</span>
      <span class="row-main"><b>${esc(customer.name)}</b><span class="row-sub">${GARMENTS[set.garment].hi} · ${formatOrderNo(set.orderNo)}</span></span>
      <span class="row-end">${tag}<br><button class="btn ghost small" data-done>✓ Delivered</button></span></div>`;
    li.querySelector('[data-done]').addEventListener('click', (e) => { e.stopPropagation(); onDelivered(customer, set); });
    li.querySelector('.row-card').addEventListener('click', () => onOpen(customer));
    dueList.appendChild(li);
  }

  // customers
  const q = query.trim().toLowerCase();
  const list = $('customerList');
  const customers = store.customers.filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').includes(q));
  list.innerHTML = customers.length ? '' : `<li class="empty-state">${q ? 'No match.' : 'No customers yet. Press the mic and say “naya customer” with a name.'}</li>`;
  for (const c of customers) {
    const last = c.sets[c.sets.length - 1];
    const waist = fieldHistory(c, 'waist');
    const li = document.createElement('li');
    li.innerHTML = `<button class="row-card">
      <span class="avatar" style="background:${avatarColor(c.name)}">${esc(initials(c.name))}</span>
      <span class="row-main"><b>${esc(c.name)}</b><span class="row-sub">${GARMENTS[c.garment].hi} · ${c.sets.length} visit${c.sets.length === 1 ? '' : 's'}${waist.length ? ` · कमर ${formatInches(waist[waist.length - 1].value)}″` : ''}</span></span>
      <span class="row-end">${sparkline(waist)}${last ? fmtDay(last.date) : '<span class="tag">new</span>'}</span></button>`;
    li.querySelector('button').addEventListener('click', () => onOpen(c));
    list.appendChild(li);
  }
}

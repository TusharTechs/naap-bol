// The customer's measurement slip: a shareable image plus plain text for WhatsApp.
import { FIELDS, GARMENTS } from '../shared/fields.js';
import { formatInches } from '../shared/numbers.js';
import { formatOrderNo } from './store.js';

const FONT = '"Mukta", "Noto Sans Devanagari", system-ui, sans-serif';
const DISPLAY = '"Baloo 2", "Mukta", system-ui, sans-serif';
const C = { maroon: '#7a2e1d', turmeric: '#e8a317', ink: '#241a14', muted: '#7a6d64', line: '#eadfd3', paper: '#fffaf3', ok: '#1f7a4d' };

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '–');

function tapeBorder(ctx, w, y) {
  ctx.fillStyle = C.turmeric;
  ctx.fillRect(0, y, w, 18);
  ctx.strokeStyle = C.maroon;
  ctx.lineWidth = 2;
  for (let x = 8, i = 0; x < w; x += 12, i += 1) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + (i % 5 === 0 ? 14 : 7));
    ctx.stroke();
  }
}

/**
 * Draw the slip. `order` = { customer, garment, values{field:number}, delivery, dueDate, orderNo, date }
 */
export function drawSlip(canvas, order, shop, cardLink = null) {
  const fields = GARMENTS[order.garment].fields.filter((f) => typeof order.values[f] === 'number');
  const scale = 2;
  const W = 720;
  const H = 360 + fields.length * 62 + (cardLink ? 290 : 120);
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.maroon;
  ctx.fillRect(0, 0, W, 132);
  tapeBorder(ctx, W, 132);

  ctx.fillStyle = '#fff';
  ctx.font = `800 40px ${DISPLAY}`;
  ctx.fillText(shop.name || 'नाप पर्ची', 36, 66);
  ctx.font = `500 22px ${FONT}`;
  ctx.globalAlpha = 0.85;
  ctx.fillText(shop.name ? 'नाप पर्ची · Measurement slip' : 'Measurement slip', 36, 104);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'right';
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText(formatOrderNo(order.orderNo), W - 36, 66);
  ctx.font = `500 20px ${FONT}`;
  ctx.fillText(fmtDate(order.date), W - 36, 100);
  ctx.textAlign = 'left';

  ctx.fillStyle = C.ink;
  ctx.font = `800 36px ${DISPLAY}`;
  ctx.fillText(order.customer, 36, 206);
  ctx.font = `600 22px ${FONT}`;
  ctx.fillStyle = C.maroon;
  ctx.fillText(`${GARMENTS[order.garment].hi} · ${GARMENTS[order.garment].en}`, 36, 240);

  // due date badge
  const due = `डिलीवरी · Delivery: ${order.dueDate ? fmtDate(order.dueDate) : (order.delivery || '–')}`;
  ctx.font = `700 21px ${FONT}`;
  const bw = ctx.measureText(due).width + 32;
  ctx.fillStyle = '#fdf0d5';
  roundRect(ctx, 36, 262, bw, 40, 20);
  ctx.fill();
  ctx.fillStyle = C.maroon;
  ctx.fillText(due, 52, 289);

  let y = 360;
  fields.forEach((f, i) => {
    if (i % 2 === 0) {
      ctx.fillStyle = '#fbf3e8';
      ctx.fillRect(24, y - 40, W - 48, 62);
    }
    ctx.fillStyle = C.ink;
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(FIELDS[f].hi, 40, y);
    ctx.fillStyle = C.muted;
    ctx.font = `500 20px ${FONT}`;
    ctx.fillText(FIELDS[f].en, 40 + ctx.measureText(FIELDS[f].hi).width + 70, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.ink;
    ctx.font = `800 34px ${DISPLAY}`;
    ctx.fillText(`${formatInches(order.values[f])}″`, W - 40, y + 2);
    ctx.textAlign = 'left';
    y += 62;
  });

  ctx.strokeStyle = C.line;
  ctx.beginPath();
  ctx.moveTo(36, y);
  ctx.lineTo(W - 36, y);
  ctx.stroke();
  ctx.fillStyle = C.ok;
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText('✓ हर नाप बोलकर दोबारा सुनाया गया · Every value read back and confirmed', 36, y + 40);
  ctx.fillStyle = C.muted;
  ctx.font = `500 18px ${FONT}`;
  const contact = [shop.tailor, shop.phone].filter(Boolean).join(' · ');
  ctx.fillText(contact || 'Made with Naap Bol', 36, y + 74);
  ctx.textAlign = 'right';
  ctx.fillText('Naap Bol · नाप बोल', W - 36, y + 74);
  ctx.textAlign = 'left';
  if (cardLink && window.qrcode) {
    const size = 176;
    const qx = W - 28 - size;
    const qy = y + 90;
    drawQr(ctx, cardLink, qx, qy, size);
    ctx.fillStyle = C.ink;
    ctx.font = `800 24px ${DISPLAY}`;
    ctx.fillText('नाप कार्ड · Naap Card', 36, qy + 40);
    ctx.fillStyle = C.muted;
    ctx.font = `500 18px ${FONT}`;
    ctx.fillText('आपका नाप, आपके पास। किसी भी दर्ज़ी से स्कैन करवाएँ।', 36, qy + 74);
    ctx.fillText('Your measurements, yours to keep: any Naap Bol tailor', 36, qy + 100);
    ctx.fillText('can scan this code to copy them.', 36, qy + 124);
  }
  return canvas;
}

function drawQr(ctx, text, x, y, size) {
  const qr = window.qrcode(0, 'L');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cell = Math.floor((size / (n + 8)) * 2) / 2; // whole half-pixels keep modules crisp
  const quiet = cell * 4; // scanners need a 4-module white margin
  const box = cell * n + quiet * 2;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, box, box);
  ctx.fillStyle = '#000000';
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (qr.isDark(r, c)) ctx.fillRect(x + quiet + c * cell, y + quiet + r * cell, cell, cell);
    }
  }
  return box;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function slipText(order, shop, cardLink = null) {
  const fields = GARMENTS[order.garment].fields.filter((f) => typeof order.values[f] === 'number');
  return [
    `*${shop.name || 'नाप पर्ची'}* · ${formatOrderNo(order.orderNo)}`,
    `${order.customer} · ${GARMENTS[order.garment].hi} (${GARMENTS[order.garment].en})`,
    ...fields.map((f) => `• ${FIELDS[f].hi} (${FIELDS[f].en}): ${formatInches(order.values[f])}"`),
    `Delivery: ${order.dueDate ? fmtDate(order.dueDate) : (order.delivery || '-')}`,
    shop.phone ? `Call: ${shop.phone}` : '',
    cardLink ? `Naap Card (open to save your measurements): ${cardLink}` : '',
    '— Naap Bol',
  ].filter(Boolean).join('\n');
}

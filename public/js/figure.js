// Naap Map: a line-art figure whose measurement lines draw themselves as the tailor
// speaks. The next field glows; tapping a line opens a "how to measure" guide, which
// doubles as a teaching aid for trainee tailors.
import { FIELDS } from '../shared/fields.js';
import { formatInches } from '../shared/numbers.js';

const NS = 'http://www.w3.org/2000/svg';

// Where each measurement sits on the figure. `blouse` / `suit` override for garment-specific geometry.
const GEOMETRY = {
  shoulder: { d: 'M70,80 L170,80', label: [176, 76, 'start'] },
  chest: { d: 'M73,122 Q120,134 167,122', label: [46, 127, 'end'] },
  waist: { d: 'M87,168 Q120,178 153,168', label: [46, 174, 'end'] },
  hip: { d: 'M75,208 Q120,220 165,208', label: [172, 214, 'start'] },
  armhole: { ellipse: [165, 97, 7, 14, -18], label: [184, 104, 'start'] },
  sleeve_length: {
    blouse: { d: 'M176,84 L193,148', label: [200, 136, 'start'] },
    suit: { d: 'M176,84 L199,212', label: [204, 196, 'start'] },
  },
  sleeve_round: {
    blouse: { ellipse: [180, 150, 11, 4, -12], label: [198, 170, 'start'] },
    suit: { ellipse: [186, 207, 10, 4, -8], label: [200, 222, 'start'] },
  },
  front_neck: { d: 'M120,68 L120,94', label: [126, 106, 'start'] },
  back_neck: { d: 'M108,64 Q120,74 132,64', dashed: true, label: [138, 58, 'start'] },
  length: {
    blouse: { d: 'M97,74 L97,180', label: [90, 186, 'end'] },
    suit: { d: 'M97,74 L97,268', label: [90, 274, 'end'] },
  },
  salwar_length: { d: 'M71,170 L80,420', label: [66, 300, 'end'] },
  mohri: { ellipse: [99, 418, 9, 3, 0], label: [86, 432, 'end'] },
  thigh: { ellipse: [101, 270, 16, 4, -4], label: [82, 262, 'end'] },
};

export const FIELD_GUIDE = {
  chest: ['टेप को छाती के सबसे भरे हिस्से पर, बगल के नीचे से सीधा घुमाएँ।', 'Tape around the fullest part of the bust, under the arms, kept level.'],
  waist: ['कमर के सबसे पतले हिस्से पर टेप घुमाएँ, ज़्यादा कसें नहीं।', 'Around the natural (narrowest) waist; snug, not tight.'],
  hip: ['कूल्हों के सबसे चौड़े हिस्से पर टेप घुमाएँ।', 'Around the fullest part of the hips.'],
  shoulder: ['पीछे से एक कंधे के सिरे से दूसरे कंधे के सिरे तक।', 'Across the back, from one shoulder tip to the other.'],
  length: ['कंधे पर गले के पास से नीचे, जहाँ तक कपड़ा चाहिए।', 'From the shoulder near the neck down to where the garment should end.'],
  sleeve_length: ['कंधे के सिरे से बाजू जहाँ खत्म हो वहाँ तक।', 'From the shoulder tip to where the sleeve should end.'],
  sleeve_round: ['बाजू जहाँ खत्म होगी, वहाँ बाँह का घेरा।', 'Around the arm where the sleeve ends.'],
  armhole: ['कंधे के जोड़ से बगल के नीचे तक बाँह का घेरा।', 'Around the arm at the shoulder joint, under the armpit.'],
  front_neck: ['कंधे की सीध से आगे गला जितना गहरा चाहिए।', 'Depth of the front neck, measured down from the shoulder line.'],
  back_neck: ['कंधे की सीध से पीछे गले की गहराई।', 'Depth of the back neck, measured down from the shoulder line.'],
  salwar_length: ['कमर से टखने तक, या जहाँ तक सलवार चाहिए।', 'From the waist to the ankle, or the desired length.'],
  mohri: ['सलवार के नीचे के मुँह का घेरा।', 'Round of the salwar bottom opening.'],
  thigh: ['जांघ के सबसे भरे हिस्से का घेरा।', 'Around the fullest part of the thigh.'],
};

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

function figureBody(svg, garment) {
  const body = el('g', { class: 'fig-body' }, svg);
  // garment silhouette (filled), then the body outline on top
  const garmentPath = garment === 'suit'
    ? 'M112,70 Q95,76 72,84 L58,140 L68,150 L78,108 L74,122 L88,168 L76,208 L72,268 L168,268 L164,208 L152,168 L166,122 L162,108 L172,150 L182,140 L168,84 Q145,76 128,70 Q120,78 112,70 Z'
    : 'M112,70 Q95,76 72,84 L62,124 L74,128 L78,108 L74,122 L88,168 L90,180 L150,180 L152,168 L166,122 L162,108 L166,128 L178,124 L168,84 Q145,76 128,70 Q120,80 112,70 Z';
  el('path', { d: garmentPath, class: 'fig-garment' }, body);
  if (garment === 'suit') {
    el('path', { d: 'M84,262 L88,330 L92,420 L106,420 L110,330 L118,262 Z M156,262 L152,330 L148,420 L134,420 L130,330 L122,262 Z', class: 'fig-salwar' }, body);
  }
  el('circle', { cx: 120, cy: 36, r: 20, class: 'fig-line' }, body);
  const outline = [
    'M112,56 L112,70 Q95,76 72,84', 'M128,56 L128,70 Q145,76 168,84',
    'M72,84 L58,140 L52,200 L50,214', 'M78,104 L68,150 L62,212', 'M168,84 L182,140 L188,200 L190,214', 'M162,104 L172,150 L178,212',
    'M78,104 L74,122 L88,168 L76,208 L84,240 L88,330 L92,420', 'M162,104 L166,122 L152,168 L164,208 L156,240 L152,330 L148,420',
    'M118,250 L110,330 L106,420', 'M122,250 L130,330 L134,420', 'M118,250 Q120,256 122,250',
  ];
  for (const d of outline) el('path', { d, class: 'fig-line' }, body);
}

function geometryFor(field, garment) {
  const g = GEOMETRY[field];
  return g[garment] || g;
}

/**
 * Create the figure for a garment inside `container`.
 * @returns {{ update(values, active, pendingField), garment }}
 */
export function mountFigure(container, garment, fields, onPick) {
  container.innerHTML = '';
  // A blouse only needs the torso: crop the legs away so its lines and labels read larger.
  const viewBox = garment === 'blouse' ? '0 8 240 236' : '0 0 240 440';
  const svg = el('svg', { viewBox, class: `naap-map naap-map-${garment}`, role: 'img', 'aria-label': 'Measurement map' }, container);
  figureBody(svg, garment);
  const lines = {};
  for (const field of fields) {
    const geo = geometryFor(field, garment);
    if (!geo) continue;
    const g = el('g', { class: 'm-line empty', 'data-field': field, tabindex: 0, role: 'button', 'aria-label': `${FIELDS[field].en} guide` }, svg);
    const hit = geo.ellipse
      ? el('ellipse', { cx: geo.ellipse[0], cy: geo.ellipse[1], rx: geo.ellipse[2] + 6, ry: geo.ellipse[3] + 6, transform: `rotate(${geo.ellipse[4]} ${geo.ellipse[0]} ${geo.ellipse[1]})`, class: 'm-hit' }, g)
      : el('path', { d: geo.d, class: 'm-hit' }, g);
    hit.setAttribute('pathLength', '1');
    const stroke = geo.ellipse
      ? el('ellipse', { cx: geo.ellipse[0], cy: geo.ellipse[1], rx: geo.ellipse[2], ry: geo.ellipse[3], transform: `rotate(${geo.ellipse[4]} ${geo.ellipse[0]} ${geo.ellipse[1]})`, pathLength: 1, class: `m-stroke${geo.dashed ? ' dashed' : ''}` }, g)
      : el('path', { d: geo.d, pathLength: 1, class: `m-stroke${geo.dashed ? ' dashed' : ''}` }, g);
    const [lx, ly, anchor] = geo.label;
    const label = el('text', { x: lx, y: ly, 'text-anchor': anchor, class: 'm-label' }, g);
    const name = el('text', { x: lx, y: ly + 11, 'text-anchor': anchor, class: 'm-name' }, g);
    name.textContent = FIELDS[field].hi;
    g.addEventListener('click', () => onPick(field));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(field); } });
    lines[field] = { g, stroke, label };
  }
  return {
    garment,
    update(values, active, pendingField) {
      for (const [field, line] of Object.entries(lines)) {
        const v = values[field];
        const filled = Boolean(v && typeof v.value === 'number');
        const wasFilled = line.g.classList.contains('filled');
        line.g.classList.toggle('filled', filled);
        line.g.classList.toggle('empty', !filled);
        line.g.classList.toggle('active', field === active && !filled);
        line.g.classList.toggle('ask', field === pendingField);
        line.g.classList.toggle('recalled', Boolean(v && v.status === 'recalled'));
        line.label.textContent = filled ? `${formatInches(v.value)}″` : '';
        if (filled && !wasFilled) {
          line.g.classList.remove('draw');
          void line.g.getBoundingClientRect(); // restart the draw animation
          line.g.classList.add('draw');
        }
      }
    },
  };
}

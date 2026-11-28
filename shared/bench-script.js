// The fixed benchmark script shared by the browser bench and tools/synthetic-bench.mjs.
// Fixed script: every fraction word, every confusable pair that fits a field, plain values.
export const SCRIPT = [
  ['chest', 36], ['chest', 26], ['chest', 34.5], ['chest', 38.25], ['chest', 41.75],
  ['waist', 32], ['waist', 42], ['waist', 28.5], ['waist', 29], ['waist', 39],
  ['waist', 30.25], ['waist', 33.75], ['hip', 40], ['hip', 38.5], ['hip', 44.25],
  ['shoulder', 14], ['shoulder', 14.5], ['shoulder', 13.75], ['shoulder', 15.25], ['shoulder', 16],
  ['length', 15], ['length', 14.5], ['length', 38], ['length', 40.5], ['length', 36.75],
  ['sleeve_length', 21.75], ['sleeve_length', 6.5], ['sleeve_length', 11.5], ['sleeve_length', 22.25], ['sleeve_length', 17],
  ['sleeve_round', 11], ['sleeve_round', 12.5], ['armhole', 16.5], ['armhole', 17.25],
  ['front_neck', 7], ['front_neck', 6.25], ['back_neck', 8], ['back_neck', 9.5],
  ['salwar_length', 39.5], ['salwar_length', 40], ['mohri', 7.5], ['thigh', 23],
].map(([field, value], i) => ({ id: i + 1, field, value }));

// Range checks need a garment: lengths over 20 inches belong to a kameez, not a blouse.
export const garmentFor = (item) => (item.field === 'length' && item.value > 20 ? 'suit' : 'blouse');

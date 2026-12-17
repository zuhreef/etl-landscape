import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ASSUMPTIONS, MUST, OPTIONS, PRESETS, STACKS, WEIGHTS, estimate, priceText, score, stackRating, status } from '../src/model.mjs';

const { tools, criteria } = JSON.parse(readFileSync(new URL('../data/tools.json', import.meta.url)));
const byId = Object.fromEntries(tools.map(t => [t.id, t]));
const A = Object.fromEntries(ASSUMPTIONS.map(a => [a.key, a.value]));
const opt = id => OPTIONS.find(o => o.id === id);
const base = { gb: 0, rows: 0, sources: 1, seats: 1, jobHours: 0, runs: 0 };
const month = (id, w) => { const c = opt(id).cost({ ...base, ...w }, A); return c.kind === 'quote' ? 'quote' : +(c.year / 12).toFixed(2); };

test('every tool has a cost option and every stack member exists', () => {
  for (const t of tools) assert.ok(OPTIONS.some(o => o.tool === t.id), t.id);
  for (const o of OPTIONS) assert.ok(byId[o.tool], o.id);
  for (const s of STACKS) for (const m of s.members) assert.ok(byId[m], m);
});

test("Estuary matches the vendor's own worked examples (volume there is already counted both ways)", () => {
  for (const [counted, price] of [[100, 250], [500, 450], [1024, 712], [2048, 1224], [4096, 2248]])
    assert.equal(month('estuary/Cloud', { gb: counted / 2 }), price);
  assert.equal(month('estuary/Cloud', { gb: 5 }), 0);
  assert.equal(month('estuary/Cloud', { gb: 5, sources: 7 }), 705);
  assert.equal(month('estuary/Cloud', { gb: 5, sources: 14 }), 'quote');
});

test('plans change at their published limits', () => {
  assert.equal(month('qlik-talend-cloud/Starter', { gb: 50 }), 500);
  assert.equal(month('qlik-talend-cloud/Starter', { gb: 51 }), 'quote');
  assert.equal(month('airbyte/Cloud', { gb: 1 }), 20);
  assert.equal(month('airbyte/Cloud', { gb: 8 }), 189);
  assert.equal(month('airbyte/Cloud', { gb: 400 }), 4999);
  assert.equal(month('airbyte/Cloud', { gb: 401 }), 'quote');
  assert.equal(month('stitch/Smallest published fit', { rows: 5 }), 100);
  assert.equal(month('stitch/Smallest published fit', { rows: 6 }), 1500);
  assert.equal(month('hevo/Smallest published fit', { rows: 21 }), 'quote');
  assert.equal(month('dbt/Starter', { seats: 6 }), 'quote');
  assert.equal(month('aws-glue/ETL jobs', { jobHours: 100 }), 440);
});

test('unknown costs are never shown as zero', () => {
  const e = estimate(opt('talend-data-fabric/Data Fabric'), PRESETS.Medium, A);
  assert.deepEqual([e.total, e.infra, e.staff, e.complete], [null, null, null, false]);
  const open = estimate(opt('airbyte/Core, self-hosted'), PRESETS.Medium, A);
  assert.deepEqual([open.total, open.infra, open.complete], [0, null, false]);
});

test('user figures fill the gaps and complete the total', () => {
  const id = 'talend-data-fabric/Data Fabric';
  const e = estimate(opt(id), PRESETS.Small, A, { [id]: { quote: 1000, infra: 10, hours: 2 } }, 50);
  assert.deepEqual([e.vendor.kind, e.total, e.complete], ['user', 1000 + 120 + 1200, true]);
});

test('a stack takes its best capability but its weakest compliance and Fabric fit', () => {
  const m = ['fabric', 'matillion'].map(i => byId[i]);
  assert.equal(stackRating(m, 'aipipe')[0], 'yes');
  assert.equal(stackRating(m, 'fabric')[0], 'no');
  assert.equal(stackRating(['fabric', 'dbt'].map(i => byId[i]), 'baa')[0], 'unknown');
  for (const s of STACKS) for (const k of Object.keys(criteria)) assert.ok(stackRating(s.members.map(i => byId[i]), k)[1]);
});

test('every criterion has a default weight and a definition', () => {
  const { definitions } = JSON.parse(readFileSync(new URL('../data/tools.json', import.meta.url)));
  assert.deepEqual(Object.keys(WEIGHTS).sort(), Object.keys(criteria).sort());
  for (const k of Object.keys(criteria)) for (const r of ['yes', 'partial', 'no']) assert.ok(definitions[k]?.[r], `${k}/${r}`);
  assert.ok(MUST.every(k => criteria[k]));
});

const fake = ratings => k => [ratings[k] ?? 'unknown', '', null];

test('scores weight full, half and no points, with unknowns as the upside', () => {
  const w = { a: 3, b: 1, c: 0 };
  assert.deepEqual(score(fake({ a: 'yes', b: 'no', c: 'yes' }), w), { score: 75, upper: 75 });
  assert.deepEqual(score(fake({ a: 'partial', b: 'yes' }), w), { score: 62.5, upper: 62.5 });
  assert.deepEqual(score(fake({ a: 'yes' }), w), { score: 75, upper: 100 });
  assert.deepEqual(score(fake({}), { a: 0 }), { score: null, upper: null });
});

test('status needs the must-haves and the cutoff', () => {
  const w = { fabric: 1, x: 1 };
  const st = (r, cutoff = 60) => status(fake(r), w, cutoff, ['fabric']).id;
  assert.equal(st({ fabric: 'yes', x: 'yes' }), 'consider');
  assert.equal(st({ fabric: 'partial', x: 'yes' }), 'consider');
  assert.equal(st({ fabric: 'no', x: 'yes' }), 'below');
  assert.equal(st({ x: 'yes' }), 'verify');
  assert.equal(st({ x: 'no' }), 'below');
  assert.equal(st({ fabric: 'yes', x: 'no' }), 'below');
  assert.equal(st({ fabric: 'yes', x: 'no' }, 50), 'consider');
});

test('Fabric capacity costs follow the published rates', () => {
  const a = { ...A, cu: 2 };
  assert.equal(+(opt('fabric/Pay as you go').cost(base, a).year / 12).toFixed(2), 262.8);
  assert.equal(opt('fabric/Reserved, 1 year').cost(base, a).year, 1876);
});

test('every tool explains its BAA rating with a source', () => {
  for (const t of tools) assert.ok(t.ratings.baa?.[1] && t.ratings.baa[2], t.id);
});

test('price wording', () => {
  assert.equal(priceText({ kind: 'published', amount: 0.5, unit: 'GB' }), '$0.50 per GB');
  assert.equal(priceText({ kind: 'published', amount: 5, unit: 'connection/month' }), '$5 per connection per month');
  assert.equal(priceText({ kind: 'published', amount: 0.0225, unit: 'credit per vCPU-hour' }), '0.0225 credits per vCPU-hour');
  assert.equal(priceText({ kind: 'quote' }), 'Quote required');
});

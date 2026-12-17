import data from '../data/tools.json';
import sourceFile from '../data/sources.json';
import market from '../data/market.json';
import { ASSUMPTIONS, BAA_WARNING, HEALTH, INPUTS, LABEL, OPTIONS, PRESETS, STACKS, UNKNOWN_NOTE, WEAKEST, estimate, money, priceText, rating, stackRating, vendorText } from './model.mjs';
import { fullReport, shortReport } from './pdf.mjs';

const { tools, criteria } = data, { sources, checked } = sourceFile;
const keys = Object.keys(criteria), general = keys.filter(k => !HEALTH.includes(k));
const byId = Object.fromEntries(tools.map(t => [t.id, t]));
const baseline = tools.find(t => t.baseline);
const ROLES = { ingest: 'Ingestion', transform: 'Transformation', orchestrate: 'Orchestration', quality: 'Data quality' };
const TIERS = { incumbent: 'Incumbent', established: 'Established', emerging: 'Emerging' };
const SIGN = { yes: '✓', partial: '~', no: '–', unknown: '?' };
const $ = s => document.querySelector(s), view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const link = (src, text = 'Source') => src ? `<a href="${esc(sources[src])}" target="_blank" rel="noopener">${esc(text)}</a>` : '';
const nice = d => d.length === 10 ? new Date(d + 'T12:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : d;
const opts = (o, sel) => Object.entries(o).map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');

// Everything lives in memory. Nothing entered here is saved or sent.
const state = {
  tab: 'landscape', q: '', tier: '', role: '', must: '', level: 'partial', sort: 'name', dir: 1,
  picked: ['fivetran', 'aws-glue', 'stack-open'], custom: [],
  work: { ...PRESETS.Medium }, preset: 'Medium', assume: Object.fromEntries(ASSUMPTIONS.map(a => [a.key, a.value])),
  extra: {}, rate: null, onlyPicked: false, profile: baseline.id,
};

const stacks = () => state.custom.length > 1 ? [...STACKS, { id: 'stack-custom', name: 'Your stack', members: state.custom }] : STACKS;
function item(id) {
  if (byId[id]) return { id, name: byId[id].name, members: [byId[id]], stack: false, rate: k => rating(byId[id], k) };
  const s = stacks().find(x => x.id === id);
  if (!s) return null;
  const members = s.members.map(m => byId[m]);
  return { id, name: s.name, members, stack: true, rate: k => stackRating(members, k) };
}
const compared = () => [baseline.id, ...state.picked].map(item).filter(Boolean);
const cost = o => estimate(o, state.work, state.assume, state.extra, state.rate);
// A single tool shows every plan; a stack shows one plan per tool to stay readable.
const plansFor = it => it.members.flatMap(m => { const o = OPTIONS.filter(x => x.tool === m.id); return it.stack ? o.slice(0, 1) : o; });

/* Landscape */
function landscape() {
  view.innerHTML = `<h2>The landscape</h2>
  <p>${tools.length} tools rated against ${esc(baseline.name)}. Select any mark to see the reason and its source.</p>
  <div class="controls">
    <label class="field">Find a tool<input id="f-q" type="search" value="${esc(state.q)}"></label>
    <label class="field">Market position<select id="f-tier">${opts({ '': 'All', ...TIERS }, state.tier)}</select></label>
    <label class="field">Job it does<select id="f-role">${opts({ '': 'All', ...ROLES }, state.role)}</select></label>
    <label class="field">Must have<select id="f-must">${opts({ '': 'No requirement', ...criteria }, state.must)}</select></label>
    <label class="field">At level<select id="f-level">${opts({ partial: 'Partial or better', yes: 'Supported' }, state.level)}</select></label>
    <button id="f-clear">Clear filters</button>
  </div>
  <div class="legend">${Object.keys(SIGN).map(r => `<span><span class="mark ${r}">${SIGN[r]}</span> ${LABEL[r]}</span>`).join('')}</div>
  <p><strong>${UNKNOWN_NOTE}</strong></p>
  <div class="scroll"><table class="matrix"><thead><tr>${[['name', 'Tool'], ...Object.entries(criteria)].map(([k, t]) =>
    `<th scope="col" class="${k === HEALTH[0] ? 'first-health' : ''}" data-col="${k}"><button data-sort="${k}">${esc(t)}</button></th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div>
  <p id="shown" role="status"></p>`;
  rows();
}
function rows() {
  const order = { yes: 0, partial: 1, no: 2, unknown: 3 };
  const list = tools.filter(t => t.baseline || (
    (t.name + t.category + t.summary).toLowerCase().includes(state.q.trim().toLowerCase()) &&
    (!state.tier || t.tier === state.tier) && (!state.role || t.roles.includes(state.role)) &&
    (!state.must || order[rating(t, state.must)[0]] <= order[state.level])));
  const by = state.sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => order[rating(a, state.sort)[0]] - order[rating(b, state.sort)[0]] || a.name.localeCompare(b.name) * state.dir;
  list.sort((a, b) => (b.baseline ?? 0) - (a.baseline ?? 0) || by(a, b) * state.dir);
  $('#rows').innerHTML = list.map(t => `<tr class="${t.baseline ? 'base' : ''}"><th scope="row"><button class="linkish" data-profile="${t.id}">${esc(t.name)}</button><small>${esc(t.category)} · ${TIERS[t.tier]}</small></th>${keys.map(k => {
    const r = rating(t, k)[0];
    return `<td class="${k === HEALTH[0] ? 'first-health' : ''}"><button class="mark ${r}" data-why="${t.id}|${k}" aria-label="${esc(`${t.name}, ${criteria[k]}: ${LABEL[r]}`)}">${SIGN[r]}</button></td>`;
  }).join('')}</tr>`).join('');
  document.querySelectorAll('[data-col]').forEach(th => th.setAttribute('aria-sort', th.dataset.col === state.sort ? (state.dir > 0 ? 'ascending' : 'descending') : 'none'));
  const n = list.length - 1;
  $('#shown').textContent = n ? `Showing ${n} of ${tools.length - 1} alternatives. Talend stays at the top for reference.` : 'No alternatives match. Clear a filter to see more.';
}
function why(id, k) {
  const it = item(id), [r, text, src] = it.rate(k), d = $('#detail');
  d.innerHTML = `<button class="close" data-close aria-label="Close">×</button><h3>${esc(it.name)}</h3><p>${esc(criteria[k])} <span class="mark word ${r}">${LABEL[r]}</span></p><p>${esc(text)}</p>${r === 'unknown' ? '<p>Not verified does not mean "no". Ask the vendor.</p>' : ''}<p>${link(src, 'Open the source')}</p>`;
  d.hidden = false;
}

/* Compare */
function compare() {
  const items = compared();
  const choice = i => `<label class="field">Compare with<select data-pick="${i}"><option value="">Nothing</option><optgroup label="Tools">${opts(Object.fromEntries(tools.filter(t => !t.baseline).map(t => [t.id, t.name])), state.picked[i])}</optgroup><optgroup label="Stacks">${opts(Object.fromEntries(stacks().map(s => [s.id, s.name])), state.picked[i])}</optgroup></select></label>`;
  const ratingRow = k => `<tr><th scope="row">${esc(criteria[k])}</th>${items.map(it => { const [r, text, src] = it.rate(k); return `<td><span class="mark word ${r}">${LABEL[r]}</span><p>${esc(text)} ${link(src)}</p></td>`; }).join('')}</tr>`;
  const row = (t, f) => `<tr><th scope="row">${t}</th>${items.map(it => `<td>${f(it)}</td>`).join('')}</tr>`;
  const section = t => `<tr class="section-row"><th scope="rowgroup" colspan="${items.length + 1}">${t}</th></tr>`;
  view.innerHTML = `<h2>Compare with Talend</h2>
  <p>Choose up to three tools or stacks. A stack combines tools that each do part of the job.</p>
  <p><strong>"Not verified" does not mean "no".</strong> No public evidence was found in the pages checked, so ask the vendor.</p>
  <div class="controls">${[0, 1, 2].map(choice).join('')}</div>
  <div class="panel"><h3>Build your own stack</h3><p>Pick two to five tools. It then appears in the lists above as "Your stack".</p>
    <div class="controls">${state.custom.map(id => `<button data-drop="${id}" aria-label="Remove ${esc(byId[id].name)}">${esc(byId[id].name)} ×</button>`).join('')}
    ${state.custom.length < 5 ? `<select id="add-tool" aria-label="Add a tool to your stack">${opts({ '': 'Add a tool', ...Object.fromEntries(tools.filter(t => !t.baseline && !state.custom.includes(t.id)).map(t => [t.id, t.name])) }, '')}</select>` : ''}</div></div>
  <div class="scroll"><table class="compare"><thead><tr><th scope="col">Criterion</th>${items.map(i => `<th scope="col">${esc(i.name)}${i.stack ? `<small>${esc(i.members.map(m => m.name).join(' + '))}</small>` : ''}</th>`).join('')}</tr></thead><tbody>
  ${row('What it is', it => it.stack ? `<ul>${it.members.map(m => `<li>${esc(m.name)}: ${esc(m.roles.map(r => ROLES[r].toLowerCase()).join(', '))}</li>`).join('')}</ul>` : esc(it.members[0].summary))}
  ${row(`Vendor fee per year<small>${state.preset} workload</small>`, it => `<ul>${plansFor(it).map(o => { const v = cost(o).vendor; return `<li>${esc(byId[o.tool].name)}, ${esc(o.plan)}: <strong>${vendorText(v)}</strong></li>`; }).join('')}</ul>`)}
  ${section('Capabilities')}${general.map(ratingRow).join('')}
  ${section('Healthcare and platform fit')}${HEALTH.map(ratingRow).join('')}
  </tbody></table></div>
  <p>For stacks, capabilities use the strongest tool. ${[...WEAKEST].map(k => criteria[k]).join(', ')} use the weakest, because every tool has to qualify. Fees leave out infrastructure and staff time; see Costs. ${BAA_WARNING}</p>`;
}

/* Costs */
function costs() {
  const number = (attr, v, label = '') => `<input type="number" min="0" step="any" ${attr} value="${v ?? ''}"${label ? ` aria-label="${esc(label)}"` : ''}>`;
  view.innerHTML = `<h2>Estimate yearly cost</h2>
  <p>Vendors bill in different units, so this applies each one's published prices to the same workload. The starting workloads are generic, not Keck's. Anything you type stays in this window and clears when you close it.</p>
  <p><strong>${BAA_WARNING}</strong></p>
  <div class="panel"><h3>Workload</h3><div class="controls"><label class="field">Start from<select id="preset">${opts({ ...Object.fromEntries(Object.keys(PRESETS).map(p => [p, p])), ...(state.preset === 'Custom' ? { Custom: 'Custom' } : {}) }, state.preset)}</select></label>
  ${INPUTS.map(i => `<label class="field">${i.label}${number(`data-work="${i.key}"`, state.work[i.key])}<small>${i.unit}</small></label>`).join('')}</div></div>
  <details class="panel"><summary><strong>Sizing assumptions</strong></summary><div class="controls">
  ${ASSUMPTIONS.map(a => `<label class="field">${a.label}${number(`data-assume="${a.key}"`, state.assume[a.key])}<small>${a.unit}. ${esc(a.why)}</small></label>`).join('')}</div></details>
  <div class="controls"><label class="field">Staff cost${number('id="rate"', state.rate)}<small>dollars per hour</small></label>
  <label><input type="checkbox" id="only"${state.onlyPicked ? ' checked' : ''}> Only show Talend and my comparison</label></div>
  <div class="scroll"><table class="costs"><thead><tr><th scope="col">Tool and plan</th><th scope="col">Vendor fee per year</th><th scope="col">Your quote<small>$ per year</small></th><th scope="col">Infrastructure<small>$ per month</small></th><th scope="col">Staff time<small>hours per month</small></th><th scope="col" class="num">Known total<small>per year</small></th></tr></thead><tbody>
  ${OPTIONS.filter(o => !state.onlyPicked || compared().some(i => i.members.some(m => m.id === o.tool))).map(o => {
    const n = `${byId[o.tool].name}, ${o.plan}`, e = state.extra[o.id] ?? {};
    const cell = (f, l) => `<td>${number(`data-extra="${esc(o.id)}" data-f="${f}"`, e[f], `${n}: ${l}`)}</td>`;
    return `<tr class="${byId[o.tool].baseline ? 'base' : ''}"><th scope="row">${esc(byId[o.tool].name)}<small>${esc(o.plan)}</small></th><td data-fee="${esc(o.id)}"></td>${cell('quote', 'your quote per year')}${cell('infra', 'infrastructure per month')}${cell('hours', 'staff hours per month')}<td class="num" data-total="${esc(o.id)}"></td></tr>`;
  }).join('')}</tbody></table></div>
  <p>Blank infrastructure or staff time counts as "not estimated", not as zero. Open-source tools have no license fee but still cost money to run. Confirm every figure with the vendor before budgeting.</p>`;
  results();
}
function results() {
  document.querySelectorAll('[data-fee]').forEach(td => {
    const e = cost(OPTIONS.find(o => o.id === td.dataset.fee));
    td.innerHTML = `<strong>${vendorText(e.vendor)}</strong><small>${esc(e.vendor.how)}</small>`;
    const missing = [e.vendor.kind === 'quote' && 'vendor fee', e.infra === null && 'infrastructure', e.staff === null && 'staff time'].filter(Boolean);
    td.parentElement.querySelector('[data-total]').innerHTML = `<strong>${e.total === null ? 'Not estimated' : money(e.total)}</strong>${missing.length && e.total !== null ? `<small>without ${missing.join(',<br>')}</small>` : ''}`;
  });
}

/* Profiles */
function profiles() {
  const t = byId[state.profile];
  const pick = (...r) => keys.filter(k => r.includes(rating(t, k)[0]));
  const bullets = (ks, none) => ks.length ? `<ul>${ks.map(k => { const [, text, src] = rating(t, k); return `<li><strong>${esc(criteria[k])}.</strong> ${esc(text)} ${link(src)}</li>`; }).join('')}</ul>` : `<p>${none}</p>`;
  const group = tier => `<h3>${TIERS[tier]}</h3>${tools.filter(x => x.tier === tier).map(x => `<button data-profile="${x.id}" aria-current="${x === t}">${esc(x.name)}</button>`).join('')}`;
  view.innerHTML = `<label class="field picker-select">Tool<select id="profile-select">${opts(Object.fromEntries(tools.map(x => [x.id, x.name])), t.id)}</select></label>
  <div class="profile"><div class="picker">${Object.keys(TIERS).map(group).join('')}</div><article>
  <h2>${esc(t.name)}</h2><p>${esc(t.category)} · ${TIERS[t.tier]} · ${t.roles.map(r => ROLES[r]).join(', ')}</p><p>${esc(t.summary)}</p>
  <h3>Pricing</h3><div class="scroll"><table><thead><tr><th scope="col">Plan</th><th scope="col">Price</th><th scope="col">Basis</th><th scope="col">Notes</th></tr></thead><tbody>
  ${t.prices.map(p => `<tr><td>${esc(p.plan)}</td><td><strong>${priceText(p)}</strong></td><td>${p.kind === 'quote' ? 'Quote-only' : 'Vendor-published'}</td><td>${esc(p.note)} ${link(p.src)}</td></tr>`).join('')}</tbody></table></div>
  <p>Checked ${nice(checked)}.</p>
  <div class="two"><div><h3>Strengths</h3>${bullets(pick('yes'), 'None verified yet.')}</div><div><h3>Limits</h3>${bullets(pick('partial', 'no'), 'None recorded.')}</div></div>
  <h3>Ask the vendor</h3><p>${pick('unknown').length ? `Not verified, which does not mean "no": ${pick('unknown').map(k => esc(criteria[k])).join('; ')}.` : 'Every criterion has a source.'}</p>
  </article></div>`;
}

/* Market and method */
function marketView() {
  view.innerHTML = `<h2>What changed in the market</h2><ul class="events">${market.map(m => `<li><time>${nice(m.date)}</time><div><h3>${esc(m.title)}</h3><p>${esc(m.text)} ${link(m.src)}</p></div></li>`).join('')}</ul>
  <h2>How to read this</h2>${METHOD.map(p => `<p>${esc(p)}</p>`).join('')}
  <h2>Sources</h2><p>All checked ${nice(checked)}.</p><ul class="sources">${Object.values(sources).map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https:\/\/(www\.)?/, ''))}</a></li>`).join('')}</ul>`;
}
const METHOD = [
  `${baseline.name} is the baseline because it is the current tool at Keck Medicine of USC, alongside Redshift, Snowflake and Cerner/OMOP data. This briefing describes the options. It does not rank them or recommend one.`,
  'Ratings use Talend as the yardstick and come from public vendor material. "Supported" means comparable to what Talend offers or, for healthcare and platform rows, clearly stated by the vendor. Ratings reflect documented features, not hands-on testing.',
  'Prices are either published by the vendor or marked "Quote required". No price here is a third-party guess.',
  'HIPAA entries summarize public statements. They are not legal advice. Compliance and legal staff should review any vendor and its agreement before it handles patient data.',
  'Vendors change prices and features often. Check the linked source before relying on a figure.',
];

/* Wiring */
const VIEWS = { landscape, compare, costs, profiles, market: marketView };
function show(tab, focus) {
  state.tab = tab;
  document.querySelectorAll('[data-tab]').forEach(b => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
  view.setAttribute('aria-labelledby', 'tab-' + tab);
  $('#detail').hidden = true;
  VIEWS[tab]();
}
const report = () => ({ tools, criteria, general, sources, checked: nice(checked), market: market.map(m => ({ ...m, date: nice(m.date) })), method: METHOD, TIERS, ROLES, items: compared(), plansFor, cost, byId, state });

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.tab) show(d.tab);
  else if (d.why) why(...d.why.split('|'));
  else if ('close' in d) $('#detail').hidden = true;
  else if (d.profile) { state.profile = d.profile; show('profiles'); scrollTo(0, 0); }
  else if (d.sort) { state.dir = state.sort === d.sort ? -state.dir : 1; state.sort = d.sort; rows(); }
  else if (d.drop) { state.custom = state.custom.filter(x => x !== d.drop); if (state.custom.length < 2) state.picked = state.picked.map(p => p === 'stack-custom' ? '' : p); compare(); }
  else if (b.id === 'f-clear') { Object.assign(state, { q: '', tier: '', role: '', must: '', level: 'partial' }); landscape(); }
  else if (b.id === 'pdf-full') fullReport(report());
  else if (b.id === 'pdf-short') shortReport(report());
});
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset, n = t.value === '' ? null : Math.max(0, Number(t.value));
  if (t.id === 'f-q') { state.q = t.value; rows(); }
  else if (d.work) { state.work[d.work] = n ?? 0; state.preset = 'Custom'; const p = $('#preset'); if (![...p.options].some(o => o.value === 'Custom')) p.add(new Option('Custom', 'Custom')); p.value = 'Custom'; results(); }
  else if (d.assume) { state.assume[d.assume] = n ?? 0; results(); }
  else if (d.extra) { (state.extra[d.extra] ??= {})[d.f] = n; results(); }
  else if (t.id === 'rate') { state.rate = n; results(); }
});
document.addEventListener('change', e => {
  const t = e.target, f = { 'f-tier': 'tier', 'f-role': 'role', 'f-must': 'must', 'f-level': 'level' }[t.id];
  if (f) { state[f] = t.value; rows(); }
  else if (t.dataset.pick) { const i = +t.dataset.pick; state.picked = [0, 1, 2].map(x => x === i ? t.value : state.picked[x] === t.value ? '' : state.picked[x] ?? ''); compare(); document.querySelector(`[data-pick="${i}"]`).focus(); }
  else if (t.id === 'add-tool' && t.value) { state.custom.push(t.value); compare(); $('#add-tool')?.focus(); }
  else if (t.id === 'preset' && PRESETS[t.value]) { state.preset = t.value; state.work = { ...PRESETS[t.value] }; costs(); $('#preset').focus(); }
  else if (t.id === 'only') { state.onlyPicked = t.checked; costs(); $('#only').focus(); }
  else if (t.id === 'profile-select') { state.profile = t.value; profiles(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') $('#detail').hidden = true;
  if (e.target.role === 'tab' && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
    const all = Object.keys(VIEWS);
    show(all[(all.indexOf(state.tab) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length], true);
  }
});
$('#foot').textContent = `Public vendor information, checked ${nice(checked)}. Confirm prices, features and HIPAA terms with each vendor.`;
show('landscape');

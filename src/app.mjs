import data from '../data/tools.json';
import sourceFile from '../data/sources.json';
import market from '../data/market.json';
import { ASSUMPTIONS, BAA_WARNING, CUTOFF, DISCLAIMER, GROUPS, INPUTS, LABEL, MUST, OPTIONS, POINTS, PRESETS, STACKS, STATUS, UNKNOWN_NOTE, WEAKEST, WEIGHTS, estimate, money, priceText, rating, stackRating, status, vendorText } from './model.mjs';
import { fullReport, shortReport } from './pdf.mjs';

const { tools, criteria, definitions } = data, { sources, checked } = sourceFile;
const keys = GROUPS.flatMap(g => g.keys);
const firstOfGroup = new Set(GROUPS.map(g => g.keys[0]));
const byId = Object.fromEntries(tools.map(t => [t.id, t]));
const baseline = tools.find(t => t.baseline), current = tools.find(t => t.current);
const ROLES = { ingest: 'Ingestion', transform: 'Transformation', orchestrate: 'Orchestration', quality: 'Data quality' };
const TIERS = { incumbent: 'Incumbent', established: 'Established', emerging: 'Emerging' };
const SIGN = { yes: '✓', partial: '~', no: '–', unknown: '?' };
const $ = s => document.querySelector(s), view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const link = (src, text = 'Source') => src ? `<a href="${esc(sources[src])}" target="_blank" rel="noopener">${esc(text)}</a>` : '';
const nice = d => d.length === 10 ? new Date(d + 'T12:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : d;
const opts = (o, sel) => Object.entries(o).map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
const mustText = () => MUST.map(k => criteria[k]).join(' and ');

// Everything lives in memory. Nothing entered here is saved or sent.
const state = {
  tab: 'landscape', q: '', tier: '', role: '', must: '', level: 'partial', show: '', sort: 'score', dir: -1,
  weights: { ...WEIGHTS }, cutoff: CUTOFF, openScoring: false,
  picked: ['stack-fabric-dbt', 'azure-data-factory', current.id], custom: [],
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
const judge = it => status(it.rate, state.weights, state.cutoff);
const toolJudge = t => status(k => rating(t, k), state.weights, state.cutoff);
const compared = () => [baseline.id, ...state.picked].map(item).filter(Boolean);
const cost = o => estimate(o, state.work, state.assume, state.extra, state.rate);
// A single tool shows every plan; a stack shows one plan per tool to stay readable.
const plansFor = it => it.members.flatMap(m => { const o = OPTIONS.filter(x => x.tool === m.id); return it.stack ? o.slice(0, 1) : o; });
const noBaa = it => it.rate('baa')[0] === 'no';

const scoreHtml = s => s.score === null ? 'No weights set' : `<strong>${s.score}</strong>${s.upper > s.score ? `<small>up to ${s.upper} if verified</small>` : ''}`;
const badge = s => `<span class="status ${s.id}">${s.label}</span>`;
const flags = (it, t) => [t?.current && 'Current tool', t?.baseline && 'Baseline', noBaa(it) && 'No BAA offered'].filter(Boolean);

/* Scoring panel, shown on Landscape and Compare */
function scoring() {
  return `<details class="panel" id="scoring"${state.openScoring ? ' open' : ''}><summary><strong>Weights and cutoff</strong> <span class="hint">Change these to see whether a result depends on one weight.</span></summary>
  <p>Each criterion counts 0 to 5. Supported earns full points, Partial half, Absent and Not verified none. A tool is considered when it scores at least the cutoff and reaches at least Partial on ${esc(mustText())}.</p>
  ${GROUPS.map(g => `<fieldset><legend>${esc(g.name)}</legend>${g.keys.map(k => `<label class="field">${esc(criteria[k])}<select data-weight="${k}">${opts(Object.fromEntries([0, 1, 2, 3, 4, 5].map(n => [n, n])), String(state.weights[k]))}</select></label>`).join('')}</fieldset>`).join('')}
  <div class="controls"><label class="field">Cutoff<input type="number" id="cutoff" min="0" max="100" step="1" value="${state.cutoff}"><small>score out of 100</small></label>
  <button id="reset-weights">Restore team defaults</button></div>
  <p><strong>${esc(DISCLAIMER)}</strong></p></details>`;
}

/* Landscape */
function landscape() {
  view.innerHTML = `<h2>The landscape</h2>
  <p>${tools.length} tools, scored with the weights below. ${esc(baseline.name)} is the baseline; ${esc(current.name)} is the tool in use today. Select any mark to see the reason and its source.</p>
  ${scoring()}
  <div class="controls">
    <label class="field">Find a tool<input id="f-q" type="search" value="${esc(state.q)}"></label>
    <label class="field">Result<select id="f-show">${opts({ '': 'All', ...Object.fromEntries(Object.values(STATUS).map(s => [s.id, s.label])) }, state.show)}</select></label>
    <label class="field">Market position<select id="f-tier">${opts({ '': 'All', ...TIERS }, state.tier)}</select></label>
    <label class="field">Job it does<select id="f-role">${opts({ '': 'All', ...ROLES }, state.role)}</select></label>
    <label class="field">Must have<select id="f-must">${opts({ '': 'No requirement', ...Object.fromEntries(keys.map(k => [k, criteria[k]])) }, state.must)}</select></label>
    <label class="field">At level<select id="f-level">${opts({ partial: 'Partial or better', yes: 'Supported' }, state.level)}</select></label>
    <button id="f-clear">Clear filters</button>
  </div>
  <div class="legend">${Object.keys(SIGN).map(r => `<span><span class="mark ${r}">${SIGN[r]}</span> ${LABEL[r]}</span>`).join('')}</div>
  <p><strong>${UNKNOWN_NOTE}</strong></p>
  <div class="scroll"><table class="matrix"><thead><tr>${[['name', 'Tool'], ['score', 'Score'], ['status', 'Result'], ...keys.map(k => [k, criteria[k]])].map(([k, t]) =>
    `<th scope="col" class="${firstOfGroup.has(k) ? 'group-start' : ''}" data-col="${k}"><button data-sort="${k}">${esc(t)}</button>${criteria[k] ? `<small data-wlabel="${k}"></small>` : ''}</th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div>
  <p id="shown" role="status"></p>`;
  rows();
}
function rows() {
  const order = { yes: 0, partial: 1, no: 2, unknown: 3 }, rank = { consider: 0, verify: 1, below: 2 };
  const scored = tools.map(t => ({ t, s: toolJudge(t) }));
  const list = scored.filter(({ t, s }) => t.baseline || (
    (t.name + t.category + t.summary).toLowerCase().includes(state.q.trim().toLowerCase()) &&
    (!state.show || s.id === state.show) &&
    (!state.tier || t.tier === state.tier) && (!state.role || t.roles.includes(state.role)) &&
    (!state.must || order[rating(t, state.must)[0]] <= order[state.level])));
  const name = (a, b) => a.t.name.localeCompare(b.t.name);
  const by = {
    name: (a, b) => name(a, b) * state.dir,
    score: (a, b) => ((a.s.score ?? -1) - (b.s.score ?? -1)) * state.dir || name(a, b),
    status: (a, b) => (rank[a.s.id] - rank[b.s.id]) * -state.dir || (b.s.score ?? 0) - (a.s.score ?? 0),
  }[state.sort] ?? ((a, b) => (order[rating(a.t, state.sort)[0]] - order[rating(b.t, state.sort)[0]]) * -state.dir || name(a, b));
  list.sort((a, b) => (b.t.baseline ?? 0) - (a.t.baseline ?? 0) || by(a, b));
  $('#rows').innerHTML = list.map(({ t, s }) => `<tr class="${t.baseline ? 'base' : ''}"><th scope="row"><button class="linkish" data-profile="${t.id}">${esc(t.name)}</button><small>${esc(t.category)} · ${TIERS[t.tier]}</small>${flags(item(t.id), t).map(f => `<small class="flag">${f}</small>`).join('')}</th>
    <td class="num">${scoreHtml(s)}</td><td>${badge(s)}</td>${keys.map(k => {
    const r = rating(t, k)[0];
    return `<td class="${firstOfGroup.has(k) ? 'group-start' : ''}${state.weights[k] ? '' : ' unweighted'}"><button class="mark ${r}" data-why="${t.id}|${k}" aria-label="${esc(`${t.name}, ${criteria[k]}: ${LABEL[r]}`)}">${SIGN[r]}</button></td>`;
  }).join('')}</tr>`).join('');
  document.querySelectorAll('[data-col]').forEach(th => th.setAttribute('aria-sort', th.dataset.col === state.sort ? (state.dir > 0 ? 'ascending' : 'descending') : 'none'));
  document.querySelectorAll('[data-wlabel]').forEach(s => { const w = state.weights[s.dataset.wlabel]; s.textContent = w ? `weight ${w}` : 'not scored'; });
  const n = list.length - 1, counts = Object.values(STATUS).map(st => `${scored.filter(x => !x.t.baseline && x.s.id === st.id).length} ${st.label.toLowerCase()}`).join(', ');
  $('#shown').textContent = (n ? `Showing ${n} of ${tools.length - 1} alternatives. ${baseline.name} stays at the top for reference.` : 'No alternatives match. Clear a filter to see more.') + ` Across all alternatives: ${counts}.`;
}
function why(id, k) {
  const it = item(id), [r, text, src] = it.rate(k), d = $('#detail');
  const def = definitions[k]?.[r];
  d.innerHTML = `<button class="close" data-close aria-label="Close">×</button><h3>${esc(it.name)}</h3><p>${esc(criteria[k])} <span class="mark word ${r}">${LABEL[r]}</span> <small>${state.weights[k] ? `weight ${state.weights[k]}` : 'not scored'}</small></p><p>${esc(text)}</p>${def ? `<p><small>${LABEL[r]} means: ${esc(def)}</small></p>` : ''}${r === 'unknown' ? '<p>Not verified does not mean "no". Ask the vendor.</p>' : ''}<p>${link(src, 'Open the source')}</p>`;
  d.hidden = false;
}

/* Compare */
function compare() {
  const items = compared();
  const choice = i => `<label class="field">Compare with<select data-pick="${i}"><option value="">Nothing</option><optgroup label="Tools">${opts(Object.fromEntries(tools.filter(t => !t.baseline).map(t => [t.id, t.name])), state.picked[i])}</optgroup><optgroup label="Fabric pairings and stacks">${opts(Object.fromEntries(stacks().map(s => [s.id, s.name])), state.picked[i])}</optgroup></select></label>`;
  const ratingRow = k => `<tr class="${state.weights[k] ? '' : 'unweighted'}"><th scope="row">${esc(criteria[k])}<small>${state.weights[k] ? `weight ${state.weights[k]}` : 'not scored'}</small></th>${items.map(it => { const [r, text, src] = it.rate(k); return `<td><span class="mark word ${r}">${LABEL[r]}</span><p>${esc(text)} ${link(src)}</p></td>`; }).join('')}</tr>`;
  const row = (t, f) => `<tr><th scope="row">${t}</th>${items.map(it => `<td>${f(it)}</td>`).join('')}</tr>`;
  const section = t => `<tr class="section-row"><th scope="rowgroup" colspan="${items.length + 1}">${esc(t)}</th></tr>`;
  view.innerHTML = `<h2>Compare with ${esc(baseline.name)}</h2>
  <p>Choose up to three tools, Fabric pairings or stacks. A pairing shows what Fabric plus one more tool covers.</p>
  <p><strong>"Not verified" does not mean "no".</strong> No public evidence was found in the pages checked, so ask the vendor.</p>
  ${scoring()}
  <div class="controls">${[0, 1, 2].map(choice).join('')}</div>
  <div class="panel"><h3>Build your own stack</h3><p>Pick two to five tools, such as Fabric and the tools you would add to it. It then appears in the lists above as "Your stack".</p>
    <div class="controls">${state.custom.map(id => `<button data-drop="${id}" aria-label="Remove ${esc(byId[id].name)}">${esc(byId[id].name)} ×</button>`).join('')}
    ${state.custom.length < 5 ? `<select id="add-tool" aria-label="Add a tool to your stack">${opts({ '': 'Add a tool', ...Object.fromEntries(tools.filter(t => !state.custom.includes(t.id)).map(t => [t.id, t.name])) }, '')}</select>` : ''}</div></div>
  <div class="scroll"><table class="compare"><thead><tr><th scope="col">Criterion</th>${items.map(i => `<th scope="col">${esc(i.name)}${i.stack ? `<small>${esc(i.members.map(m => m.name).join(' + '))}</small>` : ''}</th>`).join('')}</tr></thead><tbody>
  ${row('Score<small>out of 100</small>', it => scoreHtml(judge(it)))}
  ${row(`Result<small>cutoff ${state.cutoff}</small>`, it => `${badge(judge(it))}${flags(it, it.stack ? null : it.members[0]).map(f => `<small>${f}</small>`).join('')}`)}
  ${row('What it is', it => it.stack ? `<ul>${it.members.map(m => `<li>${esc(m.name)}: ${esc(m.roles.map(r => ROLES[r].toLowerCase()).join(', '))}</li>`).join('')}</ul>` : esc(it.members[0].summary))}
  ${row(`Vendor fee per year<small>${state.preset} workload</small>`, it => `<ul>${plansFor(it).map(o => { const v = cost(o).vendor; return `<li>${esc(byId[o.tool].name)}, ${esc(o.plan)}: <strong>${vendorText(v)}</strong></li>`; }).join('')}</ul>`)}
  ${GROUPS.map(g => section(g.name) + g.keys.map(ratingRow).join('')).join('')}
  </tbody></table></div>
  <p>For stacks, each criterion uses the strongest tool, except ${[...WEAKEST].map(k => criteria[k]).join(', ')}, which use the weakest because every tool has to qualify. Fees leave out infrastructure and staff time; see Costs. ${BAA_WARNING}</p>
  <p>${esc(DISCLAIMER)}</p>`;
}

/* Costs */
function costs() {
  const number = (attr, v, label = '') => `<input type="number" min="0" step="any" ${attr} value="${v ?? ''}"${label ? ` aria-label="${esc(label)}"` : ''}>`;
  view.innerHTML = `<h2>Estimate yearly cost</h2>
  <p>Vendors bill in different units, so this applies each one's published prices to the same workload. The starting workloads are generic, not Keck's. Cost is not part of the score; the score is shown beside it. Anything you type stays in this window and clears when you close it.</p>
  <p><strong>${BAA_WARNING}</strong></p>
  <div class="panel"><h3>Workload</h3><div class="controls"><label class="field">Start from<select id="preset">${opts({ ...Object.fromEntries(Object.keys(PRESETS).map(p => [p, p])), ...(state.preset === 'Custom' ? { Custom: 'Custom' } : {}) }, state.preset)}</select></label>
  ${INPUTS.map(i => `<label class="field">${i.label}${number(`data-work="${i.key}"`, state.work[i.key])}<small>${i.unit}</small></label>`).join('')}</div></div>
  <details class="panel"><summary><strong>Sizing assumptions</strong></summary><div class="controls">
  ${ASSUMPTIONS.map(a => `<label class="field">${a.label}${number(`data-assume="${a.key}"`, state.assume[a.key])}<small>${a.unit}. ${esc(a.why)}</small></label>`).join('')}</div></details>
  <div class="controls"><label class="field">Staff cost${number('id="rate"', state.rate)}<small>dollars per hour</small></label>
  <label><input type="checkbox" id="only"${state.onlyPicked ? ' checked' : ''}> Only show Fabric and my comparison</label></div>
  <div class="scroll"><table class="costs"><thead><tr><th scope="col">Tool and plan</th><th scope="col" class="num">Score<small>result</small></th><th scope="col">Vendor fee per year</th><th scope="col">Your quote<small>$ per year</small></th><th scope="col">Infrastructure<small>$ per month</small></th><th scope="col">Staff time<small>hours per month</small></th><th scope="col" class="num">Known total<small>per year</small></th></tr></thead><tbody>
  ${OPTIONS.filter(o => !state.onlyPicked || compared().some(i => i.members.some(m => m.id === o.tool))).map(o => {
    const t = byId[o.tool], n = `${t.name}, ${o.plan}`, e = state.extra[o.id] ?? {}, s = toolJudge(t);
    const cell = (f, l) => `<td>${number(`data-extra="${esc(o.id)}" data-f="${f}"`, e[f], `${n}: ${l}`)}</td>`;
    return `<tr class="${t.baseline ? 'base' : ''}"><th scope="row">${esc(t.name)}<small>${esc(o.plan)}</small></th><td class="num">${s.score ?? '–'}<small>${s.label}</small></td><td data-fee="${esc(o.id)}"></td>${cell('quote', 'your quote per year')}${cell('infra', 'infrastructure per month')}${cell('hours', 'staff hours per month')}<td class="num" data-total="${esc(o.id)}"></td></tr>`;
  }).join('')}</tbody></table></div>
  <p>Blank infrastructure or staff time counts as "not estimated", not as zero. Open-source tools have no license fee but still cost money to run. A Fabric capacity is shared by everything that runs on it, including Power BI, so only part of it may belong to data integration. Confirm every figure with the vendor before budgeting.</p>`;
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
const RANK = { yes: 3, partial: 2, no: 1, unknown: 0 };
const WORD = { yes: 'Supported', partial: 'Partial', no: 'Absent', unknown: 'Not verified' };
const prose = items => items.map(([text, src]) => `${esc(text)} ${link(src)}`).join(' ');
// Points earned and available in each group, with the current weights.
function breakdown(t) {
  return GROUPS.map(g => {
    const ks = g.keys.filter(k => state.weights[k] > 0);
    const max = ks.reduce((s, k) => s + state.weights[k], 0);
    const got = ks.reduce((s, k) => s + state.weights[k] * POINTS[rating(t, k)[0]], 0);
    return { name: g.name, got, max, open: ks.filter(k => rating(t, k)[0] === 'unknown').length };
  });
}
function versus(t) {
  if (t.baseline) return '';
  const diff = keys.map(k => ({ k, a: rating(t, k)[0], b: rating(baseline, k)[0] })).filter(d => d.a !== d.b && d.a !== 'unknown' && d.b !== 'unknown');
  const list = (ds, none) => ds.length ? `<ul>${ds.map(d => `<li><strong>${esc(criteria[d.k])}:</strong> ${WORD[d.a]} here, ${WORD[d.b]} in ${esc(baseline.name)}.</li>`).join('')}</ul>` : `<p>${none}</p>`;
  return `<h3>Compared with ${esc(baseline.name)}</h3><p>Only criteria verified for both are compared.</p>
  <div class="two"><div><h4>Stronger than ${esc(baseline.name)}</h4>${list(diff.filter(d => RANK[d.a] > RANK[d.b]), 'No verified criterion where it beats Fabric.')}</div>
  <div><h4>Weaker than ${esc(baseline.name)}</h4>${list(diff.filter(d => RANK[d.a] < RANK[d.b]), 'No verified criterion where Fabric is stronger.')}</div></div>`;
}
function profiles() {
  const t = byId[state.profile], s = toolJudge(t), p = t.profile;
  const pick = (...r) => keys.filter(k => r.includes(rating(t, k)[0]));
  const bullets = (ks, none) => ks.length ? `<ul>${ks.map(k => { const [, text, src] = rating(t, k); return `<li><strong>${esc(criteria[k])}.</strong> ${esc(text)} ${link(src)}</li>`; }).join('')}</ul>` : `<p>${none}</p>`;
  const group = tier => `<h3>${TIERS[tier]}</h3>${tools.filter(x => x.tier === tier).map(x => `<button data-profile="${x.id}" aria-current="${x === t}">${esc(x.name)}</button>`).join('')}`;
  const news = market.filter(m => m.tools?.includes(t.id));
  view.innerHTML = `<label class="field picker-select">Tool<select id="profile-select">${opts(Object.fromEntries(tools.map(x => [x.id, x.name])), t.id)}</select></label>
  <div class="profile"><div class="picker">${Object.keys(TIERS).map(group).join('')}</div><article>
  <h2>${esc(t.name)}</h2><p class="meta">${esc(t.category)} · ${TIERS[t.tier]} · ${t.roles.map(r => ROLES[r]).join(', ')}${flags(item(t.id), t).map(f => ` · <strong>${f}</strong>`).join('')}</p><p class="lede">${esc(t.summary)}</p>
  <div class="scorecard"><div><span class="big">${s.score ?? '–'}</span><small>score out of 100${s.upper > s.score ? `, up to ${s.upper} if verified` : ''}</small></div><div>${badge(s)}<small>cutoff ${state.cutoff}; must reach Partial on ${esc(mustText())}</small></div></div>
  <p><small>${esc(DISCLAIMER)} Change the weights on the Landscape tab.</small></p>
  ${p ? `<h3>How it works</h3><p>${prose(p.about)}</p><h3>${t.baseline ? 'As the baseline' : `Alongside ${esc(baseline.name)}`}</h3><p>${prose(p.withFabric)}</p><h3>Watch for</h3><ul>${p.watch.map(w => `<li>${prose([w])}</li>`).join('')}</ul>` : ''}
  <h3>Where the score comes from</h3><div class="scroll"><table class="breakdown"><thead><tr><th scope="col">Group</th><th scope="col" class="num">Points</th><th scope="col">Share earned</th><th scope="col">Not verified</th></tr></thead><tbody>
  ${breakdown(t).map(g => `<tr><th scope="row">${esc(g.name)}</th>${g.max ? `<td class="num">${+g.got.toFixed(1)} of ${g.max}</td><td><span class="bar" role="img" aria-label="${Math.round(g.got / g.max * 100)}%"><span style="width:${g.got / g.max * 100}%"></span></span></td><td>${g.open || '–'}</td>` : '<td class="num">–</td><td colspan="2"><small>No weight</small></td>'}</tr>`).join('')}</tbody></table></div>
  ${versus(t)}
  <div class="two"><div><h3>Strengths</h3>${bullets(pick('yes'), 'None verified yet.')}</div><div><h3>Limits</h3>${bullets(pick('partial', 'no'), 'None recorded.')}</div></div>
  <h3>Ask the vendor</h3><p>${pick('unknown').length ? `Not verified, which does not mean "no": ${pick('unknown').map(k => esc(criteria[k])).join('; ')}.` : 'Every criterion has a source.'}</p>
  ${news.length ? `<h3>Recent news</h3><ul class="events">${news.map(m => `<li><time>${nice(m.date)}</time><div><strong>${esc(m.title)}</strong><p>${esc(m.text)} ${link(m.src)}</p></div></li>`).join('')}</ul>` : ''}
  <h3>Pricing</h3><div class="scroll"><table><thead><tr><th scope="col">Plan</th><th scope="col">Price</th><th scope="col">Basis</th><th scope="col">Notes</th></tr></thead><tbody>
  ${t.prices.map(p => `<tr><td>${esc(p.plan)}</td><td><strong>${priceText(p)}</strong></td><td>${p.kind === 'quote' ? 'Quote-only' : 'Vendor-published'}</td><td>${esc(p.note)} ${link(p.src)}</td></tr>`).join('')}</tbody></table></div>
  <p>Checked ${nice(checked)}.</p>
  </article></div>`;
}

/* Market and method */
function marketView() {
  view.innerHTML = `<h2>What changed in the market</h2><ul class="events">${market.map(m => `<li><time>${nice(m.date)}</time><div><h3>${esc(m.title)}</h3><p>${esc(m.text)} ${link(m.src)}</p></div></li>`).join('')}</ul>
  <h2>How to read this</h2>${METHOD.map(p => `<p>${esc(p)}</p>`).join('')}
  <h3>How each criterion is rated</h3><div class="scroll"><table><thead><tr><th scope="col">Criterion</th><th scope="col" class="num">Default weight</th><th scope="col">Supported</th><th scope="col">Partial</th><th scope="col">Absent</th></tr></thead><tbody>
  ${keys.map(k => `<tr><th scope="row">${esc(criteria[k])}${MUST.includes(k) ? '<small>must-have</small>' : ''}</th><td class="num">${WEIGHTS[k]}</td>${['yes', 'partial', 'no'].map(r => `<td>${esc(definitions[k][r])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <h2>Sources</h2><p>All checked ${nice(checked)}.</p><ul class="sources">${Object.values(sources).map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https:\/\/(www\.)?/, ''))}</a></li>`).join('')}</ul>`;
}
const METHOD = [
  `${baseline.name} is the baseline because the organization is considering moving its data platform to Microsoft. This briefing asks where Fabric is enough on its own, and which tools are worth adding to it or using instead. ${current.name} is shown as the tool in use today.`,
  'Every tool, Fabric included, is rated against the same fixed definitions, listed below. Ratings come from public vendor material, not hands-on testing.',
  `Scores weight each rating: Supported earns full points, Partial half, and Absent or Not verified none. "Up to" shows the score if every unverified rating turned out to be supported. A tool is considered when it reaches the cutoff and at least Partial on ${mustText()}. A must-have that is not verified shows "Verify first".`,
  `The default weights favor connectors to current systems, SQL, Python and PySpark, APIs and AI, as the team chose. HIPAA terms carry no weight because compliance review happens for every tool anyway; they are still shown, and a tool with no BAA available is flagged. ${DISCLAIMER}`,
  'Prices are either published by the vendor or marked "Quote required". No price here is a third-party guess. Cost is kept out of the score.',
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
// Weight changes redraw the view but keep focus on the control that changed.
function rescore(focusSel) {
  state.openScoring = true;
  if (state.tab === 'landscape') rows(); else { VIEWS[state.tab](); $(focusSel)?.focus(); }
}
// The PDF needs the logo as PNG; draw the header logo (SVG or PNG) onto a canvas.
function logoPng() {
  const img = document.querySelector('.logo');
  if (!img?.naturalWidth) return null;
  const c = document.createElement('canvas'), h = 240;
  c.height = h; c.width = Math.round(h * img.naturalWidth / img.naturalHeight);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { data: c.toDataURL('image/png'), ratio: c.width / h };
}
const report = () => ({ logo: logoPng(), tools, criteria, definitions, keys, groups: GROUPS, sources, checked: nice(checked), market: market.map(m => ({ ...m, date: nice(m.date) })), method: METHOD, TIERS, ROLES, items: compared(), plansFor, cost, byId, state, judge, toolJudge });

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.tab) show(d.tab);
  else if (d.why) why(...d.why.split('|'));
  else if ('close' in d) $('#detail').hidden = true;
  else if (d.profile) { state.profile = d.profile; show('profiles'); scrollTo(0, 0); }
  else if (d.sort) { state.dir = state.sort === d.sort ? -state.dir : (d.sort === 'name' ? 1 : -1); state.sort = d.sort; rows(); }
  else if (d.drop) { state.custom = state.custom.filter(x => x !== d.drop); if (state.custom.length < 2) state.picked = state.picked.map(p => p === 'stack-custom' ? '' : p); compare(); }
  else if (b.id === 'f-clear') { Object.assign(state, { q: '', tier: '', role: '', must: '', level: 'partial', show: '' }); landscape(); }
  else if (b.id === 'reset-weights') { state.weights = { ...WEIGHTS }; state.cutoff = CUTOFF; VIEWS[state.tab](); $('#reset-weights')?.focus(); }
  else if (b.id === 'pdf-full') fullReport(report());
  else if (b.id === 'pdf-short') shortReport(report());
});
// "toggle" does not bubble, so listen while it travels down.
document.addEventListener('toggle', e => { if (e.target.id === 'scoring') state.openScoring = e.target.open; }, true);
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset, n = t.value === '' ? null : Math.max(0, Number(t.value));
  if (t.id === 'f-q') { state.q = t.value; rows(); }
  else if (t.id === 'cutoff') { state.cutoff = Math.min(100, n ?? 0); rescore('#cutoff'); }
  else if (d.work) { state.work[d.work] = n ?? 0; state.preset = 'Custom'; const p = $('#preset'); if (![...p.options].some(o => o.value === 'Custom')) p.add(new Option('Custom', 'Custom')); p.value = 'Custom'; results(); }
  else if (d.assume) { state.assume[d.assume] = n ?? 0; results(); }
  else if (d.extra) { (state.extra[d.extra] ??= {})[d.f] = n; results(); }
  else if (t.id === 'rate') { state.rate = n; results(); }
});
document.addEventListener('change', e => {
  const t = e.target, f = { 'f-tier': 'tier', 'f-role': 'role', 'f-must': 'must', 'f-level': 'level', 'f-show': 'show' }[t.id];
  if (f) { state[f] = t.value; rows(); }
  else if (t.dataset.weight) { state.weights[t.dataset.weight] = Number(t.value); rescore(`[data-weight="${t.dataset.weight}"]`); }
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
$('#foot').textContent = `Public vendor information, checked ${nice(checked)}. ${DISCLAIMER} Confirm prices, features and HIPAA terms with each vendor.`;
show('landscape');

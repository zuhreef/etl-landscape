import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { ASSUMPTIONS, BAA_WARNING, DISCLAIMER, INPUTS, MUST, UNKNOWN_NOTE, WEAKEST, WEIGHTS, money, priceText, rating, vendorText } from './model.mjs';

// Muted shades of Keck Medicine of USC Cardinal and Gold, matching the app.
const NAVY = [124, 35, 38], BLUE = [90, 27, 29], GOLD = [216, 180, 90], BAND = [247, 242, 236], SOFT = [94, 86, 81], INK = [34, 28, 26], LINE = [221, 212, 204];
const FILL = { yes: [228, 242, 232], partial: [253, 241, 214], no: [249, 228, 226], unknown: [240, 242, 245] };
const TONE = { yes: [30, 107, 58], partial: [122, 82, 0], no: [143, 35, 27], unknown: SOFT };
const SHORT = { yes: 'Yes', partial: 'Partial', no: 'No', unknown: '?' };
const M = 54;

// The built-in PDF fonts only cover Latin-1.
const plain = s => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');

function report(title, subtitle, checked, logo) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  let y = M;
  const font = (size, color = INK, style = 'normal') => doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
  const api = {
    doc,
    cover() {
      doc.setFillColor(...NAVY).rect(0, 0, W, 120, 'F').setFillColor(...GOLD).rect(0, 120, W, 4, 'F');
      if (logo) { const h = 54, w = Math.min(h * logo.ratio, W - 2 * M); doc.addImage(logo.data, 'PNG', M, 60 - h / 2, w, h); }
      else font(13, [255, 255, 255], 'bold').text('Keck Medicine of USC', M, 66);
      font(28, NAVY, 'bold').text(title, W / 2, 290, { align: 'center' });
      font(14, BLUE).text(subtitle, W / 2, 316, { align: 'center' });
      doc.setDrawColor(...LINE).line(M, 342, W - M, 342);
      font(11, SOFT).text(['Prepared for Data Engineering leadership, Keck Medicine of USC', `Vendor information checked ${checked}`], W / 2, 385, { align: 'center', lineHeightFactor: 1.6 });
      font(9, SOFT, 'italic').text(doc.splitTextToSize('Prices and features change often. Confirm every figure, and all HIPAA terms, with the vendor before making a purchasing decision.', W - 2 * M - 60), W / 2, 480, { align: 'center' });
    },
    page(heading) {
      doc.addPage(); y = M + 10;
      font(17, NAVY, 'bold').text(plain(heading), M, y);
      doc.setDrawColor(...NAVY).setLineWidth(1.2).line(M, y + 8, W - M, y + 8).setDrawColor(...GOLD).setLineWidth(3).line(M, y + 10.5, M + 60, y + 10.5).setLineWidth(.5);
      doc.outline.add(null, heading, { pageNumber: doc.getNumberOfPages() });
      y += 28;
    },
    room(h) { if (y + h > H - 60) { doc.addPage(); y = M; } },
    head(t) { api.room(60); font(11.5, NAVY, 'bold').text(plain(t), M, y); y += 14; },
    text(t, size = 10) {
      const lines = font(size).splitTextToSize(plain(t), W - 2 * M);
      api.room(lines.length * size * 1.35);
      doc.text(lines, M, y, { lineHeightFactor: 1.35 }); y += lines.length * size * 1.35 + 7;
    },
    table(head, body, o = {}) {
      autoTable(doc, {
        startY: y, margin: { left: M, right: M, top: M, bottom: 54 }, head: [head.map(plain)], rowPageBreak: 'avoid',
        body: body.map(r => r.map(c => typeof c === 'string' ? plain(c) : c)),
        theme: 'grid', styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 4, textColor: INK, lineColor: LINE, lineWidth: .5, overflow: 'linebreak' },
        headStyles: { fillColor: BLUE, textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [251, 248, 245] }, ...o,
      });
      y = doc.lastAutoTable.finalY + 18;
    },
    save(name) {
      const n = doc.getNumberOfPages();
      for (let i = 2; i <= n; i++) { doc.setPage(i); font(8, SOFT).text(`${title}  |  Checked ${checked}`, M, H - 28); doc.text(`${i} of ${n}`, W - M, H - 28, { align: 'right' }); }
      doc.save(name);
    },
  };
  return api;
}

const mark = r => ({ content: SHORT[r], styles: { fillColor: FILL[r], textColor: TONE[r], fontStyle: 'bold', halign: 'center' } });
const legend = `Yes: supported, as defined for each criterion in the method section. Partial: narrower support. No: absent. ${UNKNOWN_NOTE}`;
const prices = t => t.prices.map(p => [p.plan, { content: plain(priceText(p)), styles: { fontStyle: 'bold' } }, p.kind === 'quote' ? 'Quote-only' : 'Vendor-published', p.note ?? '']);

const mustText = d => MUST.map(k => d.criteria[k]).join(' and ');
const RESULT = { consider: [30, 107, 58], verify: [122, 82, 0], below: SOFT };
const result = s => ({ content: s.label, styles: { textColor: RESULT[s.id], fontStyle: 'bold' } });
function weights(r, d) {
  const changed = d.keys.some(k => d.state.weights[k] !== WEIGHTS[k]);
  r.head('Weights used');
  r.text(changed ? 'The person who created this report changed some weights from the team defaults; both are shown.' : 'These are the team defaults. 0 shows a criterion without scoring it.', 9);
  r.table(['Group', 'Criterion', 'Weight', 'Default'], d.groups.flatMap(g => g.keys.map((k, i) => [i ? '' : g.name, d.criteria[k] + (MUST.includes(k) ? ' (must-have)' : ''), d.state.weights[k], WEIGHTS[k]])),
    { columnStyles: { 0: { cellWidth: 120, fontStyle: 'bold' }, 2: { halign: 'right' }, 3: { halign: 'right' } } });
}
function definitions(r, d) {
  r.head('How each criterion is rated');
  r.table(['Criterion', 'Supported', 'Partial', 'Absent'], d.keys.map(k => [{ content: d.criteria[k], styles: { fontStyle: 'bold' } }, ...['yes', 'partial', 'no'].map(x => d.definitions[k][x])]),
    { styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 3, textColor: INK, lineColor: LINE, lineWidth: .5 }, columnStyles: { 0: { cellWidth: 92 } } });
}

export function fullReport(d) {
  const r = report('ETL & ELT Tool Landscape', 'How the field compares with Microsoft Fabric', d.checked, d.logo);
  r.cover();
  const ranked = d.tools.map(t => ({ t, s: d.toolJudge(t) })).sort((a, b) => (b.t.baseline ?? 0) - (a.t.baseline ?? 0) || (b.s.score ?? -1) - (a.s.score ?? -1));
  r.page('Scores and results');
  r.text(`${d.tools.length} tools, scored out of 100 with the weights on the next page. A tool is considered when it scores at least ${d.state.cutoff} and reaches at least Partial on ${mustText(d)}. "Up to" is the score if every unverified rating turned out to be supported.`);
  r.text(DISCLAIMER, 9);
  r.table(['Tool', 'Score', 'Up to', 'Result', 'Note'], ranked.map(({ t, s }) => [{ content: t.name, styles: { fontStyle: 'bold' } }, s.score ?? '-', s.upper ?? '-', result(s), [t.baseline && 'Baseline', t.current && 'Current tool'].filter(Boolean).join(', ')]),
    { columnStyles: { 0: { cellWidth: 150 }, 1: { halign: 'right' }, 2: { halign: 'right' } } });
  weights(r, d);
  const matrix = (heading, ks) => {
    r.page(heading); r.text(legend, 8.5);
    r.table(['Tool', ...ks.map(k => `${d.criteria[k]} (${d.state.weights[k]})`)], ranked.map(({ t }) => [{ content: t.name, styles: { fontStyle: 'bold' } }, ...ks.map(k => mark(rating(t, k)[0]))]),
      { styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 4, textColor: INK, lineColor: LINE, lineWidth: .5, overflow: 'linebreak' }, columnStyles: { 0: { cellWidth: 92 } } });
  };
  const half = d.groups[0].keys.length + d.groups[1].keys.length;
  matrix('Ratings: Fabric and current systems', d.keys.slice(0, half));
  matrix('Ratings: building pipelines, AI and compliance', d.keys.slice(half));
  r.page('Published prices at a glance');
  r.text('Prices use different units and are not directly comparable. Use the cost calculator in the app to compare them for one workload.');
  r.table(['Tool', 'Plan', 'Price'], d.tools.flatMap(t => t.prices.map((p, i) => [{ content: i ? '' : t.name, styles: { fontStyle: 'bold' } }, p.plan, priceText(p)])), { styles: { font: 'helvetica', fontSize: 8, cellPadding: 3, textColor: INK, lineColor: LINE, lineWidth: .5 } });
  r.page('What changed in the market');
  r.table(['Date', 'Change', 'Why it matters'], d.market.map(m => [m.date, { content: plain(m.title), styles: { fontStyle: 'bold' } }, m.text]), { columnStyles: { 0: { cellWidth: 92 }, 1: { cellWidth: 150 } } });
  for (const t of d.tools) {
    r.page(t.name);
    r.text(`${t.category}. ${d.TIERS[t.tier]}. ${t.roles.map(x => d.ROLES[x]).join(', ')}.`, 9);
    r.text(t.summary);
    const s = d.toolJudge(t);
    r.text(`Score ${s.score ?? '-'} out of 100${s.upper > s.score ? `, up to ${s.upper} if verified` : ''}. Result: ${s.label}.`, 10);
    if (t.profile) {
      const prose = items => items.map(([x]) => x).join(' ');
      r.head('How it works'); r.text(prose(t.profile.about));
      r.head(t.baseline ? 'As the baseline' : 'Alongside Microsoft Fabric'); r.text(prose(t.profile.withFabric));
      r.head('Watch for'); t.profile.watch.forEach(([x]) => r.text('- ' + x));
    }
    r.head('Pricing'); r.table(['Plan', 'Price', 'Basis', 'Notes'], prices(t), { columnStyles: { 0: { cellWidth: 130 }, 1: { cellWidth: 120 }, 2: { cellWidth: 84 } } });
    r.head('Ratings');
    r.table(['Criterion', 'Rating', 'Why'], d.keys.map(k => { const [x, why] = rating(t, k); return [d.criteria[k], mark(x), why]; }), { columnStyles: { 0: { cellWidth: 140 }, 1: { cellWidth: 52 } }, styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 3.5, textColor: INK, lineColor: LINE, lineWidth: .5 } });
  }
  r.page('Method and sources');
  d.method.forEach(p => r.text(p));
  definitions(r, d);
  r.table(['Source'], Object.values(d.sources).map(u => [u]), { styles: { font: 'helvetica', fontSize: 6.5, cellPadding: 2, textColor: BLUE, lineColor: LINE, lineWidth: .3 } });
  r.save('etl-elt-landscape.pdf');
}

export function shortReport(d) {
  const { items, state } = d, names = items.map(i => i.name);
  const r = report('ETL & ELT Comparison', names.slice(1).length ? `${names[0]} and ${names.length - 1} alternative${names.length > 2 ? 's' : ''}` : names[0], d.checked, d.logo);
  r.cover();
  const even = first => Object.fromEntries([[0, { cellWidth: first, fontStyle: 'bold' }], ...items.map((_, i) => [i + 1, { cellWidth: (612 - 2 * M - first) / items.length }])]);
  r.page('Side by side');
  r.table(['', ...names], [
    ['What it is', ...items.map(i => i.stack ? i.members.map(m => m.name).join(' + ') : i.members[0].summary)],
    ['Score', ...items.map(i => { const s = d.judge(i); return `${s.score ?? '-'}${s.upper > s.score ? ` (up to ${s.upper})` : ''}`; })],
    [`Result (cutoff ${state.cutoff})`, ...items.map(i => result(d.judge(i)))],
  ], { columnStyles: even(140) });
  r.text(DISCLAIMER, 8.5);
  r.text(legend, 8.5);
  r.table(['Criterion (weight)', ...names], d.keys.map(k => [`${d.criteria[k]} (${state.weights[k]})`, ...items.map(i => mark(i.rate(k)[0]))]), { columnStyles: even(140) });
  if (items.some(i => i.stack)) r.text(`For stacks, each criterion uses the strongest tool, except ${[...WEAKEST].map(k => d.criteria[k]).join(', ')}, which use the weakest because every tool has to qualify.`, 8.5);
  weights(r, d);
  r.page('Reasons behind the ratings');
  for (const i of items) { r.head(i.name); r.table(['Criterion', 'Rating', 'Why'], d.keys.map(k => { const [x, why] = i.rate(k); return [d.criteria[k], mark(x), why]; }), { columnStyles: { 0: { cellWidth: 140 }, 1: { cellWidth: 52 } } }); }
  r.page('Estimated yearly cost');
  const entered = state.preset === 'Custom' || state.rate !== null || Object.values(state.extra).some(x => Object.values(x).some(v => v !== null)) || ASSUMPTIONS.some(a => state.assume[a.key] !== a.value);
  r.text(entered ? 'These estimates include figures entered by the person who created this report.' : `These estimates use the generic ${state.preset.toLowerCase()} workload. They do not reflect actual volumes at Keck.`);
  r.text(BAA_WARNING);
  const options = [...new Set(items.flatMap(d.plansFor))];
  r.table(['Tool and plan', 'Vendor fee', 'Infrastructure', 'Staff time', 'Known total', 'Basis'], options.map(o => {
    const e = d.cost(o), part = v => v === null ? 'Not estimated' : money(v);
    return [`${d.byId[o.tool].name}, ${o.plan}`, vendorText(e.vendor), part(e.infra), part(e.staff), e.total === null ? 'Not estimated' : money(e.total) + (e.complete ? '' : ' (partial)'), e.vendor.how];
  }), { columnStyles: { 0: { cellWidth: 105, fontStyle: 'bold' }, 5: { cellWidth: 135 } } });
  r.head('Workload');
  r.table(['Input', 'Value', 'Unit'], INPUTS.map(i => [i.label, state.work[i.key].toLocaleString('en-US'), i.unit]));
  r.head('Sizing assumptions');
  r.table(['Assumption', 'Value', 'Basis'], [...ASSUMPTIONS.map(a => [a.label, `${state.assume[a.key]} ${a.unit}`, state.assume[a.key] === a.value ? a.why : 'Entered by the user.']), ['Staff cost', state.rate === null ? 'Not set' : `$${state.rate} per hour`, state.rate === null ? 'Staff time is not estimated.' : 'Entered by the user.']]);
  r.page('Published prices');
  for (const t of new Set(items.flatMap(i => i.members))) { r.head(t.name); r.table(['Plan', 'Price', 'Basis', 'Notes'], prices(t), { columnStyles: { 0: { cellWidth: 130 }, 1: { cellWidth: 120 }, 2: { cellWidth: 84 } } }); }
  r.page('Method'); d.method.forEach(p => r.text(p));
  definitions(r, d);
  r.text('The app and the full report list every source.');
  r.save('etl-elt-comparison.pdf');
}

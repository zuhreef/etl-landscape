import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { ASSUMPTIONS, BAA_WARNING, HEALTH, INPUTS, LABEL, WEAKEST, money, priceText, rating, vendorText } from './model.mjs';

const NAVY = [31, 56, 100], BLUE = [46, 92, 138], BAND = [237, 242, 249], SOFT = [88, 98, 115], INK = [29, 36, 48], LINE = [207, 216, 230];
const FILL = { yes: [228, 242, 232], partial: [253, 241, 214], no: [249, 228, 226], unknown: [240, 242, 245] };
const TONE = { yes: [30, 107, 58], partial: [122, 82, 0], no: [143, 35, 27], unknown: SOFT };
const SHORT = { yes: 'Yes', partial: 'Partial', no: 'No', unknown: '?' };
const M = 54;

// The built-in PDF fonts only cover Latin-1.
const plain = s => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');

function report(title, subtitle, checked) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  let y = M;
  const font = (size, color = INK, style = 'normal') => doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
  const api = {
    doc,
    cover() {
      font(28, NAVY, 'bold').text(title, W / 2, 290, { align: 'center' });
      font(14, BLUE).text(subtitle, W / 2, 316, { align: 'center' });
      doc.setDrawColor(...LINE).line(M, 342, W - M, 342);
      font(11, SOFT).text(['Prepared for Data Engineering leadership, Keck Medicine of USC', `Vendor information checked ${checked}`], W / 2, 385, { align: 'center', lineHeightFactor: 1.6 });
      font(9, SOFT, 'italic').text(doc.splitTextToSize('Prices and features change often. Confirm every figure, and all HIPAA terms, with the vendor before making a purchasing decision.', W - 2 * M - 60), W / 2, 480, { align: 'center' });
    },
    page(heading) {
      doc.addPage(); y = M + 10;
      font(17, NAVY, 'bold').text(plain(heading), M, y);
      doc.setDrawColor(...NAVY).setLineWidth(1.2).line(M, y + 8, W - M, y + 8).setLineWidth(.5);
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
        headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [250, 251, 253] }, ...o,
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
const legend = 'Yes: supported at a level comparable to Talend, or clearly stated by the vendor. Partial: narrower support. No: absent. ?: no public evidence found, which does not mean the feature is missing.';
const prices = t => t.prices.map(p => [p.plan, { content: plain(priceText(p)), styles: { fontStyle: 'bold' } }, p.kind === 'quote' ? 'Quote-only' : 'Vendor-published', p.note ?? '']);

export function fullReport(d) {
  const r = report('ETL & ELT Tool Landscape', 'How the field compares with Talend', d.checked);
  r.cover();
  const matrix = (heading, ks, intro) => {
    r.page(heading); r.text(intro); r.text(legend, 8.5);
    r.table(['Tool', ...ks.map(k => d.criteria[k])], d.tools.map(t => [{ content: t.name, styles: { fontStyle: 'bold' } }, ...ks.map(k => mark(rating(t, k)[0]))]),
      { styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 4, textColor: INK, lineColor: LINE, lineWidth: .5, overflow: 'linebreak' }, columnStyles: { 0: { cellWidth: 92 } } });
  };
  matrix('Capabilities compared with Talend', d.general, `${d.tools.length} tools, rated against Talend Data Fabric from public vendor material.`);
  matrix('Healthcare and platform fit', HEALTH, 'BAA means the vendor publicly states that it will sign a HIPAA Business Associate Agreement. Conditions often apply; see each profile.');
  r.page('Published prices at a glance');
  r.text('Prices use different units and are not directly comparable. Use the cost calculator in the app to compare them for one workload.');
  r.table(['Tool', 'Plan', 'Price'], d.tools.flatMap(t => t.prices.map((p, i) => [{ content: i ? '' : t.name, styles: { fontStyle: 'bold' } }, p.plan, priceText(p)])), { styles: { font: 'helvetica', fontSize: 8, cellPadding: 3, textColor: INK, lineColor: LINE, lineWidth: .5 } });
  r.page('What changed in the market');
  r.table(['Date', 'Change', 'Why it matters'], d.market.map(m => [m.date, { content: plain(m.title), styles: { fontStyle: 'bold' } }, m.text]), { columnStyles: { 0: { cellWidth: 92 }, 1: { cellWidth: 150 } } });
  for (const t of d.tools) {
    r.page(t.name);
    r.text(`${t.category}. ${d.TIERS[t.tier]}. ${t.roles.map(x => d.ROLES[x]).join(', ')}.`, 9);
    r.text(t.summary);
    r.head('Pricing'); r.table(['Plan', 'Price', 'Basis', 'Notes'], prices(t), { columnStyles: { 0: { cellWidth: 130 }, 1: { cellWidth: 120 }, 2: { cellWidth: 84 } } });
    r.head('Compared with Talend');
    r.table(['Criterion', 'Rating', 'Why'], Object.keys(d.criteria).map(k => { const [x, why] = rating(t, k); return [d.criteria[k], mark(x), why]; }), { columnStyles: { 0: { cellWidth: 140 }, 1: { cellWidth: 52 } }, styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 3.5, textColor: INK, lineColor: LINE, lineWidth: .5 } });
  }
  r.page('Method and sources');
  d.method.forEach(p => r.text(p));
  r.table(['Source'], Object.values(d.sources).map(u => [u]), { styles: { font: 'helvetica', fontSize: 6.5, cellPadding: 2, textColor: BLUE, lineColor: LINE, lineWidth: .3 } });
  r.save('etl-elt-landscape.pdf');
}

export function shortReport(d) {
  const { items, state } = d, names = items.map(i => i.name);
  const r = report('ETL & ELT Comparison', names.slice(1).length ? `Talend and ${names.length - 1} alternative${names.length > 2 ? 's' : ''}` : 'Talend', d.checked);
  r.cover();
  const even = first => Object.fromEntries([[0, { cellWidth: first, fontStyle: 'bold' }], ...items.map((_, i) => [i + 1, { cellWidth: (612 - 2 * M - first) / items.length }])]);
  r.page('Side by side');
  r.table(['', ...names], [['What it is', ...items.map(i => i.stack ? i.members.map(m => m.name).join(' + ') : i.members[0].summary)]], { columnStyles: even(140) });
  r.text(legend, 8.5);
  r.table(['Criterion', ...names], Object.keys(d.criteria).map(k => [d.criteria[k], ...items.map(i => mark(i.rate(k)[0]))]), { columnStyles: even(140) });
  if (items.some(i => i.stack)) r.text(`For stacks, capabilities use the strongest tool. ${[...WEAKEST].map(k => d.criteria[k]).join(', ')} use the weakest, because every tool has to qualify.`, 8.5);
  r.page('Reasons behind the ratings');
  for (const i of items) { r.head(i.name); r.table(['Criterion', 'Rating', 'Why'], Object.keys(d.criteria).map(k => { const [x, why] = i.rate(k); return [d.criteria[k], mark(x), why]; }), { columnStyles: { 0: { cellWidth: 140 }, 1: { cellWidth: 52 } } }); }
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
  r.text('The app and the full report list every source.');
  r.save('etl-elt-comparison.pdf');
}

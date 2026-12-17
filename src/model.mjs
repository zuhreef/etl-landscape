// Stack ratings and cost estimates. No DOM access, so it can be tested in Node.

export const LABEL = { yes: 'Supported', partial: 'Partial', no: 'Absent', unknown: 'Not verified' };
export const UNKNOWN_NOTE = '"?" means "not verified", not "no". No public evidence was found in the pages checked, so ask the vendor.';
export const DISCLAIMER = "Scores reflect the team's chosen weights and public vendor documentation. They are not a recommendation or a test result.";

// Criteria shown together. Every criterion belongs to exactly one group.
export const GROUPS = [
  { name: 'Microsoft platform', keys: ['fabric'] },
  { name: 'Current systems', keys: ['sql', 'health', 'redshift', 'snowflake', 'hybrid'] },
  { name: 'Building pipelines', keys: ['code', 'api', 'cdc', 'quality', 'spark', 'visual'] },
  { name: 'AI', keys: ['aidev', 'aipipe'] },
  { name: 'Compliance', keys: ['baa', 'phi'] },
];

// Defaults agreed with the team. 0 shows a criterion without scoring it.
export const WEIGHTS = {
  fabric: 5, code: 5, sql: 5, health: 5, api: 5,
  aidev: 4, aipipe: 4, cdc: 4, redshift: 4, snowflake: 4, hybrid: 4,
  quality: 3, spark: 2, visual: 1, baa: 0, phi: 0,
};
// A tool must reach at least Partial on these to be considered.
export const MUST = ['fabric'];
export const CUTOFF = 60;
export const POINTS = { yes: 1, partial: 0.5, no: 0, unknown: 0 };
export const STATUS = {
  consider: { id: 'consider', label: 'Consider' },
  verify: { id: 'verify', label: 'Verify first' },
  below: { id: 'below', label: 'Below threshold' },
};

export const STACKS = [
  { id: 'stack-fabric-dbt', name: 'Fabric + dbt', members: ['fabric', 'dbt'] },
  { id: 'stack-fabric-fivetran', name: 'Fabric + Fivetran', members: ['fabric', 'fivetran'] },
  { id: 'stack-fabric-informatica', name: 'Fabric + Informatica', members: ['fabric', 'informatica'] },
];

export const rating = (tool, key) => tool.ratings[key] ?? ['unknown', 'No evidence found in the pages checked.', null];

// One capable tool is enough for most criteria. For these, every tool in the stack must qualify:
// each one may touch patient data, and each one has to work with Fabric.
export const WEAKEST = new Set(['fabric', 'baa', 'phi']);
const ORDER = ['no', 'unknown', 'partial', 'yes'];

export function stackRating(members, key) {
  const rated = members.map(t => ({ t, r: rating(t, key) }));
  const rank = x => ORDER.indexOf(x.r[0]);
  const pick = rated.reduce((a, b) => (WEAKEST.has(key) ? rank(b) < rank(a) : rank(b) > rank(a)) ? b : a);
  return [pick.r[0], `${pick.t.name}: ${pick.r[1]}`, pick.r[2]];
}

// rate: key => [rating, why, source]. Score out of 100; upper counts every unverified rating as Supported.
export function score(rate, weights) {
  const keys = Object.keys(weights).filter(k => weights[k] > 0);
  const total = keys.reduce((s, k) => s + weights[k], 0);
  if (!total) return { score: null, upper: null };
  const pct = f => Math.round(keys.reduce((s, k) => s + weights[k] * f(rate(k)[0]), 0) / total * 1000) / 10;
  return { score: pct(r => POINTS[r]), upper: pct(r => r === 'unknown' ? 1 : POINTS[r]) };
}

export function status(rate, weights, cutoff, must = MUST) {
  const s = score(rate, weights), held = must.map(k => rate(k)[0]);
  if (held.includes('no') || s.score === null || s.upper < cutoff) return { ...STATUS.below, ...s };
  if (held.includes('unknown')) return { ...STATUS.verify, ...s };
  return { ...(s.score >= cutoff ? STATUS.consider : STATUS.below), ...s };
}

export const INPUTS = [
  { key: 'gb', label: 'Data moved', unit: 'GB per month' },
  { key: 'rows', label: 'Rows changed', unit: 'million per month' },
  { key: 'sources', label: 'Source connections', unit: 'connections' },
  { key: 'seats', label: 'Developers', unit: 'people' },
  { key: 'jobHours', label: 'Job run time', unit: 'hours per month' },
  { key: 'runs', label: 'Task runs', unit: 'per month' },
];
export const PRESETS = {
  Small: { gb: 10, rows: 4, sources: 3, seats: 2, jobHours: 30, runs: 1000 },
  Medium: { gb: 100, rows: 50, sources: 8, seats: 4, jobHours: 200, runs: 10000 },
  Large: { gb: 1000, rows: 500, sources: 25, seats: 10, jobHours: 1000, runs: 50000 },
};
// Sizing choices that change the result. Shown next to it and editable.
export const ASSUMPTIONS = [
  { key: 'cu', label: 'Fabric capacity size', unit: 'capacity units (CUs)', value: 8, why: 'Placeholder: an F8 capacity. Size it from a trial; Copilot needs F2 or larger.' },
  { key: 'dpu', label: 'AWS Glue size', unit: 'DPUs per job', value: 10, why: "Glue's default for Spark jobs; the minimum is 2." },
  { key: 'vcore', label: 'Data Factory data flow size', unit: 'vCores', value: 8, why: "Microsoft's minimum cluster." },
  { key: 'dbu', label: 'Databricks usage', unit: 'DBUs per job hour', value: 4, why: 'Placeholder. Depends on the cluster; replace with a measured value.' },
  { key: 'vcpu', label: 'Openflow runtime size', unit: 'vCPUs', value: 4, why: 'One medium runtime.' },
  { key: 'alwaysOn', label: 'Always-on services', unit: 'hours per month', value: 730, why: 'Running all month.' },
];

const exact = (month, how) => ({ kind: 'calculated', year: month * 12, how });
const floor = (month, how) => ({ kind: 'floor', year: month * 12, how });
const quote = how => ({ kind: 'quote', how });

// Vendor fees only. `a` holds the sizing assumptions above.
export const OPTIONS = [
  { tool: 'fabric', plan: 'Pay as you go', cost: (w, a) => exact(a.cu * 0.18 * a.alwaysOn, '$0.18 per CU-hour while the capacity runs. OneLake storage is extra.') },
  { tool: 'fabric', plan: 'Reserved, 1 year', cost: (w, a) => exact(a.cu * 938 / 12, '$938 per CU per year. OneLake storage is extra.') },
  { tool: 'talend-data-fabric', plan: 'Data Fabric', cost: () => quote('No public price.') },
  { tool: 'qlik-talend-cloud', plan: 'Starter', cost: w => w.gb <= 50 ? exact(500, '$6,000 per year for up to 50 GB a month.') : quote('Starter stops at 50 GB a month; larger plans are quote-only.') },
  { tool: 'informatica', plan: 'Cloud Data Integration', cost: () => quote('No public price.') },
  { tool: 'fivetran', plan: 'Standard', cost: w => w.rows <= 0.5 ? exact(0, 'Within the free plan, if rows are counted as monthly active rows.') : quote("Per-row rates are only in Fivetran's estimator. Annual contracts start at $12,000.") },
  { tool: 'airbyte', plan: 'Core, self-hosted', cost: () => exact(0, 'No license fee. You run the servers.') },
  { tool: 'airbyte', plan: 'Cloud', cost: w => {
    const credits = w.gb * 5;
    if (credits <= 5) return exact(20, 'Standard: 5 credits, about 1 GB.');
    const pack = [[40, 189], [100, 449], [250, 999], [500, 1799], [1000, 3199], [2000, 4999]].find(p => credits <= p[0]);
    return pack ? exact(pack[1], `Plus: ${pack[0].toLocaleString('en-US')}-credit package, assuming 5 credits per GB.`) : quote('Above the largest published package.');
  } },
  { tool: 'dbt', plan: 'Core, self-hosted', cost: () => exact(0, 'No license fee. Warehouse compute is extra.') },
  { tool: 'dbt', plan: 'Starter', cost: w => w.seats <= 5 ? floor(100 * w.seats, '$100 per user. Going over 15,000 models a month costs extra.') : quote('Starter stops at 5 users.') },
  { tool: 'sqlmesh', plan: 'Open source', cost: () => exact(0, 'No license fee. Warehouse compute is extra.') },
  { tool: 'dlt', plan: 'Library, self-hosted', cost: () => exact(0, 'No license fee. You run it.') },
  { tool: 'dlt', plan: 'dltHub', cost: w => exact(10 * w.jobHours, '$10 per runtime hour on the smallest size.') },
  { tool: 'estuary', plan: 'Cloud', cost: w => {
    const gb = w.gb * 2, connectors = w.sources + 1;
    if (gb <= 10 && connectors <= 2) return exact(0, 'Within the free plan.');
    if (gb > 4096 || connectors > 14) return quote('Above 4 TB counted or 14 connectors, pricing is by quote.');
    return exact(gb * 0.5 + Math.min(connectors, 6) * 100 + Math.max(connectors - 6, 0) * 50, '$0.50 per GB, counted in and out, plus connectors including one destination.');
  } },
  { tool: 'aws-glue', plan: 'ETL jobs', cost: (w, a) => exact(w.jobHours * a.dpu * 0.44, '$0.44 per DPU-hour. Catalog, crawlers and S3 are extra.') },
  { tool: 'azure-data-factory', plan: 'Data flows', cost: (w, a) => exact(w.jobHours * a.vcore * 0.27325 + w.runs / 1000, '$0.27325 per vCore-hour plus $1 per 1,000 runs. Copy activities are extra.') },
  { tool: 'databricks-lakeflow', plan: 'Data engineering', cost: (w, a) => floor(w.jobHours * a.dbu * 0.15, 'From $0.15 per DBU. Cloud servers may be extra.') },
  { tool: 'snowflake-openflow', plan: 'In your own cloud', cost: (w, a) => floor(0.0225 * a.vcpu * a.alwaysOn * 4, '0.0225 credits per vCPU-hour at $4 per credit (Business Critical). AWS, ingestion and Oracle licensing are extra.') },
  { tool: 'matillion', plan: 'Teams or Scale', cost: () => quote('Credit price is not published.') },
  { tool: 'stitch', plan: 'Smallest published fit', cost: w => {
    if (w.rows <= 5) return exact(100, 'Standard, 5 million rows.');
    if (w.rows <= 100) return exact(1500, 'Advanced, 100 million rows. A Standard row tier may cost less; its price was not captured.');
    return w.rows <= 1000 ? exact(3000, 'Premium, 1 billion rows.') : quote('Above the largest published plan.');
  } },
  { tool: 'hevo', plan: 'Smallest published fit', cost: w => {
    if (w.rows <= 1) return exact(0, 'Free plan, limited connectors.');
    if (w.rows <= 5) return exact(265, 'Starter, 5 million events, billed annually.');
    return w.rows <= 20 ? exact(750, 'Professional, 20 million events, billed annually.') : quote('Prices above 20 million events were not shown.');
  } },
  { tool: 'matia', plan: 'Starter', cost: () => floor(1250, 'Starting price. The included volume is not stated.') },
  { tool: 'coalesce', plan: 'Starter', cost: w => w.seats <= 4 ? exact(150 * w.seats, '$150 per user, billed annually.') : quote('Starter stops at 4 users.') },
  { tool: 'airflow', plan: 'Open source', cost: () => exact(0, 'No license fee. You run the servers.') },
  { tool: 'airflow', plan: 'AWS MWAA, small', cost: (w, a) => floor(0.49 * a.alwaysOn, '$0.49 per hour. Extra workers and storage cost more.') },
  { tool: 'dagster', plan: 'Open source', cost: () => exact(0, 'No license fee. You run the servers.') },
  { tool: 'dagster', plan: 'Starter', cost: w => w.seats <= 3 ? floor(100 + 0.035 * w.runs, '$100 plus $0.035 per task run. Hosted compute is extra.') : quote('Starter stops at 3 users.') },
].map(o => ({ ...o, id: `${o.tool}/${o.plan}` }));

// extra: { [optionId]: { quote, infra, hours } }, all user-supplied. A blank stays "not estimated", never $0.
export function estimate(option, workload, assumptions, extra = {}, rate) {
  const mine = extra[option.id] ?? {};
  const given = v => Number.isFinite(v) && v >= 0;
  const vendor = given(mine.quote) ? { kind: 'user', year: mine.quote, how: 'User-supplied figure.' } : option.cost(workload, assumptions);
  const infra = given(mine.infra) ? mine.infra * 12 : null;
  const staff = given(mine.hours) && given(rate) ? mine.hours * rate * 12 : null;
  const parts = [vendor.kind === 'quote' ? null : vendor.year, infra, staff];
  const known = parts.filter(p => p !== null);
  return { vendor, infra, staff, total: known.length ? known.reduce((a, b) => a + b, 0) : null, complete: known.length === 3 && vendor.kind !== 'floor' };
}

export const BAA_WARNING = 'The plans priced here may not include a HIPAA BAA. Estuary and Coalesce, for example, offer one only on higher, quote-only plans. Check the BAA terms before using any price for patient data.';

export const money = n => '$' + Math.round(n).toLocaleString('en-US');
export function priceText(p) {
  if (p.kind === 'quote') return 'Quote required';
  const n = p.amount.toLocaleString('en-US', { minimumFractionDigits: p.amount % 1 && p.amount * 10 % 1 === 0 ? 2 : 0, maximumFractionDigits: 5 });
  return p.unit.startsWith('credit per') ? `${n} ${p.unit.replace('credit', 'credits')}` : p.amount === 0 ? 'Free' : `$${n} per ${p.unit.replaceAll('/', ' per ')}`;
}
export const vendorText = v => v.kind === 'quote' ? 'Quote required' : (v.kind === 'floor' ? 'From ' : '') + money(v.year);

// Bundles everything into one offline file: dist/etl-landscape.html
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = p => fileURLToPath(new URL('../' + p, import.meta.url));
const stub = { name: 'stub', setup(b) {
  // jsPDF's optional HTML and SVG renderers are never used here.
  b.onResolve({ filter: /^(html2canvas|dompurify|canvg)$/ }, a => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export default {}' }));
} };
const { outputFiles } = await build({ entryPoints: [path('src/app.mjs')], bundle: true, minify: true, format: 'iife', target: 'es2022', charset: 'utf8', write: false, plugins: [stub] });
const js = outputFiles[0].text.replaceAll('</script', '<\\/script');
// The Keck logo is optional: put the official file at assets/logo.svg or assets/logo.png.
const TYPES = { svg: 'image/svg+xml', png: 'image/png' };
const logoExt = Object.keys(TYPES).find(e => existsSync(path('assets/logo.' + e)));
const logo = logoExt ? `<img class="logo" alt="Keck Medicine of USC" src="data:${TYPES[logoExt]};base64,${readFileSync(path('assets/logo.' + logoExt)).toString('base64')}">` : '';
const html = readFileSync(path('src/index.html'), 'utf8')
  .replace('/*CSS*/', () => readFileSync(path('src/style.css'), 'utf8'))
  .replace('<!--LOGO-->', () => logo)
  .replace('/*JS*/', () => js);
mkdirSync(path('dist'), { recursive: true });
writeFileSync(path('dist/etl-landscape.html'), html);
console.log(logo ? `Logo: assets/logo.${logoExt}` : "No logo: add assets/logo.svg or assets/logo.png");
console.log(`dist/etl-landscape.html ${(html.length / 1024).toFixed(0)} KB`);

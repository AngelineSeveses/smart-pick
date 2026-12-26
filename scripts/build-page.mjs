// Usage: node scripts/build-page.mjs
// Packs everything into lucky-6.html, one file that opens with a double-click.
import { readFileSync, writeFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Each file becomes a function returning its exports, so names cannot clash.
const order = ['engine', 'stats', 'data', 'history', 'app'];
const pack = (name) => {
  const names = [];
  const body = read(`src/${name}.js`)
    .replace(/^import \* as (\w+) from '\.\/(\w+)\.js';$/gm, 'const $1 = $$$2;')
    .replace(/^import (\{[^}]*\}) from '\.\/(\w+)\.js';$/gm, 'const $1 = $$$2;')
    .replace(/^export (const|function) (\w+)/gm, (_, kind, id) => (names.push(id), `${kind} ${id}`));
  if (/^(import|export)\b/m.test(body)) throw new Error(`Unhandled import or export in ${name}.js`);
  return `const $${name} = (() => {\n${body}\nreturn { ${names.join(', ')} };\n})();`;
};
const script = order.map(pack).join('\n').replaceAll('</script', '<\\/script');
const page = read('index.html')
  .replace('<link rel="stylesheet" href="src/styles.css">', () => `<style>\n${read('src/styles.css')}</style>`)
  .replace('<script type="module" src="src/app.js"></script>', () => `<script type="module">\n${script}\n</script>`);
if (/(src|href)="src\//.test(page)) throw new Error('A file was not packed');
writeFileSync(new URL('../lucky-6.html', import.meta.url), page);
console.log(`lucky-6.html ${(page.length / 1024).toFixed(0)} KB`);

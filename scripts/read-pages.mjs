// Usage: node scripts/read-pages.mjs <folder of saved pages> data/<new file>.csv
// Turns saved LottoResulta year pages (https://lottoresulta.com/6-42-lotto/history/2026,
// one per game per year) into the CSV that build-data.mjs reads.
// Stops on anything it does not fully recognise; it never guesses a number.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SLUGS = { 42: 'lotto-642', 45: 'mega-lotto-645', 49: 'super-lotto-649', 55: 'grand-lotto-655', 58: 'ultra-lotto-658' };
const [folder, out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/read-pages.mjs <folder> data/<new file>.csv');

const text = (html) => html.replace(/<!--.*?-->|<[^>]+>/gs, '').trim();
const draws = new Map();
const pages = readdirSync(folder).filter((name) => name.endsWith('.html')).sort();
for (const name of pages) {
  const html = readFileSync(join(folder, name), 'utf8');
  const table = html.match(/<table.*?<\/table>/gs)?.find((t) => text(t.split('</thead>')[0]) === 'DateWinning numbersJackpot');
  if (!table) throw new Error(`${name}: no "Every draw" table`);
  for (const row of table.split('<tbody>')[1].match(/<tr.*?<\/tr>/gs)) {
    const [, game, date] = row.match(/href="\/6-(\d\d)-lotto\/(\d{4}-\d\d-\d\d)\/9pm"/) ?? [];
    const balls = text(row.match(/<td.*?<\/td>/s)?.[0] ?? '');
    const shown = Date.parse(`${text(row.match(/<th scope="row".*?<\/th>/s)?.[0] ?? '')} UTC`);
    if (!SLUGS[game] || !/^\d{12}$/.test(balls) || shown !== Date.parse(date)) throw new Error(`${name}: unreadable row: ${text(row)}`);
    const numbers = balls.match(/../g).join('-');
    const key = `${SLUGS[game]},${date}`;
    if (draws.has(key) && draws.get(key).numbers !== numbers) throw new Error(`Two results for ${key}`);
    draws.set(key, { numbers, url: `https://lottoresulta.com/6-${game}-lotto/history/${date.slice(0, 4)}` });
  }
}
const lines = [...draws].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, { numbers, url }]) => `${key},${numbers},${url}`);
writeFileSync(out, `lottery_slug,draw_date,winning_numbers,source_url\n${lines.join('\n')}\n`);
console.log(`${draws.size} draws from ${pages.length} pages -> ${out}`);

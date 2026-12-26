// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A file as one line, so a name is found wherever the wrapping put it.
 *
 * These are prose files wrapped at eighty columns, and "Alexander Holm" is
 * split across two of them in one of them today. The fact is the same; only
 * the line break is not.
 */
function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8').replace(/\s+/g, ' ');
}

const README = read('README.md');
const HTML = read('index.html');
const CREDITS = read('public/samples/piano/CREDITS.md');

/**
 * Everything this project ships that somebody else made, and everything it
 * names that somebody else sells.
 *
 * Both are the same kind of mistake to make twice: a credit is easy to lose
 * in a rewrite, and a competitor's name is easy to reach for when explaining
 * what a control does. Neither belongs to the code, so neither has anywhere
 * else to be checked.
 */
describe('what the project says about other people', () => {
  it('names no trainer it is competing with', () => {
    // A control explained by naming a paid product tells a reader who has
    // never seen it nothing, and puts that product's name in a page it has
    // no business being on.
    for (const [where, text] of [
      ['README.md', README],
      ['docs/features.md', read('docs/features.md')],
      ['index.html', HTML],
    ] as const) {
      expect(text, where).not.toMatch(/piano\s*marvel/i);
      expect(text, where).not.toMatch(/sight\s*reading\s*factory/i);
    }
  });

  it('credits the piano it ships, where the licence is stated', () => {
    // Attribution is a condition of CC BY, so it belongs beside the project's
    // own licence rather than only in a file next to the recordings - which
    // is where it was, and which nobody reading the licence would find.
    const licence = README.slice(README.lastIndexOf('## Licence'));
    expect(licence).toContain('Salamander Grand Piano V3');
    expect(licence).toContain('Alexander Holm');
    expect(licence).toContain('creativecommons.org/licenses/by/3.0/');
  });

  it('names the engraver it ships, and carries the licences it is under', () => {
    // The LGPL asks for the notice and for the text of itself and of the GPL
    // it adds to, and `public` is what goes to the site as it stands.
    const licence = README.slice(README.lastIndexOf('## Licence'));
    expect(licence).toContain('Verovio');
    expect(licence).toContain('GNU Lesser General Public License');
    expect(licence).toContain('(public/licenses/verovio.txt)');
    const notice = read('public/licenses/verovio.txt');
    expect(notice).toContain('GNU Lesser General Public License');
    expect(notice).toContain('https://github.com/rism-digital/verovio');
    expect(notice).toContain('lgpl-3.0.txt');
    expect(notice).toContain('gpl-3.0.txt');
    expect(read('public/licenses/lgpl-3.0.txt')).toMatch(/^ GNU LESSER GENERAL PUBLIC LICENSE Version 3/);
    expect(read('public/licenses/gpl-3.0.txt')).toMatch(/^ GNU GENERAL PUBLIC LICENSE Version 3/);
  });

  it('states the licence the engraver was published under, and not an older version of it', () => {
    // It has changed between two versions of Verovio: "or later" up to 6.3.0, and not since.
    const { license } = JSON.parse(read('node_modules/verovio/package.json')) as { license: string };
    expect(license).toMatch(/^LGPL-3\.0-(only|or-later)$/);
    const orLater = license.endsWith('or-later');
    expect(README.slice(README.lastIndexOf('## Licence')).includes('version 3 or later')).toBe(orLater);
    expect(read('public/licenses/verovio.txt').includes('version 3 or later')).toBe(orLater);
  });

  it('carries the terms of what is inside the engraver, for the version of it that is shipped', () => {
    const { version } = JSON.parse(read('node_modules/verovio/package.json')) as { version: string };
    const inside = read('public/licenses/inside-verovio.txt');
    // Another version may be built with other parts: read its
    // THIRD_PARTY_NOTICES.md again before this is made to say its number.
    expect(inside).toContain(`Verovio ${version},`);
    for (const part of ['HarfBuzz', 'WOFF2', 'Brotli', 'nlohmann/json', 'midifile', 'pugixml', 'Tuning Library', 'miniz-cpp', 'CRC', 'Leipzig', 'Bravura', 'Tinos']) {
      expect(inside, part).toContain(part);
    }
    expect(inside).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(read('public/licenses/verovio.txt')).toContain('inside-verovio.txt');
  });

  it('names both on the page itself, below every pane of the settings', () => {
    // A file on the site that nothing leads to is a notice nobody reads.
    const page = new DOMParser().parseFromString(HTML, 'text/html');
    const credits = page.querySelector('#sheet-settings .sheet__credits');
    const said = credits?.textContent ?? '';
    expect(said).toContain('Verovio (LGPL)');
    expect(said).toContain('Salamander Grand Piano V3 by Alexander Holm, shortened (CC BY 3.0)');
    // In no pane, or it would be hidden with the others whenever that one is not showing.
    expect(credits?.closest('[data-pane], .settings-body')).toBeNull();
    const links = [...(credits?.querySelectorAll('a') ?? [])];
    const ours = links.map((link) => link.getAttribute('href') ?? '').filter((to) => !/^https?:/.test(to));
    expect(ours).toEqual(['licenses/verovio.txt']);
    expect(ours.filter((to) => !existsSync(resolve(process.cwd(), 'public', to)))).toEqual([]);
    // Opened in this window, a link would take the page and the run on it away.
    expect(links.filter((link) => link.getAttribute('target') !== '_blank')).toEqual([]);
  });

  it('leads from the page to where the program itself is kept', () => {
    // Found by its page alone, it had no sign that its source is open, nor
    // anywhere to say that something in it is wrong.
    const page = new DOMParser().parseFromString(HTML, 'text/html');
    const link = page.querySelector('#sheet-settings .sheet__credits a[href="https://github.com/ynot99/sight_reading_practice"]');
    expect(link?.textContent).toBe('GitHub');
  });

  it('says the same thing beside the recordings', () => {
    // Two statements of one fact drift apart. These are checked against each
    // other rather than kept in step by hand.
    expect(CREDITS).toContain('Salamander Grand Piano V3');
    expect(CREDITS).toContain('Alexander Holm');
    expect(CREDITS).toContain('creativecommons.org/licenses/by/3.0/');
  });
});

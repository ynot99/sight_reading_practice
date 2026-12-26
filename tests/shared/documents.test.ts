import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { SESSION_TRANSITIONS } from '../../src/application/session/SessionState.js';

/** Every file under a folder, by its path from the root of the project. */
const filesUnder = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });

const DOCUMENTS = ['README.md', ...filesUnder('docs').filter((path) => path.endsWith('.md'))].map((path) => ({
  path,
  text: readFileSync(path, 'utf8'),
}));

const CODE = filesUnder('src')
  .filter((path) => path.endsWith('.ts'))
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n');
const WORDS_OF_THE_CODE = new Set(CODE.match(/[A-Za-z_]\w*/g));

const BLOCKS_OF_CODE = /```.*?```/gs;

/** What a document says in backticks, its blocks of code left out. */
const saidInBackticks = (text: string): string[] =>
  [...text.replace(BLOCKS_OF_CODE, '').matchAll(/`([^`\n]+)`/g)].map(([, said]) => said ?? '');

/** Every word of a document's diagrams, but for the line each begins with, which is the diagram's own language. */
const wordsOfTheDiagrams = (text: string): string[] =>
  [...text.matchAll(/```mermaid\r?\n.*?\n(.*?)```/gs)].flatMap(([, drawn]) => drawn?.match(/[A-Za-z]+/g) ?? []);

/** Where a document's links and pictures lead, those out to the web and within the page left out. */
const linksOf = (text: string): string[] =>
  [...text.replace(BLOCKS_OF_CODE, '').matchAll(/\]\(([^)\s]+)\)/g)]
    .map(([, to]) => to ?? '')
    .filter((to) => !/^(https?:|#)/.test(to))
    .map((to) => to.replace(/#.*$/, ''));

/** A name of the code's: two words or more run together, as `SketchLibrary` and `buildTimeline` are. */
const isANameOfTheCode = (said: string): boolean => /^[A-Za-z]+[a-z][A-Z][A-Za-z]*$/.test(said);

/** A file or, with a slash after it, a folder. */
const isAPath = (said: string): boolean => /^(src|tests|docs|tools|public)\/([\w./-]+(\.\w+|\/))?$/.test(said);

/** What every document says of one kind, each said with the document it is in. */
const saidOf = (what: (text: string) => string[]): { path: string; said: string }[] =>
  DOCUMENTS.flatMap(({ path, text }) => what(text).map((said) => ({ path, said })));

describe('the README and the documents', () => {
  it('name only what the code still has, in the text and in the diagrams', () => {
    const names = saidOf((text) => [...saidInBackticks(text), ...wordsOfTheDiagrams(text)].filter(isANameOfTheCode));
    expect(names.length).toBeGreaterThan(50);
    expect(names.filter(({ said }) => !WORDS_OF_THE_CODE.has(said))).toEqual([]);
  });

  it('point only at files and folders that are there', () => {
    const paths = saidOf((text) => saidInBackticks(text).filter(isAPath));
    expect(paths.length).toBeGreaterThan(3);
    expect(paths.filter(({ said }) => !existsSync(said))).toEqual([]);
  });

  it('say what is in every folder of the code, a folder of one of those aside', () => {
    const folders = new Set(
      filesUnder('src')
        .map((path) => dirname(path).replaceAll('\\', '/'))
        .filter((folder) => folder !== 'src' && folder.split('/').length <= 3)
        .map((folder) => `${folder}/`),
    );
    const said = saidOf(saidInBackticks).filter(({ path }) => path.endsWith('architecture.md')).map((each) => each.said);
    expect(folders.size).toBeGreaterThan(20);
    expect([...folders].filter((folder) => !said.includes(folder))).toEqual([]);
  });

  it.each([
    { of: 'the page', folder: 'src/ui', atLeast: 50 },
    { of: 'the controller', folder: 'src/application/controller', atLeast: 3 },
  ])('say where every area of $of is, and name no file that is gone', ({ of, folder, atLeast }) => {
    const files = readdirSync(folder).filter((name) => name !== 'AppView.ts');
    const [, section = ''] = readFileSync('docs/architecture.md', 'utf8').split(`## ${of.replace('t', 'T')}, area by area`);
    const said = saidInBackticks(section.split(/\r?\n## /)[0] ?? '').filter((name) => /^\w+\.ts$/.test(name));
    expect(files.length).toBeGreaterThanOrEqual(atLeast);
    expect([...said].sort()).toEqual([...files].sort());
  });

  it('draw a run going from state to state as the table of its transitions does', () => {
    const [, section = ''] = readFileSync('docs/architecture.md', 'utf8').split('## Session lifecycle');
    const drawn = /```mermaid\r?\n(.*?)```/s.exec(section)?.[1] ?? '';
    // A state with a hyphen in its name goes by another in the drawing's language.
    const named = new Map([...drawn.matchAll(/state "([^"]+)" as (\w+)/g)].map(([, name = '', short = '']) => [short, name]));
    const arrows = [...drawn.matchAll(/(\w+) --> (\w+): (\w+)/g)].map(
      ([, from = '', to = '', trigger = '']) => `${named.get(from) ?? from}, ${trigger}: ${named.get(to) ?? to}`,
    );
    const table = Object.entries(SESSION_TRANSITIONS).flatMap(([from, moves]) =>
      Object.entries(moves).map(([trigger, to]) => `${from}, ${trigger}: ${to}`),
    );
    expect(table.length).toBeGreaterThan(10);
    expect([...arrows].sort()).toEqual([...table].sort());
  });

  it('link and show only files that are there', () => {
    const links = saidOf(linksOf);
    expect(links.length).toBeGreaterThan(5);
    expect(links.filter(({ path, said }) => !existsSync(join(dirname(path), said)))).toEqual([]);
  });
});

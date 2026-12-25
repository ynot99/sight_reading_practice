import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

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
    .filter((to) => !/^(https?:|#)/.test(to));

/** A name of the code's: two words or more run together, as `SketchLibrary` and `buildTimeline` are. */
const isANameOfTheCode = (said: string): boolean => /^[A-Za-z]+[a-z][A-Z][A-Za-z]*$/.test(said);

const isAPath = (said: string): boolean => /^(src|tests|docs|tools|public)\/[\w./-]+\.\w+$/.test(said);

/** What every document says of one kind, each said with the document it is in. */
const saidOf = (what: (text: string) => string[]): { path: string; said: string }[] =>
  DOCUMENTS.flatMap(({ path, text }) => what(text).map((said) => ({ path, said })));

describe('the README and the documents', () => {
  it('name only what the code still has, in the text and in the diagrams', () => {
    const names = saidOf((text) => [...saidInBackticks(text), ...wordsOfTheDiagrams(text)].filter(isANameOfTheCode));
    expect(names.length).toBeGreaterThan(50);
    expect(names.filter(({ said }) => !WORDS_OF_THE_CODE.has(said))).toEqual([]);
  });

  it('point only at files that are there', () => {
    const paths = saidOf((text) => saidInBackticks(text).filter(isAPath));
    expect(paths.length).toBeGreaterThan(3);
    expect(paths.filter(({ said }) => !existsSync(said))).toEqual([]);
  });

  it('link and show only files that are there', () => {
    const links = saidOf(linksOf);
    expect(links.length).toBeGreaterThan(5);
    expect(links.filter(({ path, said }) => !existsSync(join(dirname(path), said)))).toEqual([]);
  });
});

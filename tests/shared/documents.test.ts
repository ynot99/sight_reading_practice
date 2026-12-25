import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every file under a folder, by its path from the root of the project. */
const filesUnder = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });

const DOCUMENTS = ['README.md', ...filesUnder('docs').filter((path) => path.endsWith('.md'))];

const CODE = filesUnder('src')
  .filter((path) => path.endsWith('.ts'))
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n');
const WORDS_OF_THE_CODE = new Set(CODE.match(/[A-Za-z_]\w*/g));

/** What a document says in backticks, its blocks of code left out. */
const saidInBackticks = (path: string): string[] =>
  [...readFileSync(path, 'utf8').replace(/```.*?```/gs, '').matchAll(/`([^`\n]+)`/g)].map(([, said]) => said ?? '');

/** Every word of a document's diagrams, but for the line each begins with, which is the diagram's own language. */
const wordsOfTheDiagrams = (path: string): string[] =>
  [...readFileSync(path, 'utf8').matchAll(/```mermaid\r?\n.*?\n(.*?)```/gs)].flatMap(([, drawn]) => drawn?.match(/[A-Za-z]+/g) ?? []);

/** A name of the code's: two words or more run together, as `SketchLibrary` and `buildTimeline` are. */
const isANameOfTheCode = (said: string): boolean => /^[A-Za-z]+[a-z][A-Z][A-Za-z]*$/.test(said);

const isAPath = (said: string): boolean => /^(src|tests|docs|tools|public)\/[\w./-]+\.\w+$/.test(said);

describe('the documents', () => {
  it.each(DOCUMENTS)('%s names only what the code still has', (path) => {
    const names = [...saidInBackticks(path), ...wordsOfTheDiagrams(path)].filter(isANameOfTheCode);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !WORDS_OF_THE_CODE.has(name))).toEqual([]);
  });

  it.each(DOCUMENTS)('%s points only at files that are there', (path) => {
    const paths = saidInBackticks(path).filter(isAPath);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((each) => !existsSync(each))).toEqual([]);
  });
});

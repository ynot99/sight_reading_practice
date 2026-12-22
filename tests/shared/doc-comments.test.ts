import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every TypeScript file of the program, as a path from the project. */
function theSourceFiles(directory: string): readonly string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return theSourceFiles(path);
    }
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

/**
 * Where a doc comment stands directly over another, by file and line.
 *
 * Only the last of the two belongs to the declaration under them: the first
 * says nothing where an editor shows a declaration's doc, and read in the
 * file it seems to describe whatever comes next. Each one found here was a
 * declaration written in between a doc and the thing it was written for,
 * which was then left with none.
 */
function docCommentsOverDocComments(file: string, text: string): readonly string[] {
  const lines = text.split('\n');
  const found: string[] = [];
  let opened: number | null = null;
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (opened === null && trimmed.startsWith('/**')) {
      opened = index;
    }
    if (opened !== null && trimmed.endsWith('*/')) {
      if (lines[index + 1]?.trim().startsWith('/**') === true) {
        found.push(`${file}:${String(opened + 1)}`);
      }
      opened = null;
    }
  });
  return found;
}

describe('the doc comments of the program', () => {
  it('finds a doc comment over another, and none over a declaration or a blank line', () => {
    const over = ['/** Gone. */', '/** Here. */', 'const here = 1;', '/**', ' * Spread out.', ' */', '/** Here too. */', 'const too = 2;'].join('\n');
    expect(docCommentsOverDocComments('a.ts', over)).toEqual(['a.ts:1', 'a.ts:4']);
    const apart = ['/** The file. */', '', '/** Here. */', 'const here = 1;'].join('\n');
    expect(docCommentsOverDocComments('a.ts', apart)).toEqual([]);
  });

  it('stand each over the declaration it was written for, never over another doc', () => {
    const root = process.cwd();
    const files = theSourceFiles(join(root, 'src'));
    const named = files.map((path) => relative(root, path).replaceAll('\\', '/'));
    // Read all the way down, or an empty answer would be no answer.
    expect(named).toEqual(expect.arrayContaining(['src/main.ts', 'src/domain/notation/MusicXmlParser.ts']));
    const found = files.flatMap((path, at) => docCommentsOverDocComments(named[at] ?? path, readFileSync(path, 'utf8')));
    expect(found).toEqual([]);
  });
});

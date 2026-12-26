/*
 * What two visits, or two devices, kept on the same shelf, put together.
 *
 * Each takes a shelf as it is written down - this device's and the other -
 * and gives it with what this one lacked added. Nothing here is taken away or
 * written over: where both have the same thing, this device's is the one
 * kept. So putting a backup back twice adds nothing the second time.
 *
 * The settings are not among them: there is one answer to which level a
 * reader is on, and it is one of the two, not both.
 *
 * And how many there are of what a reader would miss, for saying so.
 */

/** A shelf of this device's with what another copy of it has besides. */
export type PutTogether = (here: unknown, there: unknown) => unknown;

type Shelf = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Shelf {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Two shelves where there are two, and the one there is where there are not. */
function bothOf(together: (here: Shelf, there: Shelf) => Shelf): PutTogether {
  return (here, there) => {
    if (!isRecord(there)) {
      return here;
    }
    return isRecord(here) ? together(here, there) : there;
  };
}

/** What stands under one name of an entry, or nothing. */
function under(entry: unknown, name: string): unknown {
  return isRecord(entry) ? entry[name] : undefined;
}

function listOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The entries here, and those of the others whose name - what stands under `name` - none here has. */
function withTheMissing(here: unknown, there: unknown, name: string): unknown[] {
  const known = new Set(listOf(here).map((entry) => under(entry, name)));
  return [...listOf(here), ...listOf(there).filter((entry) => !known.has(under(entry, name)))];
}

const momentUnder =
  (name: string) =>
  (entry: unknown): number => {
    const at = under(entry, name);
    return typeof at === 'number' ? at : 0;
  };

/** Every value under every name either has, those under both made one by `both`. */
function namesTogether(here: unknown, there: unknown, both: (here: unknown, there: unknown) => unknown): Shelf {
  const mine = isRecord(here) ? here : {};
  const theirs = isRecord(there) ? there : {};
  const joined = Object.entries(mine).map(([name, value]): [string, unknown] => [
    name,
    name in theirs ? both(value, theirs[name]) : value,
  ]);
  return Object.fromEntries([...joined, ...Object.entries(theirs).filter(([name]) => !(name in mine))]);
}

/** The recordings, oldest first, as they are kept. */
export const takesTogether: PutTogether = bothOf((here, there) => {
  const savedAt = momentUnder('savedAtMs');
  return {
    ...here,
    takes: withTheMissing(here['takes'], there['takes'], 'id').sort((left, right) => savedAt(left) - savedAt(right)),
  };
});

/**
 * The readings of every passage, oldest first, and the passages by when each
 * was last read: the order is what decides which give up their readings when
 * there is no more room.
 */
export const readingsTogether: PutTogether = bothOf((here, there) => {
  const readAt = momentUnder('atMs');
  const lastRead = (readings: unknown): number => Math.max(0, ...listOf(readings).map(readAt));
  const passages = namesTogether(here['passages'], there['passages'], (mine, theirs) =>
    withTheMissing(mine, theirs, 'atMs').sort((left, right) => readAt(left) - readAt(right)),
  );
  return {
    ...here,
    passages: Object.fromEntries(
      Object.entries(passages).sort(([, left], [, right]) => lastRead(left) - lastRead(right)),
    ),
  };
});

/** The sketches, a sketch both have being this device's: the drive settles which is newer. */
export const sketchesTogether: PutTogether = bothOf((here, there) => ({
  ...here,
  sketches: withTheMissing(here['sketches'], there['sketches'], 'id'),
}));

/** The earlier versions of each sketch, newest first, as they are kept. */
export const versionsTogether: PutTogether = bothOf((here, there) => {
  const keptAt = momentUnder('at');
  return {
    ...here,
    sketches: namesTogether(here['sketches'], there['sketches'], (mine, theirs) =>
      withTheMissing(mine, theirs, 'at').sort((left, right) => keptAt(right) - keptAt(left)),
    ),
  };
});

/** How many recordings a shelf of them holds. */
export function howManyTakes(shelf: unknown): number {
  return listOf(under(shelf, 'takes')).length;
}

/** How many readings a shelf of them holds, of every passage. */
export function howManyReadings(shelf: unknown): number {
  const passages = under(shelf, 'passages');
  return isRecord(passages) ? Object.values(passages).reduce<number>((sum, readings) => sum + listOf(readings).length, 0) : 0;
}

/** How many sketches a shelf of them holds. */
export function howManySketches(shelf: unknown): number {
  return listOf(under(shelf, 'sketches')).length;
}

/** The time of each day: the longer of the two and not their sum, which would grow each time it was put back. */
export const timeTogether: PutTogether = bothOf((here, there) => ({
  ...here,
  days: namesTogether(here['days'], there['days'], (mine, theirs) =>
    Math.max(typeof mine === 'number' ? mine : 0, typeof theirs === 'number' ? theirs : 0),
  ),
}));

/** Where the plan of each piece has got to, a piece both have being where it is here. */
export const plansTogether: PutTogether = bothOf((here, there) => ({
  ...here,
  pieces: namesTogether(here['pieces'], there['pieces'], (mine) => mine),
}));

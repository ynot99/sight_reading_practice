/** As much of the browser as says what it runs on. */
export interface WhatTheBrowserSays {
  readonly userAgent: string;
  readonly maxTouchPoints?: number;
}

/**
 * What this device is, for telling its backup from another's in a list.
 *
 * A browser does not say what its owner calls the device, only what kind it
 * is - and an iPad says it is a Mac, one that is touched by several fingers,
 * which no Mac is.
 */
export function theNameOfThisDevice({ userAgent, maxTouchPoints = 0 }: WhatTheBrowserSays): string {
  const kinds: readonly (readonly [RegExp, string])[] = [
    [/iPad/, 'iPad'],
    [/iPhone/, 'iPhone'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/Macintosh/, maxTouchPoints > 1 ? 'iPad' : 'Mac'],
    [/CrOS/, 'Chromebook'],
    [/Linux/, 'Linux'],
  ];
  return kinds.find(([told]) => told.test(userAgent))?.[1] ?? 'Another device';
}

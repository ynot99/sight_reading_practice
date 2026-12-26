import { describe, expect, it } from 'vitest';
import { theNameOfThisDevice } from '../../src/infrastructure/cloud/nameOfThisDevice.js';

describe('what a device is, by its browser', () => {
  it('tells an iPad, which says it is a Mac, by its being touched', () => {
    const says = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';

    expect(theNameOfThisDevice({ userAgent: says, maxTouchPoints: 5 })).toBe('iPad');
    expect(theNameOfThisDevice({ userAgent: says, maxTouchPoints: 0 })).toBe('Mac');
  });

  it.each([
    ['Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', 'iPad'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9)', 'Android'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Windows'],
    ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', 'Chromebook'],
    ['Mozilla/5.0 (X11; Linux x86_64)', 'Linux'],
    ['something unheard of', 'Another device'],
  ])('reads %s as %s', (userAgent, name) => {
    expect(theNameOfThisDevice({ userAgent })).toBe(name);
  });
});

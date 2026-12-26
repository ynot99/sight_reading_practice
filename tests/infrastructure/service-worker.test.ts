import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** What the network does when it is asked for an address. */
type Network = (url: string) => Promise<Response>;

/**
 * The worker, run in a scope of our own.
 *
 * It is plain JavaScript served as it is written - it has to be, since a
 * service worker is fetched by the browser rather than bundled - so the only
 * way to say what it does is to run it. Every global it touches is handed in,
 * which is also the list of what it is allowed to touch.
 */
interface Scope {
  readonly fetches: string[];
  readonly shelf: Map<string, Response>;
  /** The worker is taken on, by a page that has loaded itself already. */
  install(): Promise<void>;
  handle(request: FakeRequest): Promise<Response>;
  /** The time the worker gave the network runs out. */
  runOutOfPatience(): void;
  /** All the worker went on with after it had answered. */
  settled(): Promise<void>;
}

interface FakeRequest {
  readonly url: string;
  readonly method: string;
  readonly mode: string;
}

const THERE: Network = () => Promise.resolve(new Response('from the network'));
const GONE: Network = () => Promise.reject(new Error('offline'));
const SILENT: Network = () => new Promise(() => undefined);

/** A network with these files and no others. */
const having =
  (files: Readonly<Record<string, string>>): Network =>
  (url) =>
    Promise.resolve(url in files ? new Response(files[url]) : new Response('', { status: 404 }));

function runTheWorker(options: {
  readonly network?: Network;
  readonly kept?: ReadonlyMap<string, string>;
}): Scope {
  const fetches: string[] = [];
  const shelf = new Map<string, Response>();
  for (const [url, body] of options.kept ?? []) {
    shelf.set(url, new Response(body));
  }

  const cache = {
    match: (request: FakeRequest) => Promise.resolve(shelf.get(request.url)?.clone()),
    put: async (request: FakeRequest, response: Response) => {
      shelf.set(request.url, new Response(await response.text()));
    },
  };
  const caches = {
    open: () => Promise.resolve(cache),
    keys: () => Promise.resolve([]),
    delete: () => Promise.resolve(true),
  };

  const listeners = new Map<string, (event: unknown) => void>();
  const waitedFor: Promise<unknown>[] = [];
  const waitUntil = (work: Promise<unknown>): void => {
    waitedFor.push(work);
  };
  const timers: (() => void)[] = [];
  const self = {
    location: { origin: 'https://example.test' },
    registration: { scope: 'https://example.test/' },
    skipWaiting: () => undefined,
    clients: { claim: () => Promise.resolve() },
    addEventListener: (name: string, listener: (event: unknown) => void) => {
      listeners.set(name, listener);
    },
  };
  const fetcher = (request: FakeRequest): Promise<Response> => {
    fetches.push(request.url);
    return (options.network ?? THERE)(request.url);
  };

  const source = readFileSync('public/service-worker.js', 'utf-8');
  // eslint-disable-next-line no-new-func -- running the file is the only way to say what it does.
  new Function('self', 'caches', 'fetch', 'setTimeout', source)(self, caches, fetcher, (done: () => void) =>
    timers.push(done),
  );

  const settled = async (): Promise<void> => {
    await Promise.all(waitedFor.splice(0));
  };
  return {
    fetches,
    shelf,
    settled,
    install: async () => {
      listeners.get('install')?.({ waitUntil });
      await settled();
    },
    runOutOfPatience: () => {
      for (const done of timers.splice(0)) {
        done();
      }
    },
    handle: (request: FakeRequest) => {
      let answer: Promise<Response> | null = null;
      listeners.get('fetch')?.({
        request,
        waitUntil,
        respondWith: (value: Promise<Response>) => {
          answer = value;
        },
      });
      return answer ?? Promise.reject(new Error('the worker did not answer'));
    },
  };
}

/** Lets everything already under way go as far as it can. */
const aMoment = (): Promise<void> => new Promise((done) => setImmediate(done));

const page: FakeRequest = {
  url: 'https://example.test/',
  method: 'GET',
  mode: 'navigate',
};
const asset: FakeRequest = {
  url: 'https://example.test/assets/main.abc123.js',
  method: 'GET',
  mode: 'no-cors',
};

/** The application as it is built: a page, what it names, and what the script names in its turn. */
const ENGRAVER = 'https://example.test/assets/engraver.worker-BecNMsBL.js';
const builtAs = (hash: string): Record<string, string> => ({
  'https://example.test/': `<!-- <link href="./long-gone.css" /> -->
    <link rel="canonical" href="https://example.test/" />
    <link rel="manifest"
      href="manifest.webmanifest" />
    <script type="module" crossorigin src="./assets/index-${hash}.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-CJGSOre2.css">
    <a href="./licenses/verovio.txt">the licence</a>`,
  'https://example.test/manifest.webmanifest': '{}',
  [`https://example.test/assets/index-${hash}.js`]:
    'new Worker(new URL(`engraver.worker-BecNMsBL.js`,import.meta.url)); "some-likeness.js"',
  'https://example.test/assets/index-CJGSOre2.css': 'body {}',
  [ENGRAVER]: 'the engraver',
});

describe('keeping the trainer on the device', () => {
  it('serves the page from the shelf when there is no network', async () => {
    // His, and the whole point: it is practised on a tablet from a Home
    // Screen icon, and a page that needs a network to draw its own buttons
    // cannot be practised on a train.
    const worker = runTheWorker({
      network: GONE,
      kept: new Map([[page.url, 'the page as it was']]),
    });

    expect(await (await worker.handle(page)).text()).toBe('the page as it was');
  });

  it('asks for the page fresh whenever it can', async () => {
    // Network first, because the document names every hashed file in the
    // build. Served from the shelf it would pin one version of the
    // application for ever, and the reader would have no way to ask for a
    // newer one.
    const worker = runTheWorker({ kept: new Map([[page.url, 'yesterday']]) });

    expect(await (await worker.handle(page)).text()).toBe('from the network');
    expect(worker.fetches).toEqual([page.url]);
  });

  it('answers everything else from the shelf without asking', async () => {
    // Safe to keep because the names say so: the build stamps a hash into
    // every file it emits, so a changed file is a different name.
    const worker = runTheWorker({ kept: new Map([[asset.url, 'the built code']]) });

    expect(await (await worker.handle(asset)).text()).toBe('the built code');
    expect(worker.fetches).toEqual([]);
  });

  it('puts what it had to fetch on the shelf for next time', async () => {
    const worker = runTheWorker({});

    await worker.handle(asset);

    expect(worker.shelf.has(asset.url)).toBe(true);
  });

  it('keeps the whole application from the first visit, which had loaded before the worker came', async () => {
    const built = builtAs('T58OfBo3');
    const worker = runTheWorker({ network: having(built) });

    await worker.install();

    expect([...worker.shelf.keys()].sort()).toEqual(Object.keys(built).sort());
    expect(await worker.shelf.get(ENGRAVER)?.text()).toBe('the engraver');
  });

  it('keeps no page at all from a first visit cut off before its files came', async () => {
    const worker = runTheWorker({ network: (url) => (url === page.url ? having(builtAs('T58OfBo3'))(url) : GONE(url)) });

    await worker.install();

    expect(worker.shelf.has(page.url)).toBe(false);
  });

  it('keeps a new page only once all it is made of is kept, and the old one until then', async () => {
    // The files the new page names have new names, and without them it opens to
    // nothing: a network that goes between the two must leave the old page.
    const old = builtAs('oldoldol');
    const built = builtAs('newnewne');
    const worker = runTheWorker({
      network: (url) => (url === page.url ? having(built)(url) : GONE(url)),
      kept: new Map(Object.entries(old)),
    });

    expect(await (await worker.handle(page)).text()).toBe(built[page.url]);
    await worker.settled();
    expect(await worker.shelf.get(page.url)?.text()).toBe(old[page.url]);

    const again = runTheWorker({ network: having(built), kept: new Map(Object.entries(old)) });
    await again.handle(page);
    await again.settled();
    expect(await again.shelf.get(page.url)?.text()).toBe(built[page.url]);
    // And what had not changed was not fetched a second time.
    expect(again.fetches).toEqual([page.url, 'https://example.test/assets/index-newnewne.js', 'https://example.test/assets/some-likeness.js']);
  });

  it('opens the page as it was kept where the network is there and does not answer', async () => {
    const worker = runTheWorker({ network: SILENT, kept: new Map([[page.url, 'the page as it was']]) });

    let opened = '';
    void worker.handle(page).then(async (response) => {
      opened = await response.text();
    });
    await aMoment();
    expect(opened).toBe('');

    worker.runOutOfPatience();
    await aMoment();
    expect(opened).toBe('the page as it was');
  });

  it('keeps for the next visit a page that came too late for this one', async () => {
    const built = builtAs('newnewne');
    let answer = (): void => undefined;
    const slow: Network = async (url) => {
      if (url === page.url) {
        await new Promise<void>((done) => {
          answer = done;
        });
      }
      return having(built)(url);
    };
    const worker = runTheWorker({ network: slow, kept: new Map([[page.url, 'the page as it was']]) });

    const opening = worker.handle(page);
    await aMoment();
    worker.runOutOfPatience();
    expect(await (await opening).text()).toBe('the page as it was');

    answer();
    await worker.settled();
    expect(await worker.shelf.get(page.url)?.text()).toBe(built[page.url]);
  });

  it('waits as long as it takes where nothing is kept yet', async () => {
    let answer = (_page: Response): void => undefined;
    const worker = runTheWorker({
      network: () =>
        new Promise((done) => {
          answer = done;
        }),
    });

    const opening = worker.handle(page);
    await aMoment();
    worker.runOutOfPatience();
    answer(new Response('from the network, at last'));

    expect(await (await opening).text()).toBe('from the network, at last');
  });

  it('fetches a file once, however many ask for it while it comes', async () => {
    const worker = runTheWorker({});

    const answers = await Promise.all([worker.handle(asset), worker.handle(asset)]);

    expect(await Promise.all(answers.map((answer) => answer.text()))).toEqual(['from the network', 'from the network']);
    expect(worker.fetches).toEqual([asset.url]);
  });

  it('leaves another origin, and anything but a read, alone', async () => {
    // A POST is nobody's to answer twice, and another origin's files are not
    // ours to keep.
    const worker = runTheWorker({});

    await expect(worker.handle({ ...asset, method: 'POST' })).rejects.toThrow();
    await expect(
      worker.handle({ ...asset, url: 'https://elsewhere.test/thing.js' }),
    ).rejects.toThrow();
  });
});

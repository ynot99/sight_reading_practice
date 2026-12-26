/*
 * Keeps the application on the tablet once it has been there.
 *
 * His: the app should open without the internet. It is practised on an iPad
 * from a Home Screen icon, and a page that needs a network to draw its own
 * buttons is one that cannot be practised on a train, in a room with bad
 * signal, or with the router off.
 *
 * Nothing is listed here on purpose. A manifest of what to cache is a second
 * copy of the build's output, and the two go out of step the first time
 * anything is renamed - so the page is read for the files it names, and those
 * for the files they name, which between them are the application. Whatever
 * else is asked for is kept as it goes past, which after one piece is that
 * piece's recordings too.
 */
const CACHE = 'sight-reading-practice.v1';

/**
 * How long the network is waited for before the page is opened as it was kept.
 *
 * With no network at all the answer is a refusal, and at once. One that is
 * there and does not answer - the router just gone, a train in a tunnel -
 * refuses nothing, and was waited for by the minute with the whole application
 * lying on the shelf.
 */
const PATIENCE_MS = 3_000;

/** A file as the build names it, with the hash of what is in it. */
const BUILT_FILE = /[\w.-]+-[\w-]{8}\.(?:js|css|wasm)\b/g;

/** The files on their way to the shelf, so that two asking for one fetch it once. */
const coming = new Map();

self.addEventListener('install', (event) => {
  // Straight into service: a worker waiting for every tab to close is one the
  // reader never gets.
  self.skipWaiting();
  // The page that brought the worker had loaded itself before there was one to
  // keep anything, so it is kept here. In vain where the network goes
  // meanwhile, and then the next visit does it.
  event.waitUntil(
    (async () => {
      const page = new Request(self.registration.scope);
      await keepWhole(page, await fetch(page));
    })().catch(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== CACHE) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

/** What a text names, as addresses of this application's own, told from where the text is. */
function addressesIn(names, from) {
  const scope = self.registration.scope;
  return [...new Set(names.map((name) => new URL(name, from).href))].filter((url) => url.startsWith(scope) && url !== scope);
}

/** The scripts, styles, icons and manifest a page is made with. */
function filesOfThePage(text, from) {
  const said = text.replace(/<!--[\s\S]*?-->/g, '');
  const names = [...said.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"/g)].map(([, name]) => name);
  return addressesIn(names, from);
}

/**
 * Puts a page on the shelf once every file it is made of is there, and never
 * before.
 *
 * The page names its files by their hashes, so a new one kept without them is
 * an application that opens to nothing where there is no network - and the old
 * one, which did open, is the one it took the place of.
 */
async function keepWhole(request, response) {
  if (!response.ok) {
    return;
  }
  const shelf = await caches.open(CACHE);
  const text = await response.clone().text();
  for (const url of filesOfThePage(text, request.url)) {
    const file = await kept(url);
    if (file !== null && /\.js$/.test(url)) {
      await Promise.all(addressesIn((await file.text()).match(BUILT_FILE) ?? [], url).map(kept));
    }
  }
  await shelf.put(request, response);
}

/**
 * A file of the application, from the shelf or put there now; `null` where
 * there is no such file, which is a name read out of a script and meaning
 * something else.
 */
async function kept(url) {
  const response = await keptAsset(new Request(url));
  if (response.ok) {
    return response;
  }
  if (response.status === 404) {
    return null;
  }
  throw new Error(`${url} answered ${response.status}`);
}

/**
 * The page itself, asked for fresh and answered from the shelf when it cannot
 * be, or not soon enough.
 *
 * Network first, because the document is what names every hashed file in the
 * build: served from a cache it would pin an old version of the application
 * for ever, and the reader would have no way to ask for a newer one. One that
 * comes too late to be shown is kept all the same, and is the next visit's.
 */
async function freshDocument(request, fresh) {
  const shelf = await caches.open(CACHE);
  const asItWas = await shelf.match(request);
  if (asItWas === undefined) {
    return fresh;
  }
  const outOfPatience = new Promise((resolve) => {
    setTimeout(() => resolve(asItWas), PATIENCE_MS);
  });
  return Promise.race([fresh, outOfPatience]).catch(() => asItWas);
}

/**
 * Everything else, answered from the shelf and put there on the way past.
 *
 * Safe to keep for ever because the names say so: the build stamps a hash
 * into every file it emits, so a changed file is a different name, and the
 * recordings under `samples/` are the same thirty notes they were.
 */
async function keptAsset(request) {
  const shelf = await caches.open(CACHE);
  const onTheShelf = await shelf.match(request);
  if (onTheShelf !== undefined) {
    return onTheShelf;
  }
  if (coming.has(request.url)) {
    await coming.get(request.url);
    return (await shelf.match(request)) ?? fetch(request);
  }
  const arriving = fetch(request);
  const putAway = arriving.then((response) => (response.ok ? shelf.put(request, response.clone()) : undefined));
  coming.set(
    request.url,
    putAway.catch(() => undefined).then(() => coming.delete(request.url)),
  );
  await putAway;
  return arriving;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  // Only what this application serves, and only what it reads. A POST is
  // nobody's to answer twice, and another origin's files are not ours to keep.
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) {
    return;
  }
  if (request.mode !== 'navigate') {
    event.respondWith(keptAsset(request));
    return;
  }
  const fresh = fetch(request);
  // Copied before the page begins to read it, and kept however late it comes.
  event.waitUntil(fresh.then((response) => keepWhole(request, response.clone())).catch(() => undefined));
  event.respondWith(freshDocument(request, fresh));
});

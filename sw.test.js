import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SW_PATH = path.join(__dirname, 'sw.js');
const SW_SOURCE = fs.readFileSync(SW_PATH, 'utf8');

class MockRequest {
  constructor(input, init = {}) {
    this.url = typeof input === 'string' ? input : input.url || String(input);
    this.cache = init.cache || 'default';
  }
}

function createSwHarness({ swUrl = 'https://example.com/sw.js', fetchImpl } = {}) {
  const listeners = new Map();
  const cacheStore = new Map();
  const precacheRequests = [];

  function resolveKey(request) {
    return typeof request === 'string' ? new URL(request, swUrl).href : request.url;
  }

  function getOrCreateCache(name) {
    if (!cacheStore.has(name)) {
      cacheStore.set(name, new Map());
    }
    const entries = cacheStore.get(name);
    return {
      async addAll(requests) {
        for (const req of requests) {
          precacheRequests.push(req);
          const resolved = resolveKey(req);
          entries.set(resolved, { url: resolved, source: 'precache', cacheMode: req.cache });
        }
      },
      async put(request, response) {
        entries.set(resolveKey(request), response);
      },
      async match(request) {
        return entries.get(resolveKey(request));
      }
    };
  }

  const caches = {
    async open(name) {
      return getOrCreateCache(name);
    },
    async keys() {
      return [...cacheStore.keys()];
    },
    async delete(name) {
      return cacheStore.delete(name);
    },
    async match() {
      throw new Error('Global caches.match() should not be used; scope lookups to the current app cache');
    }
  };

  let skipWaitingCalled = false;
  let claimCalled = false;

  const self = {
    location: new URL(swUrl),
    skipWaiting() {
      skipWaitingCalled = true;
    },
    clients: {
      async claim() {
        claimCalled = true;
      }
    },
    addEventListener(type, handler) {
      listeners.set(type, handler);
    }
  };

  const context = vm.createContext({
    self,
    caches,
    URL,
    Request: MockRequest,
    fetch: fetchImpl || (async () => ({
      status: 200,
      type: 'basic',
      source: 'network',
      clone() {
        return { ...this, cloned: true };
      }
    }))
  });

  vm.runInContext(SW_SOURCE, context, { filename: 'sw.js' });

  async function dispatchLifecycle(type) {
    const waitPromises = [];
    const event = {
      waitUntil(p) {
        waitPromises.push(p);
      }
    };
    listeners.get(type)(event);
    await Promise.all(waitPromises);
  }

  async function dispatchFetch(url, method = 'GET') {
    let responsePromise = null;
    const waitPromises = [];
    const event = {
      request: { url, method },
      respondWith(p) {
        responsePromise = p;
      },
      waitUntil(p) {
        waitPromises.push(p);
      }
    };
    listeners.get('fetch')(event);
    const response = responsePromise ? await responsePromise : undefined;
    await Promise.all(waitPromises);
    return { intercepted: responsePromise !== null, response };
  }

  return {
    cacheStore,
    precacheRequests,
    dispatchLifecycle,
    dispatchFetch,
    getFlags: () => ({ skipWaitingCalled, claimCalled })
  };
}

describe('sw.js', () => {
  it('precaches all core static assets including search.js with cache: reload', async () => {
    const harness = createSwHarness();
    await harness.dispatchLifecycle('install');

    const [cacheName] = [...harness.cacheStore.keys()];
    assert.strictEqual(cacheName, 'emoji-cn-v12');

    const cachedUrls = [...harness.cacheStore.get(cacheName).keys()];
    assert.ok(cachedUrls.includes('https://example.com/'));
    assert.ok(cachedUrls.includes('https://example.com/index.html'));
    assert.ok(cachedUrls.includes('https://example.com/favicon.ico'));
    assert.ok(cachedUrls.includes('https://example.com/static/js/categories.js'));
    assert.ok(cachedUrls.includes('https://example.com/static/js/search.js'));
    assert.ok(cachedUrls.includes('https://example.com/static/js/main.js'));
    assert.ok(cachedUrls.includes('https://example.com/static/js/emoji-data.js'));
    assert.ok(harness.precacheRequests.length > 0);
    assert.ok(harness.precacheRequests.every((req) => req.cache === 'reload'));
    assert.strictEqual(harness.getFlags().skipWaitingCalled, true);
  });

  it('removes only old emoji-cn caches and preserves unrelated app caches on activate', async () => {
    const harness = createSwHarness();
    harness.cacheStore.set('emoji-cn-v11', new Map());
    harness.cacheStore.set('other-app-v1', new Map([['https://example.com/other-app/', { source: 'other' }]]));
    await harness.dispatchLifecycle('install');
    await harness.dispatchLifecycle('activate');

    assert.deepStrictEqual([...harness.cacheStore.keys()].sort(), ['emoji-cn-v12', 'other-app-v1']);
    assert.strictEqual(harness.getFlags().claimCalled, true);
  });

  it('uses Cache First for static assets including search.js', async () => {
    let fetchCalls = 0;
    const harness = createSwHarness({
      fetchImpl: async () => {
        fetchCalls++;
        return { status: 200, type: 'basic', source: 'network', clone() { return this; } };
      }
    });

    await harness.dispatchLifecycle('install');
    const result = await harness.dispatchFetch('https://example.com/static/js/search.js');

    assert.strictEqual(result.intercepted, true);
    assert.strictEqual(result.response.source, 'precache');
    assert.strictEqual(fetchCalls, 0);
  });

  it('does not read responses from unrelated app caches', async () => {
    const harness = createSwHarness({
      fetchImpl: async () => {
        throw new Error('offline');
      }
    });

    harness.cacheStore.set(
      'other-app-v1',
      new Map([['https://example.com/other/data.json', { source: 'other-app-cache' }]])
    );
    await harness.dispatchLifecycle('install');

    const result = await harness.dispatchFetch('https://example.com/other/data.json');
    assert.strictEqual(result.intercepted, true);
    assert.strictEqual(result.response, undefined);
  });

  it('uses Network First for non-static same-origin requests and falls back to cache offline', async () => {
    let shouldFail = false;
    let fetchCalls = 0;
    const harness = createSwHarness({
      fetchImpl: async (req) => {
        fetchCalls++;
        if (shouldFail) throw new Error('offline');
        return {
          status: 200,
          type: 'basic',
          source: `network-${fetchCalls}`,
          url: req.url,
          clone() {
            return { ...this, cloned: true };
          }
        };
      }
    });

    await harness.dispatchLifecycle('install');

    const first = await harness.dispatchFetch('https://example.com/other/data.json');
    assert.strictEqual(first.intercepted, true);
    assert.strictEqual(first.response.source, 'network-1');

    const second = await harness.dispatchFetch('https://example.com/other/data.json');
    assert.strictEqual(second.response.source, 'network-2');

    shouldFail = true;
    const offline = await harness.dispatchFetch('https://example.com/other/data.json');
    assert.strictEqual(offline.response.source, 'network-2');
  });

  it('handles subpath deployments (e.g. GitHub Pages) accurately', async () => {
    let fetchCalls = 0;
    const harness = createSwHarness({
      swUrl: 'https://user.github.io/emoji-cn/sw.js',
      fetchImpl: async () => {
        fetchCalls++;
        return { status: 200, type: 'basic', source: 'network', clone() { return this; } };
      }
    });

    await harness.dispatchLifecycle('install');

    const staticHit = await harness.dispatchFetch('https://user.github.io/emoji-cn/');
    assert.strictEqual(staticHit.response.source, 'precache');
    assert.strictEqual(fetchCalls, 0);

    const dynamicHit = await harness.dispatchFetch('https://user.github.io/emoji-cn/other');
    assert.strictEqual(dynamicHit.response.source, 'network');
    assert.strictEqual(fetchCalls, 1);
  });

  it('ignores non-GET and cross-origin requests', async () => {
    const harness = createSwHarness();
    await harness.dispatchLifecycle('install');

    const postRes = await harness.dispatchFetch('https://example.com/index.html', 'POST');
    assert.strictEqual(postRes.intercepted, false);

    const crossOriginRes = await harness.dispatchFetch('https://cdn.other.com/file.js', 'GET');
    assert.strictEqual(crossOriginRes.intercepted, false);
  });
});

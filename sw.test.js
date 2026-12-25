const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SW_PATH = path.join(__dirname, 'sw.js');
const SW_SOURCE = fs.readFileSync(SW_PATH, 'utf8');

function createSwHarness({ swUrl = 'https://example.com/sw.js', fetchImpl } = {}) {
  const listeners = new Map();
  const cacheStore = new Map();

  function getOrCreateCache(name) {
    if (!cacheStore.has(name)) {
      cacheStore.set(name, new Map());
    }
    const entries = cacheStore.get(name);
    return {
      async addAll(urls) {
        for (const u of urls) {
          const resolved = new URL(u, swUrl).href;
          entries.set(resolved, { url: resolved, source: 'precache' });
        }
      },
      async put(request, response) {
        const key = typeof request === 'string' ? new URL(request, swUrl).href : request.url;
        entries.set(key, response);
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
    async match(request) {
      const key = typeof request === 'string' ? new URL(request, swUrl).href : request.url;
      for (const entries of cacheStore.values()) {
        if (entries.has(key)) {
          return entries.get(key);
        }
      }
      return undefined;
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
    dispatchLifecycle,
    dispatchFetch,
    getFlags: () => ({ skipWaitingCalled, claimCalled })
  };
}

describe('sw.js', () => {
  it('precaches all core static assets including search.js', async () => {
    const harness = createSwHarness();
    await harness.dispatchLifecycle('install');

    const [cacheName] = [...harness.cacheStore.keys()];
    assert.strictEqual(cacheName, 'emoji-cn-v7');

    const cachedUrls = [...harness.cacheStore.get(cacheName).keys()];
    assert.ok(cachedUrls.includes('https://example.com/'));
    assert.ok(cachedUrls.includes('https://example.com/index.html'));
    assert.ok(cachedUrls.includes('https://example.com/static/js/search.js'));
    assert.ok(cachedUrls.includes('https://example.com/static/js/main.js'));
    assert.ok(cachedUrls.includes('https://example.com/static/js/emoji-data.js'));
    assert.strictEqual(harness.getFlags().skipWaitingCalled, true);
  });

  it('removes old cache versions on activate', async () => {
    const harness = createSwHarness();
    harness.cacheStore.set('emoji-cn-v6', new Map());
    await harness.dispatchLifecycle('install');
    await harness.dispatchLifecycle('activate');

    assert.deepStrictEqual([...harness.cacheStore.keys()], ['emoji-cn-v7']);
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

    // First request hits network (NOT cache-first despite './' in STATIC_CACHE_URLS)
    const first = await harness.dispatchFetch('https://example.com/other/data.json');
    assert.strictEqual(first.intercepted, true);
    assert.strictEqual(first.response.source, 'network-1');

    // Second request while online still hits network first
    const second = await harness.dispatchFetch('https://example.com/other/data.json');
    assert.strictEqual(second.response.source, 'network-2');

    // Offline falls back to cached response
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

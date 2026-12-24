import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const inline = html.match(/<script>\s*([\s\S]*?)\s*<\/script>/);
assert.ok(inline, 'the app must have one inline application script');

function boot(storage = {}) {
  const values = new Map(Object.entries(storage));
  const elements = new Map();
  const getElement = (selector) => {
    if (!elements.has(selector)) {
      elements.set(selector, {
        value: '',
        textContent: '',
        innerHTML: '',
        disabled: false,
        classList: {
          add() {},
          remove() {},
          toggle() {},
        },
      });
    }
    return elements.get(selector);
  };
  const context = {
    document: {
      querySelector: getElement,
      querySelectorAll: () => [],
      createElement: () => ({ click() {} }),
    },
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
    navigator: {},
    setTimeout() {},
    Response,
    TextDecoder,
    Uint8Array,
    URLSearchParams,
    AbortSignal,
  };
  vm.runInNewContext(
    `${inline[1]}\nglobalThis.testApi={validStore,validFind,readBoundedJson,state,stores};`,
    context,
  );
  return { api: context.testApi, elements };
}

const validFind = {
  item: 'Sewing machine',
  store: 'Attic Shop',
  date: '12/24/2026',
  cost: 20,
  sale: 60,
  fee: 15,
  ship: 8,
  profit: 23,
};

const xss = boot({
  'thrift-trail-v1': JSON.stringify({ visited: [], finds: [{ ...validFind, item: '<img src=x onerror=alert(1)>' }] }),
});
assert.match(xss.elements.get('#findList').innerHTML, /&lt;img/);
assert.doesNotMatch(xss.elements.get('#findList').innerHTML, /<img/);
assert.equal(xss.api.validFind({ ...validFind, item: 'x'.repeat(181) }), false);
assert.equal(
  xss.api.validStore({ name: 'Nearby', address: '', city: 'Town', region: 'nearby', coords: '91,0' }),
  false,
);

const corrupt = boot({ 'thrift-trail-v1': '{invalid json' });
assert.match(corrupt.elements.get('#locationStatus').textContent, /could not be read/i);
assert.equal(corrupt.api.state.finds.length, 0);

const oversized = boot({ 'thrift-trail-v1': 'x'.repeat(200001) });
assert.match(oversized.elements.get('#locationStatus').textContent, /too large/i);
assert.equal(oversized.api.state.finds.length, 0);

const capped = boot({
  'thrift-trail-v1': JSON.stringify({
    visited: [],
    finds: Array.from({ length: 100 }, (_, index) => ({ ...validFind, item: `Find ${index}` })),
  }),
});
let prevented = false;
capped.elements.get('#findForm').onsubmit({ preventDefault() { prevented = true; } });
assert.equal(prevented, true);
assert.equal(capped.api.state.finds.length, 100);
assert.match(capped.elements.get('#toast').textContent, /100-find limit/i);

const bounded = await xss.api.readBoundedJson(new Response('{"elements":[]}'), 64);
assert.equal(Array.isArray(bounded.elements), true);
assert.equal(bounded.elements.length, 0);
await assert.rejects(
  xss.api.readBoundedJson(new Response('{"elements":[]}'), 4),
  /too large/i,
);

console.log('Passed thrift-trail security regression checks');

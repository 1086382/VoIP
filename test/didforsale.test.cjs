const test = require('node:test');
const assert = require('node:assert/strict');
const provider = require('../app/helper/didforsale.helper');

test('normalize North American numbers and refuse unsupported destinations', () => {
  for (const value of ['(202) 555-0104', '12025550104', '+1 202-555-0104']) {
    assert.equal(provider.normalize(value), '+12025550104');
  }
  for (const value of ['+442079460123', '+2025550104', '2025550104x5', '', null, {}]) {
    assert.equal(provider.normalize(value), null);
  }
});

test('inventory limits unbounded pagination', async t => {
  let calls = 0;
  t.mock.method(global, 'fetch', async () => {
    calls++;
    return Response.json({ status: true, did: [], next_page: calls + 1 });
  });
  await assert.rejects(provider.inventory(['a', 'b']), /Incomplete inventory/);
  assert.equal(calls, 20);
});

test('submission needs positive status and a usable ID, with no automatic retries', async t => {
  const responses = [
    { status: false, sms_id: 'test' },
    { status: true, refrence: 'legacy' },
    { status: true, sms_status: 'FAILED', sms_id: 'test' },
    { status: true, referenceid: Number.MAX_SAFE_INTEGER + 1 },
    { status: true, sms_id: 'opaque' }
  ];
  t.mock.method(global, 'fetch', async () => Response.json(responses.shift()));
  const send = () => provider.send(['a', 'b'], '+12025550104', '+12025550105', 'Synthetic');
  for (let i = 0; i < 4; i++) await assert.rejects(send);
  assert.equal((await send()).sid, 'opaque');
  assert.equal(responses.length, 0);
});

test('delivery reports use the HTTPS app callback and the original opaque reference', async t => {
  const previous = process.env.BASE_URL;
  t.after(() => {
    if (previous === undefined) delete process.env.BASE_URL;
    else process.env.BASE_URL = previous;
  });
  process.env.BASE_URL = 'https://example.invalid/';
  const requests = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    requests.push({ url, options });
    return Response.json({ status: true, referenceid: 'abc-123', sms_cdr: { referenceid: 'abc-123' } });
  });
  const ids = await provider.send(['a', 'b'], '+12025550104', '+12025550105', 'Synthetic');
  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.delivery_receipt, 'y');
  assert.equal(body.delivery_receipt_url, 'https://example.invalid/api/setting/sms-status/didforsale');
  assert.equal(body.media_urls, undefined);
  assert.equal((await provider.detail(['a', 'b'], ids.sid)).referenceid, ids.sid);
  assert.equal(requests[1].options.method, 'GET');
  assert.equal(requests[1].options.redirect, 'error');
  assert.equal(requests[1].url, 'https://api.didforsale.com/didforsaleapi/index.php/api/V4/SMS/detail/abc-123');
  await assert.rejects(provider.detail(['a', 'b'], '../invalid'));
  assert.equal(requests.length, 2);
});

test('image retrieval rejects redirects, arbitrary hosts, oversized and mislabeled files', async t => {
  require.cache[require.resolve('../config/db.config')] = { loaded: true, exports: require('mongoose') };
  const { download } = require('../app/helper/didforsale-media');
  const replies = [
    Response.redirect('https://example.invalid/'),
    new Response('test', { headers: { 'content-type': 'image/png', 'content-length': '6000000' } }),
    new Response('test', { headers: { 'content-type': 'image/png' } })
  ];
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers, undefined);
    return replies.shift();
  });
  for (const url of ['http://didforsale.com', 'https://didforsale.com.example.invalid', 'https://127.0.0.1']) {
    await assert.rejects(download(url), /Untrusted/);
  }
  for (let i = 0; i < 3; i++) await assert.rejects(download('https://media.didforsale.com/mock'));
  assert.equal(replies.length, 0);
});

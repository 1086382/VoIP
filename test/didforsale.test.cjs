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

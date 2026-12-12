const test = require('node:test');
const assert = require('node:assert/strict');

// Load the controller in this test process without opening a DB or carrier connection.
require.cache[require.resolve('../config/db.config')] = { loaded: true, exports: require('mongoose') };
let status, params;
for (const type of ['telnyx', 'twilio']) {
  require.cache[require.resolve(type)] = {
    loaded: true,
    exports: function (...args) {
      params = args;
      const list = async () => {
        if (status) throw Object.assign(Error('private provider detail'), { status });
        return type === 'telnyx' ? { data: [] } : [];
      };
      return { phoneNumbers: { list }, incomingPhoneNumbers: { list } };
    },
  };
}
const { getNumber } = require('../app/controller/setting.controller');

for (const type of ['telnyx', 'twilio']) {
  test(type + ' lookup trims inputs and returns safe feedback', async () => {
    for (const [code, pattern] of [[0, /retrieved/], [401, /rejected/], [429, /rate-limited/], [500, /Try again/], [400, /Enter/]]) {
      status = code;
      params = undefined;
      const body = code === 400 ? { type } : { type, api_key: ' a ', twilio_sid: ' b ', twilio_token: ' c ' };
      const res = {
        code: 200,
        status(n) { this.code = n; return this; },
        json(value) { return value; },
      };
      const result = await getNumber({ body }, res);
      assert.equal(res.code, code === 400 ? 400 : code ? 502 : 200);
      assert.match(result.message, pattern);
      assert.doesNotMatch(JSON.stringify(result), /private provider detail/);
      assert.deepEqual(params, code === 400 ? undefined : type === 'telnyx' ? ['a'] : ['b', 'c']);
      if (!code) assert.deepEqual(result.data, type === 'telnyx' ? { data: [] } : []);
    }
  });
}

const test = require('node:test');
const assert = require('node:assert/strict');

// Load the controller in this test process without opening a DB or carrier connection.
require.cache[require.resolve('../config/db.config')] = { loaded: true, exports: require('mongoose') };
let status, params;
require.cache[require.resolve('telnyx')] = {
  loaded: true,
  exports: function (...args) {
    params = args;
    const list = async () => {
      if (status) throw Object.assign(Error('private provider detail'), { status });
      return { data: [] };
    };
    return { phoneNumbers: { list } };
  },
};
const { getNumber } = require('../app/controller/setting.controller');

global.fetch = async (url, options) => {
  assert.equal(url, 'https://api.didforsale.com/didforsaleapi/index.php/api/V4/products/inventory');
  assert.equal(options.redirect, 'error');
  params = Buffer.from(options.headers.Authorization.slice(6), 'base64').toString().split(':');
  return { ok: !status, status, json: async () => ({ status: true, did: [] }) };
};

for (const type of ['telnyx', 'didforsale']) {
  test(type + ' lookup trims inputs and returns safe feedback', async () => {
    for (const [code, pattern] of [[0, /retrieved/], [401, /rejected/], [429, /rate-limited/], [500, /try again/i], [400, /Enter/]]) {
      status = code;
      params = undefined;
      const body = code === 400 ? { type } : { type, api_key: ' a ', didforsale_key: ' b ', didforsale_token: ' c ' };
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

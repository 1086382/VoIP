const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');
const mountVoice = require('../app/routes/browser-voice.route');

test('voice settings and token minting are owner-scoped and redact the server credential', async t => {
    process.env.COOKIE_KEY = 'test-key-used-only-by-the-voice-fixture';
    const profileId = 'abcdef000000000000000001';
    const credentialId = '00000000-0000-0000-0000-000000000001';
    const number = '+12025550101';
    const apiKey = 'test-voice-credential';
    const token = 'demo.token.value';
    const profile = { number, save: async () => {} };
    const app = express();
    const providerRequests = [];
    let providerResponse = () => new Response(token, { status: 201 });
    let config;
    app.use(express.json());
    mountVoice(app, {
        settings: {
            findOne: filter => ({
                select: async () => filter._id === profileId && filter.user === 'owner' && filter.type === 'telnyx'
                    ? profile : null,
            }),
        },
        getConfig: () => config,
        request: async (url, options) => {
            providerRequests.push({ url, options });
            return providerResponse();
        },
    });

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const base = `http://127.0.0.1:${server.address().port}/api/browser-voice/${profileId}`;
    const signed = id => jwt.sign({ id, purpose: 'session' }, process.env.COOKIE_KEY, { algorithm: 'HS256' });
    const headers = { token: signed('owner'), 'Content-Type': 'application/json' };
    const save = payload => fetch(base, { method: 'PUT', headers, body: JSON.stringify(payload) });
    const mint = () => fetch(`${base}/token`, { method: 'POST', headers });

    assert.equal((await fetch(base)).status, 401);
    assert.equal((await fetch(base, { headers: { token: signed('other') } })).status, 404);
    assert.equal((await fetch(`${base}/token`, { method: 'POST', headers: { token: signed('other') } })).status, 404);
    const read = async () => (await fetch(base, { headers })).json();
    for (const [value, expected] of [
        [undefined, /missing on the running server/],
        ['{invalid-json', /valid JSON object/],
        ['{}', /no entry/],
        [JSON.stringify({ [profileId]: { credentialId: 'wrong', apiKey } }), /credentialId UUID/],
        [JSON.stringify({ [profileId]: { credentialId } }), /needs an apiKey/],
    ]) {
        config = value;
        const settings = await read();
        assert.equal(settings.available, false);
        assert.match(settings.unavailable, expected);
        assert.ok(!JSON.stringify(settings).includes(apiKey));
    }

    // Credentials can register even when the stored profile has no usable caller ID.
    const line = { credentialId: ` ${credentialId} `, apiKey: ` ${apiKey} ` };
    config = JSON.stringify({ [` ${profileId.toUpperCase()} `]: line });
    profile.number = '2025550101';
    const inboundOnly = await read();
    assert.equal(inboundOnly.available, true);
    assert.deepEqual(inboundOnly.callerIds, []);
    assert.match(inboundOnly.callerIdWarning, /To place calls/);
    assert.equal((await save({ enabled: true, callerId: '' })).status, 200);
    const inboundToken = await mint();
    assert.equal(inboundToken.status, 200);
    assert.deepEqual(await inboundToken.json(), { token, registrationId: credentialId });
    assert.equal((await save({ enabled: false, callerId: '' })).status, 200);

    profile.number = '+1 (202) 555-0101';
    providerRequests.length = 0;
    assert.deepEqual(await (await fetch(base, { headers })).json(), {
        available: true, enabled: false, callerIds: [number], callerId: number,
    });
    assert.equal((await mint()).status, 409);
    assert.equal((await save({ enabled: true, callerId: '+12025550102' })).status, 400);
    assert.equal(providerRequests.length, 0);
    assert.equal((await save({ enabled: true, callerId: number })).status, 200);

    const response = await mint();
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { token, registrationId: credentialId });
    assert.equal(providerRequests[0].url, `https://api.telnyx.com/v2/telephony_credentials/${credentialId}/token`);
    assert.equal(providerRequests[0].options.headers.Authorization, `Bearer ${apiKey}`);
    assert.equal(providerRequests[0].options.redirect, 'error');
    assert.equal(providerRequests[0].options.method, 'POST');

    providerResponse = () => new Response(apiKey, { status: 403 });
    const denied = await mint();
    assert.equal(denied.status, 424);
    assert.ok(!(await denied.text()).includes(apiKey));
    providerResponse = () => new Response(apiKey);
    assert.equal((await mint()).status, 502);
    for (let i = 0; i < 7; i++) await mint();
    assert.equal((await mint()).status, 429);
    assert.equal((await save({ enabled: false, callerId: number })).status, 200);
});

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const speakeasy = require('speakeasy');
const { io } = require('../frontend/node_modules/socket.io-client');

const dbUrl = new URL(process.env.DB);
const baseUrl = new URL(process.env.BASE_URL);
assert.equal(dbUrl.protocol, 'mongodb:');
assert.equal(dbUrl.hostname, '127.0.0.1');
assert.equal(dbUrl.pathname, '/voip_smoke');
assert.equal(baseUrl.protocol, 'http:');
assert.equal(baseUrl.hostname, '127.0.0.1');
const origin = baseUrl.origin;
const post = async (route, body, headers = {}) => fetch(origin + '/api/' + route, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const expect = async (response, status) => {
  assert.equal(response.status, status, await response.clone().text());
  return response;
};

async function main() {
  await mongoose.connect(process.env.DB);
  let r = await fetch(origin + '/api/users/');
  assert.equal((await r.json()).message, 'success');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  await expect(await fetch(origin + '/'), 200);
  const password = 'local-smoke-password';
  const email = `local-smoke-${crypto.randomUUID()}@example.invalid`;
  await expect(await post('auth/register', {email, password}), 200);
  let login = await (await expect(await post('auth/login', {email, password}), 200)).json();
  assert.equal(login.status, 'true');
  const id = new mongoose.Types.ObjectId(login.data._id);
  const secret = speakeasy.generateSecret().base32;
  await mongoose.connection.collection('users').updateOne({_id: id}, {$set: {
    mfa: 'true', mfa_token: secret, password: bcrypt.hashSync(password, 6)
  }});
  const challenge = await (await expect(await post('auth/login', {email, password}), 200)).json();
  assert.equal(challenge.status, 'mfa');
  await expect(await post('auth/user/get', {}, {token: challenge.token}), 401);
  const code = speakeasy.totp({secret, encoding: 'base32'});
  login = await (await expect(await post('auth/otp-verify', {
    challenge: challenge.token, verification_code: code
  }), 200)).json();
  assert.equal(login.status, 'true');

  const upload = await fetch(origin + "/api/media/upload-files", {
    method: "POST", headers: { token: login.token }, body: new FormData(),
  });
  await expect(upload, 400);
  assert.equal((await upload.json()).message, "Provide one JPEG, PNG or GIF image");

  const unauthorized = io(origin, {transports: ['websocket'], reconnection: false});
  assert.match((await once(unauthorized, 'connect_error'))[0].message, /Unauthorized/);
  unauthorized.close();
  const client = io(origin, {transports: ['websocket'], auth: {token: login.token}, reconnection: false});
  await once(client, 'connect');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const number = `+1202555${String(crypto.randomInt(100, 200)).padStart(4, '0')}`;
  const from = '+12025550104';
  const signingKey = publicKey.export({format: 'der', type: 'spki'}).subarray(-32).toString('base64');
  const setting = await mongoose.connection.collection('settings').insertOne({
    number, type: 'telnyx', user: id, emailnotification: 'true'
  });
  function sign(body) {
    const timestamp = String(Math.floor(Date.now()/1000));
    return {
      'telnyx-timestamp': timestamp,
      'telnyx-signature-ed25519': crypto.sign(null, Buffer.from(timestamp + '|' + body), privateKey).toString('base64')
    };
  }
  const inboundId = crypto.randomUUID();
  const outboundId = crypto.randomUUID();
  const inbound = JSON.stringify({data: {event_type: 'message.received', payload: {
    id: inboundId, from: {phone_number: from}, to: [{phone_number: number}],
    media: [], text: 'synthetic SMS'
  }}});
  const messages = mongoose.connection.collection('messages');
  await expect(await post('setting/receive-sms/telnyx', inbound, sign(inbound)), 401);
  assert.equal(await messages.countDocuments({sid: inboundId}), 0);

  const keyRoute = 'setting/telnyx-signing-key';
  const input = {setting: setting.insertedId, telnyx_public_key: signingKey};
  const auth = {token: login.token};
  await expect(await post('setting/get-number', {type: 'didforsale'}), 401);
  for (const [type, code] of [['twilio', 404], ['didforsale', 400]]) {
    await expect(await post('setting/receive-sms/' + type, {}), code);
    await expect(await post('setting/sms-status/' + type, {}), code);
  }
  for (const route of ['create', 'save/setting']) {
    await expect(await post('email/' + route, {}, auth), 404);
  }
  for (const route of ['setting-get', 'delete']) {
    await expect(await fetch(origin + '/api/email/' + route, {headers: auth}), 404);
  }
  await expect(await post(keyRoute, input), 401);
  await expect(await post(keyRoute, {...input, telnyx_public_key: 'invalid'}, auth), 400);
  const settings = mongoose.connection.collection('settings');
  const otherOwner = await settings.insertOne({
    number: '+12025550199', type: 'telnyx', user: new mongoose.Types.ObjectId()
  });
  const didProfile = await settings.insertOne({
    number: '+12025550198', type: 'didforsale', user: id
  });
  for (const [type, record] of [['telnyx', setting], ['didforsale', didProfile]]) {
    const profile = `Synthetic profile via ${type}`;
    await expect(await post('setting/create', {
      type, profile, setting: otherOwner.insertedId,
    }, auth), 400);
    assert.equal((await settings.findOne({ _id: otherOwner.insertedId })).profile, undefined);
    const saved = await expect(await post('setting/create', {
      type, profile, setting: record.insertedId,
    }, auth), 200);
    assert.equal((await saved.json()).data.profile, profile);
    const stored = await settings.findOne({ _id: record.insertedId });
    assert.equal(stored.profile, profile);
  }
  await expect(await post(keyRoute, {...input, setting: otherOwner.insertedId}, auth), 404);
  await expect(await post(keyRoute, {...input, setting: didProfile.insertedId}, auth), 404);
  await expect(await post(keyRoute, {...input, telnyx_public_key: ' ' + signingKey + ' '}, auth), 200);
  assert.equal((await mongoose.connection.collection('settings').findOne({_id: setting.insertedId})).telnyx_public_key, signingKey);

  await expect(await post('setting/receive-sms/telnyx', inbound), 401);
  await expect(await post('setting/receive-sms/telnyx', inbound + ' ', sign(inbound)), 401);
  assert.equal(await messages.countDocuments({sid: inboundId}), 0);
  const event = once(client, 'user_message');
  await expect(await post('setting/receive-sms/telnyx', inbound, sign(inbound)), 200);
  assert.equal((await settings.findOne({_id: setting.insertedId})).emailnotification, 'true');
  const [incoming] = await event;
  assert.equal(incoming.message, 'synthetic SMS');
  assert.equal(incoming.type, 'receive');
  assert.equal(incoming.notificationId, setting.insertedId + ':' + inboundId);
  assert.equal((await messages.findOne({sid: inboundId})).user.toString(), id.toString());
  const list = await (await expect(await post('setting/sms-number-list', {
    setting: setting.insertedId
  }, {token: login.token}), 200)).json();
  assert.equal(list[0].message, 'synthetic SMS');
  const conversation = await (await expect(await post('setting/message-list', {
    number: list[0], profile: setting.insertedId
  }, auth), 200)).json();
  assert.equal(conversation.find(message => message.sid === inboundId).message, 'synthetic SMS');
  const { parseCsv, contactIndex, displayName } = require('../frontend/src/contacts.mjs');
  const contacts = mongoose.connection.collection('contacts');
  const before = await messages.findOne({sid: inboundId});
  const foreign = await contacts.insertOne({user: new mongoose.Types.ObjectId(), first_name: 'Other', number: from});
  await expect(await post('contact/delete', {contact_id: foreign.insertedId}, auth), 404);
  const rows = parseCsv('first_name,last_name,number,note\nAlex,Rivera,(202) 555-0104,"Example, only"\nDuplicate,,+12025550104,\nBad,,abc,\nMissing,row\nSam,,+442079460123,');
  const importRows = async () => (await expect(await post('contact/multiple-add', {contacts: rows}, auth), 200)).json();
  assert.deepEqual((await importRows()).data, {imported: 2, duplicate: 1, invalid: 2, overLimit: 0});
  assert.equal((await importRows()).data.imported, 0);
  const book = async () => (await (await expect(await fetch(origin + '/api/contact/get-all', {headers: auth}), 200)).json()).data;
  const initial = await book();
  assert.equal(initial.length, 2);
  const selected = initial.find(c => c.number === from);
  assert.equal(selected.note, 'Example, only');
  assert.equal(displayName(contactIndex(initial, String(id)), list[0]._id), 'Alex Rivera');
  const target = {contact_id: selected._id};
  await expect(await post('contact/update', {...target, first_name: 'New', number: from}, auth), 200);
  assert.equal(displayName(contactIndex(await book(), String(id)), from), 'New');
  await expect(await post('contact/delete', target, auth), 200);
  assert.equal((await book()).length, 1);
  assert.deepEqual(await messages.findOne({sid: inboundId}), before);
  await expect(await post('contact/create', {first_name: 'Again', number: from}, auth), 200);
  assert.deepEqual(await messages.findOne({sid: inboundId}), before);
  const batch = Array.from({length: 499}, (_, i) => ({
    first_name: 'Synthetic', number: '+1202556' + String(i).padStart(4, '0')
  }));
  const concurrent = await Promise.all([1, 2].map(async () =>
    (await expect(await post('contact/multiple-add', {contacts: batch}, auth), 200)).json()
  ));
  assert.equal(concurrent.reduce((sum, result) => sum + result.data.imported, 0), 498);
  assert.equal(concurrent.reduce((sum, result) => sum + result.data.overLimit, 0), 2);
  assert.equal((await book()).length, 500);
  console.log('PASS CSV import, duplicates, owner isolation, rename, deletion and unchanged SMS');

  await messages.insertOne({
    // Inbox sorts by ObjectId. Make the fixture later across independent Node processes.
    _id: mongoose.Types.ObjectId.createFromTime(before._id.getTimestamp().getTime() / 1000 + 1),
    sid: outboundId, user: id, setting: setting.insertedId, type: 'send', status: 'sent',
    number: from, telnyx_number: number, created_at: new Date(), contact: foreign.insertedId
  });
  const inbox = async profile => (await expect(await post('setting/sms-number-list', {setting: profile}, auth), 200)).json();
  const [sent] = await inbox(setting.insertedId);
  assert.equal(sent.type, 'send');
  assert.equal(sent.contact, undefined);
  assert.equal(displayName(contactIndex(await book(), String(id)), sent._id), 'Again');
  assert.deepEqual(await inbox(didProfile.insertedId), []);
  const delivery = JSON.stringify({data: {payload: {
    id: outboundId, from: {phone_number: number}, to: [{phone_number: from, status: 'delivered'}]
  }}});
  await expect(await post('setting/sms-status/telnyx', delivery, sign(delivery)), 200);
  assert.equal((await messages.findOne({sid: outboundId})).status, 'delivered');
  client.close();
  await mongoose.disconnect();
  console.log('PASS HTTP, registration, login, TOTP, Socket.IO auth, signed Telnyx SMS and delivery status');
}
main().catch(error => { console.error(error); process.exit(1); });

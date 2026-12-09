import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { test } from 'node:test';
import { createBrowserVoice, normalizePhoneNumber } from '../../../src/core/browser-voice.js';

function fixture() {
  let locked = false;
  const locks = {
    async request(_name, _options, callback) {
      if (locked) return callback(null);
      locked = true;
      try { return await callback({}); }
      finally { locked = false; }
    },
  };
  function makeLine() {
    const client = new EventEmitter();
    const ready = once(client, 'telnyx.ready');
    const events = [];
    const state = {};
    let audio = { pause() {}, srcObject: null };
    const makeCall = (id, direction = 'inbound') => ({
      id, direction, state: 'ringing', options: { remoteCallerNumber: '+12025550102' },
      localStream: { getTracks: () => [{ stop: () => events.push('track stopped') }] },
      async hangup() { events.push(`hangup ${id}`); },
      async answer() { events.push('answer'); },
      muteAudio() { events.push('muted'); },
      unmuteAudio() { events.push('unmuted'); },
      dtmf(key) { events.push(key); },
      async toggleHold() { events.push('hold toggled'); },
    });
    const notify = call => client.emit('telnyx.notification', { type: 'callUpdate', call });
    client.connect = async () => client.emit('telnyx.ready');
    client.disconnect = async () => events.push('disconnected');
    client.newCall = options => ({ ...makeCall('out', 'outbound'), state: 'trying', options });

    const voice = createBrowserVoice({
      state, createClient: async () => client, getToken: async () => ({ token: 'test', registrationId: 'line' }),
      locks, getAudio: () => audio, startRingtone: () => events.push('ring'), stopRingtone: () => {},
    });
    return { state, voice, client, events, ready, makeCall, notify };
  }
  return { makeLine };
}

test('normalizes pasted international numbers and rejects SIP URIs and DTMF-only input', () => {
  assert.equal(normalizePhoneNumber(' +1 (202) 555-0101 '), '+12025550101');
  for (const invalid of ['911', 'sip:user@example.test', '+0123', '*123#', '+1 202 555 0101 x4']) {
    assert.equal(normalizePhoneNumber(invalid), null);
  }
});

test('registers one tab and supports inbound controls, DTMF, and outbound cleanup', async () => {
  const { makeLine } = fixture();
  const line = makeLine();
  const second = makeLine();
  const registration = line.voice.connect('profile');
  await line.ready;
  assert.equal(line.state.status, 'Connected');
  await second.voice.connect('profile');
  assert.match(second.state.error, /another tab/);

  const ring = line.makeCall('in');
  line.notify(ring);
  assert.equal(line.state.incoming, true);
  assert.equal(line.state.remote, '+12025550102');
  assert.ok(line.events.includes('ring'));
  line.notify(line.makeCall('busy'));
  assert.ok(line.events.includes('hangup busy'));
  await line.voice.answer();
  ring.state = 'active';
  line.notify(ring);
  assert.ok(line.state.startedAt);
  line.voice.mute();
  line.voice.mute();
  line.voice.dtmf('#');
  await line.voice.hold();
  assert.deepEqual(line.events.slice(-5), ['answer', 'muted', 'unmuted', '#', 'hold toggled']);
  ring.state = 'destroy';
  line.notify(ring);
  assert.equal(line.state.callState, '');
  assert.ok(line.events.includes('track stopped'));

  line.voice.dial('+1 (202) 555-0101', '+12025550102');
  assert.equal(line.state.remote, '+12025550101');
  line.voice.hangup();
  await new Promise(setImmediate);
  assert.equal(line.state.callState, '');
  assert.ok(line.events.includes('hangup out'));
  await line.voice.disconnect();
  await registration;
  assert.equal(line.state.status, 'Disconnected');
});

test('recovers signaling, stops on auth failure and surfaces denied microphone permission', async () => {
  const line = fixture().makeLine();
  const registration = line.voice.connect('profile');
  await line.ready;
  line.client.emit('telnyx.socket.close');
  assert.equal(line.state.status, 'Reconnecting');
  line.client.emit('telnyx.ready');
  assert.equal(line.state.status, 'Connected');
  line.notify(line.makeCall('in'));
  line.client.emit('telnyx.error', { error: { code: 42001 } });
  assert.match(line.state.error, /Microphone permission was denied/);
  line.client.emit('telnyx.error', { error: { code: 46002 } });
  await registration;
  assert.equal(line.state.status, 'Disconnected');
  assert.match(line.state.error, /Telnyx login failed/);
});

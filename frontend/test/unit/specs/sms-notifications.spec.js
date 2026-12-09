import assert from 'node:assert/strict';
import test from 'node:test';
import { createSmsNotifications } from '../../../src/core/sms-notifications.js';

const incoming = { type: 'receive', notificationId: 'profile:message', number: '5550100', message: 'synthetic text' };

function fixture() {
  const saved = new Map();
  const shown = [];
  const pending = new Map();
  let requests = 0;
  const oscillators = [];
  const envelopes = [];
  const browser = {
    localStorage: {
      getItem: key => saved.get(key),
      setItem: (key, value) => saved.set(key, value),
    },
    navigator: {
      locks: {
        request(key, callback) {
          const next = (pending.get(key) ?? Promise.resolve()).then(callback);
          pending.set(key, next);
          return next;
        },
      },
    },
    Notification: class {
      static permission = 'granted';
      static async requestPermission() {
        requests++;
        return this.permission;
      }
      constructor(title, options) { shown.push({ title, ...options }); }
    },
    AudioContext: class {
      state = 'suspended';
      currentTime = 0;
      async resume() { this.state = 'running'; }
      createOscillator() {
        const oscillator = {
          frequency: {},
          connect: gain => gain,
          start(time) { this.startedAt = time; },
          stop(time) { this.stoppedAt = time; },
          disconnect() { this.disconnected = true; },
        };
        oscillators.push(oscillator);
        return oscillator;
      }
      createGain() {
        const automation = [];
        const envelope = {
          automation,
          connect() {},
          disconnect() { this.disconnected = true; },
          gain: {
            setValueAtTime: (...args) => automation.push(['set', ...args]),
            linearRampToValueAtTime: (...args) => automation.push(['linear', ...args]),
            exponentialRampToValueAtTime: (...args) => automation.push(['exponential', ...args]),
          },
        };
        envelopes.push(envelope);
        return envelope;
      }
    },
  };
  return { browser, shown, requests: () => requests, oscillators, envelopes };
}

test('alerts only on identified inbound events and deduplicates across tabs and reloads', async () => {
  const { browser, shown, oscillators } = fixture();
  const first = createSmsNotifications('user', browser);
  await first.receive(incoming);
  assert.equal(shown.length, 0);
  first.setPreference('desktop', true);
  first.setPreference('sound', true);
  const second = createSmsNotifications('user', browser);
  assert.deepEqual(second.getPreferences(), { sound: true, desktop: true, preview: false, volume: 0.5 });
  await first.enableAudio();
  await second.enableAudio();
  await first.receive({ ...incoming, type: 'send' });
  await first.receive({ type: 'receive', _id: 'historical' });
  await first.receive({ message: 'call' });
  assert.equal(shown.length, 0);
  assert.equal(oscillators.length, 0);

  await Promise.all([first.receive(incoming), second.receive(incoming)]);
  await createSmsNotifications('user', browser).receive(incoming);
  assert.equal(shown.length, 1);
  assert.equal(oscillators.length, 20);
  assert.equal(shown[0].body, 'A new text message arrived.');
  assert.equal(createSmsNotifications('other', browser).getPreferences().desktop, false);

  first.setPreference('preview', true);
  await second.receive({ ...incoming, notificationId: 'profile:second-message' });
  assert.equal(shown[1].body, '5550100\nsynthetic text');
});

test('live events never prompt and denied or unsupported desktop alerts are safe', async () => {
  const { browser, shown, requests } = fixture();
  const notifications = createSmsNotifications('user', browser);
  notifications.setPreference('desktop', true);
  browser.Notification.permission = 'default';
  await notifications.receive(incoming);
  assert.equal(requests(), 0);
  await notifications.requestDesktopPermission();
  assert.equal(requests(), 1);
  browser.Notification.permission = 'denied';
  await notifications.receive(incoming);
  assert.equal(await notifications.requestDesktopPermission(), 'denied');
  assert.equal(requests(), 1);
  delete browser.Notification;
  await notifications.receive(incoming);
  assert.equal(notifications.desktopPermission(), 'unsupported');
  assert.equal(shown.length, 0);
});

test('preview and incoming alerts use the saved volume and release the preset audio nodes', async () => {
  const { browser, oscillators, envelopes } = fixture();
  const notifications = createSmsNotifications('user', browser);
  notifications.setPreference('sound', true);
  notifications.setPreference('volume', 0);
  const reloaded = createSmsNotifications('user', browser);
  assert.equal(reloaded.getPreferences().volume, 0);
  await reloaded.enableAudio();

  assert.equal(reloaded.play(), false);
  await reloaded.receive(incoming);
  assert.equal(oscillators.length, 0);

  notifications.setPreference('volume', 0.25);
  assert.equal(reloaded.play(), true);
  await reloaded.receive(incoming);
  assert.equal(oscillators.length, 40);
  const peak = 0.23 * 0.82 * 0.25;
  assert.deepEqual(envelopes[0].automation, [
    ['set', 0, 0],
    ['linear', peak, 0.01],
    ['exponential', peak * 0.1, 3.8 * 0.8],
    ['linear', 0, 3.8],
  ]);
  assert.deepEqual(envelopes[20].automation, envelopes[0].automation);
  assert.equal(oscillators[0].type, 'sine');
  assert.equal(oscillators[0].frequency.value, 130.81);
  assert.equal(oscillators[19].startedAt, 0.75);
  assert.equal(oscillators[19].frequency.value, 261.83 * 1.07);
  assert.equal(oscillators[19].stoppedAt, 0.75 + 2.9 * 0.7);

  for (const [index, oscillator] of oscillators.entries()) {
    oscillator.onended();
    assert.equal(oscillator.disconnected, true);
    assert.equal(envelopes[index].disconnected, true);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createSmsNotifications } from '../../../src/core/sms-notifications.js';

const incoming = { type: 'receive', notificationId: 'profile:message', number: '5550100', message: 'synthetic text' };

function fixture() {
  const saved = new Map();
  const shown = [];
  const pending = new Map();
  let requests = 0;
  let tones = 0;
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
        return { frequency: {}, connect: gain => gain, start() { tones++; }, stop() {} };
      }
      createGain() {
        return {
          connect() {},
          gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        };
      }
    },
  };
  return { browser, shown, requests: () => requests, tones: () => tones };
}

test('alerts only on identified inbound events and deduplicates across tabs and reloads', async () => {
  const { browser, shown, tones } = fixture();
  const first = createSmsNotifications('user', browser);
  await first.receive(incoming);
  assert.equal(shown.length, 0);
  first.setPreference('desktop', true);
  first.setPreference('sound', true);
  const second = createSmsNotifications('user', browser);
  assert.deepEqual(second.getPreferences(), { sound: true, desktop: true, preview: false });
  await first.enableAudio();
  await second.enableAudio();
  await first.receive({ ...incoming, type: 'send' });
  await first.receive({ type: 'receive', _id: 'historical' });
  await first.receive({ message: 'call' });
  assert.equal(shown.length, 0);
  assert.equal(tones(), 0);

  await Promise.all([first.receive(incoming), second.receive(incoming)]);
  await createSmsNotifications('user', browser).receive(incoming);
  assert.equal(shown.length, 1);
  assert.equal(tones(), 1);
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

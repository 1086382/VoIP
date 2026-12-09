import sound from '../../../notification_sounds.json' with { type: 'json' };

function normalizeVolume(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : sound.volume;
}

export function createSmsNotifications(account, browser = window) {
  const key = 'voip:sms-notifications:' + account;
  let preferences = { sound: false, desktop: false, preview: false };
  const seen = new Map();
  let audio;
  let closed = false;

  function read(name, fallback) {
    try {
      return JSON.parse(browser.localStorage.getItem(name)) ?? fallback;
    } catch {
      return fallback;
    }
  }

  function write(name, value) {
    try {
      browser.localStorage.setItem(name, JSON.stringify(value));
    } catch {
      // Preferences and duplicate protection still work in this tab.
    }
  }

  function getPreferences() {
    const settings = { ...preferences, ...read(key, {}) };
    settings.volume = normalizeVolume(settings.volume);
    return settings;
  }

  function setPreference(name, value) {
    preferences = { ...getPreferences(), [name]: name === 'volume' ? normalizeVolume(value) : value };
    write(key, preferences);
  }

  function play() {
    if (audio?.state !== 'running') return false;
    const { volume } = getPreferences();
    if (volume === 0) return false;

    const now = audio.currentTime;
    for (const tone of sound.tones) {
      const start = now + tone.start;
      for (const partial of sound.partials) {
        const duration = tone.duration * partial.duration;
        const end = start + duration;
        const peak = sound.peakGain * tone.gain * partial.amplitude * volume;
        const oscillator = audio.createOscillator();
        const envelope = audio.createGain();
        oscillator.type = sound.waveform;
        oscillator.frequency.value = tone.frequency * partial.ratio;
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(peak, start + sound.attack);
        envelope.gain.exponentialRampToValueAtTime(peak * sound.decayLevel, start + duration * sound.decayPoint);
        envelope.gain.linearRampToValueAtTime(0, end);
        oscillator.connect(envelope).connect(audio.destination);
        oscillator.onended = () => {
          oscillator.disconnect();
          envelope.disconnect();
        };
        oscillator.start(start);
        oscillator.stop(end);
      }
    }
    return true;
  }

  async function enableAudio() {
    const AudioContext = browser.AudioContext || browser.webkitAudioContext;
    if (!AudioContext) return false;
    try {
      audio ??= new AudioContext();
      await audio.resume();
      return audio.state === 'running';
    } catch {
      return false;
    }
  }

  function desktopPermission() {
    return browser.Notification?.permission ?? 'unsupported';
  }

  async function requestDesktopPermission() {
    try {
      if (desktopPermission() === 'default') await browser.Notification.requestPermission();
    } catch {
      // The browser can disallow a prompt in this context.
    }
    return desktopPermission();
  }

  function showDesktop(body, tag) {
    if (desktopPermission() !== 'granted') return false;
    try {
      const notification = new browser.Notification('New SMS', { body, tag, dir: 'auto' });
      notification.onclick = () => {
        browser.focus();
        notification.close();
      };
      return true;
    } catch {
      return false;
    }
  }

  function deliverOnce(channel, id, deliver) {
    const storageKey = key + ':' + channel;
    const notify = () => {
      if (closed) return;
      const recent = new Set([...read(storageKey, []), ...(seen.get(channel) ?? [])]);
      if (recent.has(id) || !deliver()) return;
      recent.add(id);
      const retained = [...recent].slice(-256);
      seen.set(channel, retained);
      write(storageKey, retained);
    };
    return browser.navigator.locks?.request(storageKey, notify) ?? Promise.resolve().then(notify);
  }

  async function receive(event) {
    if (event?.type !== 'receive' || typeof event.notificationId !== 'string' || !event.notificationId) return;
    const settings = getPreferences();
    const id = event.notificationId;
    const deliveries = [];
    if (settings.sound && audio?.state === 'running') {
      deliveries.push(deliverOnce('sound', id, play));
    }
    if (settings.desktop && desktopPermission() === 'granted') {
      const body = settings.preview
        ? [event.number, event.message?.slice(0, 120)].filter(Boolean).join('\n')
        : 'A new text message arrived.';
      deliveries.push(deliverOnce('desktop', id, () => showDesktop(body, key + ':' + id)));
    }
    await Promise.allSettled(deliveries);
  }

  function close() {
    closed = true;
    if (audio && audio.state !== 'closed') audio.close().catch(() => {});
  }

  return {
    getPreferences, setPreference, enableAudio, play, desktopPermission,
    requestDesktopPermission, showDesktop, receive, close,
  };
}

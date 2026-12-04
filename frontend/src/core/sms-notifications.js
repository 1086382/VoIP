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
    return { ...preferences, ...read(key, {}) };
  }

  function setPreference(name, enabled) {
    preferences = { ...getPreferences(), [name]: enabled };
    write(key, preferences);
  }

  function play() {
    if (audio?.state !== 'running') return false;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const start = audio.currentTime;
    tone.frequency.value = 660;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.12, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.23);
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

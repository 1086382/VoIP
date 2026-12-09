const ended = new Set(['hangup', 'destroy', 'purge']);
const authErrors = new Set([46001, 46002, 46003]);

export function normalizePhoneNumber(input) {
  const number = input.trim().replace(/[\s().-]/g, '');
  return /^\+[1-9]\d{1,14}$/.test(number) ? number : null;
}

export function createBrowserVoice({ state, createClient, getToken, locks, getAudio, startRingtone, stopRingtone }) {
  let session = null;
  let call = null;
  let refreshPending = false;
  let closing = Promise.resolve();

  function releaseMedia() {
    call?.localStream?.getTracks().forEach(track => track.stop());
    const audio = getAudio();
    if (audio) {
      audio.pause();
      audio.srcObject = null;
    }
  }

  function clearCall() {
    stopRingtone();
    releaseMedia();
    call = null;
    Object.assign(state, { callState: '', remote: '', incoming: false, muted: false, startedAt: 0, audioBlocked: false });
  }

  function disconnect(message = '') {
    const previous = session;
    session = null;
    refreshPending = false;
    const currentCall = call;
    clearCall();
    state.status = 'Disconnected';
    state.error = message;
    state.connectedProfile = null;
    if (!previous) return closing;
    clearTimeout(previous.timeout);
    clearTimeout(previous.renewal);
    const client = previous.client;
    if (client) {
      for (const [name, handler] of previous.listeners) client.off(name, handler);
    }
    closing = (async () => {
      try {
        if (currentCall) Promise.resolve(currentCall.hangup()).catch(() => {});
      } finally {
        try {
          if (client) await client.disconnect();
        } finally {
          previous.release?.();
        }
      }
    })().catch(() => {});
    return closing;
  }

  function renew(current) {
    if (session !== current) return;
    if (call) {
      refreshPending = true;
      return;
    }
    const { profileId } = current;
    disconnect();
    void connect(profileId);
  }

  function onCallUpdate(current, next) {
    if (ended.has(next.state)) {
      if (call?.id !== next.id) return;
      clearCall();
      if (refreshPending) renew(current);
      return;
    }
    if (call && call.id !== next.id) {
      if (next.direction === 'inbound' && next.state === 'ringing') {
        Promise.resolve(next.hangup()).catch(() => {});
      }
      return;
    }
    if (!call && next.direction === 'inbound' && next.state !== 'ringing') return;
    call = next;
    state.callState = next.state;
    state.incoming = next.direction === 'inbound' && next.state === 'ringing';
    state.remote = (next.direction === 'inbound' ? next.options?.remoteCallerNumber : next.options?.destinationNumber)
      || 'Unknown number';
    if (state.incoming) {
      startRingtone();
    } else {
      stopRingtone();
    }
    if (next.state === 'active' && !state.startedAt) state.startedAt = Date.now();
  }

  async function setup(current, token) {
    const client = await createClient(token);
    if (session !== current) {
      await client.disconnect();
      return;
    }
    current.client = client;
    const listen = (name, handler) => {
      const listener = data => {
        if (session === current) handler(data);
      };
      current.listeners.push([name, listener]);
      client.on(name, listener);
    };
    const codeOf = event => Number(event?.error?.code ?? event?.warning?.code ?? event?.code);
    listen('telnyx.ready', () => {
      clearTimeout(current.timeout);
      state.status = 'Connected';
      state.error = '';
    });
    listen('telnyx.socket.close', () => {
      state.status = 'Reconnecting';
      clearTimeout(current.timeout);
      current.timeout = setTimeout(() => {
        disconnect('Voice reconnection timed out. Select Connect to try again.');
      }, 90_000);
    });
    listen('telnyx.error', event => {
      const code = codeOf(event);
      if (authErrors.has(code)) {
        disconnect('Telnyx login failed. Check the telephony credential and contact your administrator.');
      } else if (code === 45003) {
        disconnect('Voice could not reconnect. Select Connect to try again.');
      } else if (code >= 42001 && code <= 42003) {
        mediaError(event?.error ?? event, code);
      } else if (call) {
        state.error = 'A voice call error occurred.';
      }
    });
    listen('telnyx.rtc.mediaError', event => mediaError(event?.error ?? event));
    listen('telnyx.warning', event => {
      if (codeOf(event) === 34001) renew(current);
    });
    listen('telnyx.notification', event => {
      if (event?.type === 'callUpdate' && event.call) onCallUpdate(current, event.call);
      if (event?.type === 'userMediaError') mediaError(event.error);
    });
    current.timeout = setTimeout(() => {
      disconnect('Voice connection timed out. Check your network and select Connect to try again.');
    }, 35_000);
    // Provider-issued voice tokens last 24 hours. The SDK warning below also
    // covers provider clock differences. Defer registration changes during calls.
    current.renewal = setTimeout(() => renew(current), (24 * 60 - 5) * 60_000);
    await client.connect();
  }

  async function connect(profileId) {
    if (session) return;
    if (!locks) {
      state.error = 'Voice requires a secure browser with Web Locks support.';
      return;
    }
    const current = { profileId, listeners: [] };
    session = current;
    state.connectedProfile = profileId;
    state.status = 'Connecting';
    state.error = '';
    try {
      await closing;
      if (session !== current) return;
      const { token, registrationId } = await getToken(profileId);
      if (session !== current) return;
      await locks.request(`voip-browser-voice:${registrationId}`, { ifAvailable: true }, async lock => {
        if (session !== current) return;
        if (!lock) throw new Error('Voice is connected or connecting in another tab.');
        const released = new Promise(resolve => { current.release = resolve; });
        try {
          await setup(current, token);
        } catch {
          if (session === current) {
            disconnect('Unable to connect to Telnyx. Check your network and voice setup.');
          }
        }
        await released;
      });
    } catch (error) {
      if (session === current) disconnect(error?.message || 'Unable to connect to Telnyx.');
    }
  }

  function mediaError(error, code) {
    const message = error?.name === 'NotAllowedError' || code === 42001
      ? 'Microphone permission was denied. Allow microphone access in your browser and try again.'
      : 'The microphone could not be started. Check your audio device and browser permissions.';
    hangup();
    state.error = message;
  }

  function dial(number, callerId) {
    if (!session?.client || state.status !== 'Connected' || call || refreshPending) return;
    const destination = normalizePhoneNumber(number);
    if (!destination) {
      state.error = 'Enter a phone number with + and its country code.';
      return;
    }
    state.error = '';
    try {
      const next = session.client.newCall({
        destinationNumber: destination,
        callerNumber: callerId,
        audio: true,
        video: false,
        remoteElement: getAudio(),
      });
      onCallUpdate(session, next);
    } catch {
      state.error = 'Could not start the call. Check the number and voice connection.';
    }
  }

  async function answer() {
    if (!state.incoming || !call) return;
    const ringing = call;
    state.callState = 'answering';
    state.incoming = false;
    stopRingtone();
    try {
      await ringing.answer({ audio: true, video: false, remoteElement: getAudio() });
    } catch (error) {
      if (call?.id === ringing.id) mediaError(error);
    }
  }

  function hangup() {
    if (!call) return;
    const ending = call;
    const current = session;
    state.incoming = false;
    state.callState = 'ending';
    stopRingtone();
    releaseMedia();
    Promise.resolve(ending.hangup()).catch(() => {
      if (call?.id === ending.id) disconnect('Could not end the call cleanly. Voice was disconnected.');
    }).finally(() => {
      if (call?.id !== ending.id) return;
      clearCall();
      if (refreshPending) renew(current);
    });
  }

  function mute() {
    if (!call || !['active', 'held'].includes(state.callState)) return;
    if (state.muted) call.unmuteAudio();
    else call.muteAudio();
    state.muted = !state.muted;
  }

  async function hold() {
    if (!call || !['active', 'held'].includes(state.callState)) return;
    try {
      await call.toggleHold();
    } catch {
      state.error = 'Could not change the call hold state.';
    }
  }

  function dtmf(key) {
    if (state.callState === 'active' && /^[0-9*#]$/.test(key)) call?.dtmf(key);
  }

  return { connect, disconnect, dial, answer, hangup, mute, hold, dtmf };
}

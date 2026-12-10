<template>
  <audio ref="remoteAudio" autoplay playsinline @loadedmetadata="playAudio" />
  <b-modal v-model="open" title="Phone" no-footer>
    <p role="status">{{ state.status }}<span v-if="lineLabel"> · {{ lineLabel }}</span></p>
    <p v-if="preferences.error || state.error" role="alert" class="text-danger">
      {{ state.error || preferences.error }}
    </p>
    <p v-if="!preferences.enabled && !state.connectedProfile">
      Choose a Telnyx profile and enable voice in Settings → Voice.
    </p>
    <div class="d-flex gap-2 mb-3">
      <button v-if="!state.connectedProfile" class="btn btn-outline-primary" type="button"
        :disabled="!preferences.enabled" @click="connect">Connect</button>
      <button v-else class="btn btn-outline-secondary" type="button" @click="voice.disconnect()">
        Disconnect
      </button>
    </div>

    <div v-if="state.callState" class="mb-3">
      <p role="status">{{ state.incoming ? 'Incoming call' : callStatus }} · {{ state.remote }}
        <span v-if="state.startedAt"> · {{ duration }}</span>
      </p>
      <div class="d-flex gap-2 flex-wrap">
        <button v-if="state.incoming" type="button" class="btn btn-success" @click="voice.answer()">Answer</button>
        <button type="button" class="btn btn-danger" :disabled="state.callState === 'ending'" @click="voice.hangup()">
          {{ state.incoming ? 'Decline' : 'Hang up' }}
        </button>
        <button v-if="state.startedAt" type="button" class="btn btn-outline-secondary" @click="voice.mute()">
          {{ state.muted ? 'Unmute' : 'Mute' }}
        </button>
        <button v-if="['active', 'held'].includes(state.callState)" type="button" class="btn btn-outline-secondary"
          @click="voice.hold()">{{ state.callState === 'held' ? 'Resume' : 'Hold' }}</button>
        <button v-if="state.audioBlocked" type="button" class="btn btn-outline-primary" @click="playAudio">
          Play call audio
        </button>
      </div>
    </div>

    <form v-else class="mb-3" @submit.prevent="dial">
      <p v-if="activePreferences.callerIdWarning" role="status">{{ activePreferences.callerIdWarning }}</p>
      <label class="form-label" for="voice-number">Phone number</label>
      <input id="voice-number" v-model="number" class="form-control mb-2"
        type="tel" inputmode="tel" autocomplete="off" placeholder="+1 555 010 0200">
      <label v-if="activePreferences.callerIds.length" class="form-label" for="voice-caller-id">Caller ID</label>
      <select v-if="activePreferences.callerIds.length" id="voice-caller-id" v-model="callerId" class="form-select mb-2">
        <option v-for="id in activePreferences.callerIds" :key="id" :value="id">{{ id }}</option>
      </select>
      <div class="d-flex gap-2">
        <button class="btn btn-success" type="submit" :disabled="state.status !== 'Connected' || !number || !callerId">Call</button>
        <button class="btn btn-outline-secondary" type="button" @click="number = number.slice(0, -1)">Backspace</button>
        <button class="btn btn-outline-secondary" type="button" @click="number = ''">Clear</button>
      </div>
    </form>
    <div class="phone-keys">
      <button v-for="key in keys" :key="key" class="btn btn-outline-secondary" type="button"
        :disabled="Boolean(state.callState) && (state.callState !== 'active' || key === '+')"
        @click="pressKey(key)">{{ key }}</button>
    </div>
  </b-modal>

  <aside v-if="state.callState && !open" class="voice-call-banner shadow rounded p-2" aria-label="Phone call">
    <div role="status">{{ state.incoming ? 'Incoming call' : callStatus }} · {{ state.remote }}</div>
    <button v-if="state.incoming" type="button" class="btn btn-sm btn-success m-1" @click="open = true; voice.answer()">
      Answer
    </button>
    <button type="button" class="btn btn-sm btn-danger m-1" :disabled="state.callState === 'ending'" @click="voice.hangup()">
      {{ state.incoming ? 'Decline' : 'Hang up' }}
    </button>
    <button type="button" class="btn btn-sm btn-outline-secondary m-1" @click="open = true">Phone</button>
  </aside>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import ApiService from '@/core/services/api.service';
import { createBrowserVoice } from '@/core/browser-voice';

const props = defineProps({ profile: Object });
const open = ref(false);
const number = ref('');
const callerId = ref('');
const remoteAudio = ref(null);
const now = ref(Date.now());
const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#', '+'];
const state = reactive({ status: 'Disconnected', error: '', callState: '', connectedProfile: null });
const emptyPreferences = { available: false, enabled: false, callerIds: [], callerId: '', error: '', loading: false };
const preferences = ref({ ...emptyPreferences });
const activePreferences = ref({ ...emptyPreferences });
const profileId = computed(() => props.profile?.type === 'telnyx' ? props.profile._id : null);
const lineLabel = ref('');
let audioContext;
let ringTimer;
const ringNodes = new Set();
let loadSequence = 0;
let clock;

async function unlockAudio() {
  try {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    audioContext ??= new AudioContext();
    await audioContext.resume();
    if (state.incoming) startRingtone();
  } catch {
    // Call controls remain available if the browser blocks ringtone playback.
  }
}

function startRingtone() {
  if (ringTimer || audioContext?.state !== 'running') return;
  const ring = () => {
    for (const offset of [0, 0.23]) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const start = audioContext.currentTime + offset;
      oscillator.frequency.value = 440;
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      gain.gain.setValueAtTime(0.1, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      oscillator.start(start);
      oscillator.stop(start + 0.18);
      ringNodes.add(oscillator);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
        ringNodes.delete(oscillator);
      };
    }
  };
  ring();
  ringTimer = setInterval(ring, 2200);
}

function stopRingtone() {
  clearInterval(ringTimer);
  ringTimer = undefined;
  for (const oscillator of ringNodes) oscillator.stop();
}

async function playAudio() {
  if (!remoteAudio.value?.srcObject) return;
  try {
    await remoteAudio.value.play();
    if (state.callState) state.audioBlocked = false;
  } catch {
    if (state.callState) state.audioBlocked = true;
  }
}

const voice = createBrowserVoice({
  state,
  createClient: async token => {
    const { TelnyxRTC } = await import('@telnyx/webrtc');
    return new TelnyxRTC({
      login_token: token, autoReconnect: true, maxReconnectAttempts: 5,
      keepConnectionAliveOnSocketClose: true, video: false,
      enableCallReports: false, debug: false,
    });
  },
  getToken: async id => {
    ApiService.setHeader();
    try {
      return (await ApiService.post(`browser-voice/${id}/token`, {})).data;
    } catch (error) {
      throw new Error(error.response?.data?.message ?? 'Could not contact the VoIP server.');
    }
  },
  locks: navigator.locks,
  getAudio: () => remoteAudio.value,
  startRingtone,
  stopRingtone,
});

watch(profileId, async id => {
  const sequence = ++loadSequence;
  preferences.value = { ...emptyPreferences, loading: Boolean(id) };
  if (!id) return;
  ApiService.setHeader();
  try {
    const { data } = await ApiService.get('browser-voice', id);
    if (sequence === loadSequence) preferences.value = { ...emptyPreferences, ...data };
  } catch {
    if (sequence === loadSequence) preferences.value = { ...emptyPreferences, error: 'Voice settings could not be loaded.' };
  }
}, { immediate: true });

watch([preferences, () => state.connectedProfile], ([settings, id]) => {
  if (!id || id === profileId.value) {
    activePreferences.value = settings;
    callerId.value = settings.callerId;
  }
  if (!id) lineLabel.value = '';
});

watch(() => state.startedAt, timestamp => {
  clearInterval(clock);
  if (timestamp) {
    now.value = Date.now();
    clock = setInterval(() => { now.value = Date.now(); }, 1000);
  }
});

const duration = computed(() => {
  const seconds = Math.max(0, Math.floor((now.value - state.startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
});

const labels = {
  new: 'Starting', requesting: 'Calling', trying: 'Calling', recovering: 'Recovering call',
  ringing: 'Ringing', answering: 'Answering', early: 'Connecting call',
  active: 'In call', held: 'On hold', ending: 'Ending call',
};
const callStatus = computed(() => labels[state.callState] ?? 'Call');

function connect() {
  if (!profileId.value || !preferences.value.enabled) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    state.error = 'Voice requires WebRTC and microphone access in a secure browser context.';
    return;
  }
  void unlockAudio();
  activePreferences.value = preferences.value;
  callerId.value = preferences.value.callerId;
  lineLabel.value = props.profile.profile || props.profile.number;
  void voice.connect(profileId.value);
}

function dial() {
  if (activePreferences.value.callerIds.includes(callerId.value)) voice.dial(number.value, callerId.value);
}

function pressKey(key) {
  if (state.callState) voice.dtmf(key);
  else if (key !== '+' || !number.value) number.value += key;
}

function show(destination) {
  if (destination && !state.callState) number.value = destination;
  open.value = true;
  if (state.connectedProfile) void unlockAudio();
}

async function save(enabled, defaultCallerId) {
  const id = profileId.value;
  if (!id) return;
  ApiService.setHeader();
  try {
    const { data } = await ApiService.put(`browser-voice/${id}`, { enabled, callerId: defaultCallerId });
    if (state.connectedProfile === id && !data.enabled) void voice.disconnect();
    if (id === profileId.value) preferences.value = { ...emptyPreferences, ...data };
  } catch (error) {
    throw new Error(error.response?.data?.message ?? 'Voice settings could not be saved.');
  }
}

function disconnect() {
  void voice.disconnect();
}

const logoutChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('voip-logout') : null;
if (logoutChannel) logoutChannel.onmessage = disconnect;

function logout() {
  logoutChannel?.postMessage('logout');
  disconnect();
}

window.addEventListener('pagehide', disconnect);
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', disconnect);
  disconnect();
  clearInterval(clock);
  logoutChannel?.close();
  void audioContext?.close().catch(() => {});
});

defineExpose({ state, profileId, preferences, show, connect, disconnect, logout, save });
</script>

<style scoped>
.phone-keys {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}
.voice-call-banner {
  position: fixed;
  z-index: 1040;
  inset: auto 1rem 1rem auto;
  max-width: calc(100vw - 2rem);
  background: var(--bs-body-bg);
  color: var(--bs-body-color);
}
</style>

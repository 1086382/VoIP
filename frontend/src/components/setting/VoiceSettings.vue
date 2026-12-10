<template>
  <p v-if="!panel?.profileId">Select a Telnyx profile to configure voice.</p>
  <p v-else-if="panel.preferences.loading" role="status">Loading voice settings…</p>
  <p v-else-if="panel.preferences.error" role="alert">{{ panel.preferences.error }}</p>
  <div v-else-if="!panel.preferences.available" role="alert">
    <p>{{ panel.preferences.unavailable || 'Voice configuration is unavailable for this profile.' }}</p>
    <p>VoIP profile ID <code>{{ panel.profileId }}</code></p>
  </div>
  <form v-else class="mt-2" @submit.prevent="save">
    <label class="form-check mb-2">
      <input v-model="enabled" type="checkbox" class="form-check-input" :disabled="saving">
      Enable voice calling
    </label>
    <p v-if="panel.preferences.callerIdWarning" role="status">{{ panel.preferences.callerIdWarning }}</p>
    <label v-if="panel.preferences.callerIds.length" class="form-label" :for="`voice-default-${fieldId}`">Default caller ID</label>
    <select v-if="panel.preferences.callerIds.length" :id="`voice-default-${fieldId}`" v-model="callerId" class="form-select mb-2" :disabled="saving">
      <option v-for="id in panel.preferences.callerIds" :key="id" :value="id">{{ id }}</option>
    </select>
    <button type="submit" class="btn btn-primary btn-sm me-2" :disabled="saving">Save</button>
    <button v-if="panel.state.connectedProfile" type="button" class="btn btn-outline-secondary btn-sm"
      @click="panel.disconnect()">Disconnect</button>
    <button v-else type="button" class="btn btn-outline-secondary btn-sm" :disabled="!panel.preferences.enabled || saving"
      @click="panel.connect()">Connect</button>
    <p class="mt-2 mb-0" role="status">{{ panel.state.status }}</p>
    <p v-if="panel.state.error" role="alert" class="text-danger">{{ panel.state.error }}</p>
    <p v-if="message" role="status">{{ message }}</p>
  </form>
</template>

<script setup>
import { computed, inject, ref, useId, watch } from 'vue';

const getVoicePanel = inject('getVoicePanel');
const panel = computed(() => getVoicePanel?.());
const fieldId = useId();
const enabled = ref(false);
const callerId = ref('');
const message = ref('');
const saving = ref(false);

watch(() => panel.value?.preferences, value => {
  enabled.value = Boolean(value?.enabled);
  callerId.value = value?.callerId ?? '';
  message.value = '';
}, { immediate: true });

async function save() {
  const id = panel.value.profileId;
  message.value = '';
  saving.value = true;
  try {
    await panel.value.save(enabled.value, callerId.value);
    if (panel.value.profileId === id) message.value = 'Voice settings saved.';
  } catch (error) {
    if (panel.value.profileId === id) message.value = error.message;
  } finally {
    saving.value = false;
  }
}
</script>

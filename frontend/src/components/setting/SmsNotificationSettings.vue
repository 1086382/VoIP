<template>
  <fieldset v-if="notifications" class="d-grid gap-2">
    <legend class="visually-hidden">SMS notifications</legend>
    <div class="form-check">
      <input id="sms-sound" class="form-check-input" type="checkbox"
        :checked="preferences.sound" @change="changeSound($event.target.checked)" />
      <label class="form-check-label" for="sms-sound">Play a sound</label>
    </div>
    <div>
      <label class="form-label" for="sms-volume">Notification volume ({{ Math.round(preferences.volume * 100) }}%)</label>
      <input id="sms-volume" class="form-range" type="range" min="0" max="100" step="1"
        :value="Math.round(preferences.volume * 100)" @input="changeVolume($event.target.valueAsNumber)" />
    </div>
    <p class="small mb-0">If sound is blocked after reopening the app, click Test sound in this tab.</p>
    <button type="button" class="btn btn-outline-secondary" @click="testSound">Test sound</button>
    <div class="form-check mt-2">
      <input id="sms-desktop" class="form-check-input" type="checkbox"
        :checked="preferences.desktop" @change="changeDesktop($event)" />
      <label class="form-check-label" for="sms-desktop">Show desktop notifications</label>
    </div>
    <div class="form-check">
      <input id="sms-preview" class="form-check-input" type="checkbox"
        :checked="preferences.preview" :disabled="!preferences.desktop"
        @change="save('preview', $event.target.checked)" />
      <label class="form-check-label" for="sms-preview">Include sender and message preview</label>
    </div>
    <button type="button" class="btn btn-outline-secondary" @click="testDesktop">Test notification</button>
    <p class="small mb-0" role="status">{{ status }}</p>
  </fieldset>
</template>

<script>
export default {
  inject: ['getSmsNotifications'],
  data() {
    const notifications = this.getSmsNotifications();
    return { notifications, preferences: notifications?.getPreferences(), status: '' };
  },
  methods: {
    save(name, value) {
      this.notifications.setPreference(name, value);
      this.preferences = this.notifications.getPreferences();
    },
    async changeSound(enabled) {
      this.save('sound', enabled);
      this.status = enabled && !(await this.notifications.enableAudio())
        ? 'Sound is unavailable or blocked in this tab.' : '';
    },
    changeVolume(percent) {
      this.save('volume', percent / 100);
      this.status = '';
    },
    async testSound() {
      if (this.notifications.getPreferences().volume === 0) {
        this.status = 'Raise the notification volume to hear the test sound.';
        return;
      }
      const ready = await this.notifications.enableAudio();
      this.status = ready && this.notifications.play()
        ? 'Played test sound.' : 'Sound is unavailable or blocked in this tab.';
    },
    async allowDesktop() {
      const permission = await this.notifications.requestDesktopPermission();
      this.status = {
        denied: 'Desktop notifications are blocked in your browser’s site settings.',
        unsupported: 'Desktop notifications are unavailable in this browser or connection.',
        default: 'Allow notifications in your browser to enable desktop alerts.',
      }[permission] ?? '';
      return permission === 'granted';
    },
    async changeDesktop(event) {
      const enabled = event.target.checked;
      const allowed = !enabled || await this.allowDesktop();
      if (!enabled) this.status = '';
      this.save('desktop', enabled && allowed);
      event.target.checked = this.preferences.desktop;
    },
    async testDesktop() {
      if (await this.allowDesktop()) {
        this.status = this.notifications.showDesktop('This is a test notification.')
          ? 'Sent test notification.' : 'This browser could not show the test notification.';
      }
    },
  },
};
</script>

<template>
  <div>
      <b-icon font-scale="1.5" icon="gear-fill" aria-hidden="true" class="m-2" title="Settings" style="cursor:pointer;" v-b-toggle="'sidebar-email-setting'" ></b-icon>
      <b-offcanvas id="sidebar-email-setting" title="Settings" shadow backdrop>
          <div v-if="activeMenu == 'setting'">
            <ul class="list-group">
              <li class="list-group-item" @click="enableMenu('general')" style="cursor: pointer">
                <b-icon icon="gear-fill" font-scale="1" aria-hidden="true" class="mx-2"></b-icon>General
              </li>
              <li class="list-group-item" @click="enableMenu('email')" style="cursor: pointer">
                <b-icon icon="envelope" font-scale="1" aria-hidden="true" class="mx-2"></b-icon>Email Settings</li>
              <li class="list-group-item" v-b-modal="'modal-1'"  style="cursor: pointer">
                <b-icon icon="person-badge" font-scale="1" aria-hidden="true" class="mx-2"></b-icon>Profile Settings
              </li>
              <li class="list-group-item" @click="enableMenu('account')" style="cursor: pointer">
                <b-icon icon="person" font-scale="1" aria-hidden="true" class="mx-2"></b-icon>Account Settings
              </li>
            </ul>
            <div class="version">{{ versionOption }}</div>
          </div>
          <div v-if="activeMenu == 'email'">
            <div class="d-flex justify-content-between">
              <div>
                <h4>Email Settings</h4>
              </div>
              <div class="p-2 bd-highlight">
                <b-icon icon="arrow-left" style="cursor: pointer" font-scale="2" aria-hidden="true" @click="enableMenu('setting')"></b-icon>
              </div>
            </div>
            <email-setting></email-setting>
          </div>

          <div v-if="activeMenu == 'general'">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h4>General</h4>
              <button type="button" class="btn p-2" aria-label="Back to Settings" @click="enableMenu('setting')">
                <b-icon icon="arrow-left" font-scale="2" aria-hidden="true"></b-icon>
              </button>
            </div>
            <div class="d-flex justify-content-between align-items-center mb-3">
              <label for="checkbox">Dark Mode</label>
              <theme-button id-hide="false" />
            </div>
            <details v-if="smsNotificationsAvailable">
              <summary>SMS notifications</summary>
              <sms-notification-settings class="mt-2" />
            </details>
          </div>

          <div v-if="activeMenu == 'account'">
            <div class="d-flex justify-content-between">
              <div class="p-2 bd-highlight">
                <h4>Account Settings</h4>
              </div>
              <div class="p-2 bd-highlight">
                <b-icon icon="arrow-left" style="cursor: pointer" font-scale="2" aria-hidden="true" @click="enableMenu('setting')"></b-icon>
              </div>
            </div>
            <div>
              <account-setting @open-mfa="passwordEnable('mfa')" />
            </div>
          </div>

          <div v-if="activeMenu == 'mfa'">
            <div class="d-flex justify-content-between">
              <div class="p-2 bd-highlight">
                <h4>MFA Settings</h4>
              </div>
              <div class="p-2 bd-highlight">
                <b-icon icon="arrow-left" style="cursor: pointer" font-scale="2" aria-hidden="true" @click="enableMenu('account')"></b-icon>
              </div>
            </div>
            <div>
              <mfa />
            </div>
          </div>

          <div v-if="activeMenu == 'password'">
            <div class="d-flex justify-content-between">
              <div class="p-2 bd-highlight">
                <h4>Password Verification</h4>
              </div>
              <div class="p-2 bd-highlight">
                <b-icon icon="arrow-left" style="cursor: pointer" font-scale="2" aria-hidden="true" @click="enableMenu('account')"></b-icon>
              </div>
            </div>
            <div  class="m-2">
              <div class="form-group">
                <label>Password</label>
                <input type="password" class="form-control" v-model="check_password" placeholder="Enter Password" @keyup.enter="checkPassword()">
              </div>
              <div class="text-center">
              <button class="btn btn-success my-2 px-4" @click="checkPassword()">Verify</button>
              </div>
            </div>
          </div>
      </b-offcanvas>
  </div>
</template>
<script>
import EmailSetting from './EmailSetting.vue'
import ThemeButton from '../ThemeButton.vue'
import AccountSetting from './account/AccountSetting.vue'
import SmsNotificationSettings from './SmsNotificationSettings.vue'
import Mfa from './security/Mfa.vue'
import { post } from '../../core/module/common.module'
// import { post } from '../core/module/common.module'
export default {
inject: ['getSmsNotifications'],
components: { EmailSetting, ThemeButton, AccountSetting, Mfa, SmsNotificationSettings },
computed: {
  smsNotificationsAvailable() { return Boolean(this.getSmsNotifications()); }
},
data () {
  return {
    activeMenu: 'setting',
    versionOption: 'v0',
    checkpasswordMenu: '',
    check_password: ''
  }
},
mounted: function () {
  this.getVersion()
},
methods: {
  enableMenu (menu) {
    this.activeMenu = menu
  },
  getVersion () {
    var request = {
      data: {},
      url: 'auth/get-version'
    }
    this.$store
      .dispatch(post, request)
      .then((response) => {
        if (response) {
          this.versionOption = response.data
        }
      })
      .catch((e) => {

      })
  },
  passwordEnable (menu) {
    this.checkpasswordMenu = menu
    this.enableMenu('password')
  },
  checkPassword () {
    if (this.check_password === '') {
      this.$swal.fire('please enter password', '', 'error')
      return
    }
    var request = {
      data: {password: this.check_password},
      url: 'auth/password/verify'
    }
    this.$store
      .dispatch(post, request)
      .then((response) => {
        if (response) {
          this.check_password = ''
          this.enableMenu(this.checkpasswordMenu)
        }
      })
      .catch((e) => {

      })
  }
}
}
</script>
<style>

</style>

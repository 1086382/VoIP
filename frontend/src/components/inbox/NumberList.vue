<template>
  <div>
    <div id="loader1" v-if="isLoading">
      <div class="d-flex loader justify-content-center align-items-center">
        <div class="sp sp-circle"></div>
      </div>
    </div>
    <div class="profile">
      <div
        class="d-flex flex-row bd-highlight align-items-center align-self-center"
      >
        <div class="mt-2">
          <div class="d-flex flex-row bd-highlight">
            <setting></setting>
            <div class="bd-highlight">
              <contact
                :contacts="contacts"
                @onaddContact="onaddContact"
              ></contact>
            </div>
            <div class="bd-highlight">
              <b-icon
                font-scale="1.5"
                icon="telephone"
                aria-hidden="true"
                class="m-2"
                title="Call"
                v-b-modal="'modal-tall'"
                style="cursor:pointer;"
              ></b-icon>
            </div>
            <div class="bd-highlight">
              <b-icon
                v-b-modal="'modal-2'"
                font-scale="1.5"
                icon="pencil-square"
                aria-hidden="true"
                class="m-2"
                title="Compose"
                style="cursor:pointer;"
              ></b-icon>
            </div>
          </div>
        </div>
        <div class="icons mt-2">
          <b-dropdown class="dropDown" variant="primary">
            <template #button-content>
              <div class="d-flex flex-row align-items-center bd-highlight">
                <div
                  v-if="activeProfile"
                  class="d-flex flex-column bd-highlight"
                >
                  <div class="profileName">{{ activeProfile.profile }}</div>
                  <div class="profileNum">{{ activeProfile.number }}</div>
                  <span
                    v-if="activeProfile.totalCount > 0"
                    class="position-absolute top-0 start-100 translate-middle badge border border-light rounded-circle bg-danger p-2"
                    ><span class="visually-hidden">unread messages</span></span
                  >
                </div>
                <div v-else>
                  <div v-if="userdata" class="profileName">{{ userdata.name }}</div>
                </div>
                <div>
                  <b-icon
                    font-scale="1.3"
                    icon="person-badge"
                    aria-hidden="true"
                    class="mx-2 my-auto"
                    title="Profiles"
                  ></b-icon>
                </div>
                <div class="droupdownAdd"></div>
              </div>
            </template>
            <b-dropdown-divider></b-dropdown-divider>
            <!-- <b-dropdown-item-button v-b-modal="'modal-1'"   v-if="activeProfile">
              <b-icon icon="gear-fill" aria-hidden="true"></b-icon>
              Settings
            </b-dropdown-item-button>
            <b-dropdown-divider  v-if="activeProfile"></b-dropdown-divider> -->
            <profile-view
              ref="childComponent"
              @clicked2="onClickChild2"
              @clicked="onClickChild"
            />
            <b-dropdown-item-button @click="logout()">
              <b-icon icon="power" aria-hidden="true"></b-icon>
              Logout
            </b-dropdown-item-button>
          </b-dropdown>
        </div>
      </div>
    </div>
    <div class="wrap-search">
      <div class="search">
        <i class="fa fa-search fa" aria-hidden="true"></i>
        <input
          type="text"
          class="input-search"
          v-model="query"
          @keyup="searchContact()"
          placeholder="Search"
        />
      </div>
    </div>
    <div class="wrap-filters">
      <button
        type="button"
        class="filter-chip"
        :class="{ active: listFilter === 'all' }"
        @click="listFilter = 'all'"
      >
        All
      </button>
      <button
        type="button"
        class="filter-chip"
        :class="{ active: listFilter === 'unread' }"
        @click="listFilter = 'unread'"
      >
        Unread
      </button>
    </div>
    <div class="contact-list">
      <div class="box-placeholder" v-if="messageListLoader">
        <div class="p-4">
          <span class="category text link"></span>
          <h4 class="text line"></h4>
          <h4 class="text"></h4>
        </div>
        <hr />
        <div class="image">
          <div class="embed-responsive embed-responsive-16by9"></div>
        </div>
        <hr />
        <div class="excerpt p-4">
          <div class="text line"></div>
          <div class="text line"></div>
          <div class="text"></div>
        </div>
        <hr />
        <div class="excerpt p-4">
          <div class="text line"></div>
          <div class="text line"></div>
          <div class="text"></div>
        </div>
      </div>
      <div
        v-for="item in filteredNumbers"
        :key="item._id"
        class="contact"
        :id="`phone${item._id}`"
        v-on:click="firstChatShow(item)"
        v-bind:class="{ activeChat: activeChat == item._id }"
      >
        <b-icon
          font-scale="2"
          icon="person-bounding-box"
          aria-hidden="true"
          class="mx-2 my-auto"
        ></b-icon>
        <div class="d-flex justify-content-between w-100" style="min-width: 0">
          <div class="contact-preview align-items-center">
            <h1 v-if="item.contact" class="font-name text-truncate lh-sm mb-0">
              {{ item.contact.first_name }} {{ item.contact.last_name }}
            </h1>
            <h1 v-else class="font-name text-truncate lh-sm mb-0">{{ item._id }}</h1>
          </div>

          <div class="align-self-center text-end me-3">
            <span class="time">{{ $moment(item.created_at).format("lll") }}</span>
            <!-- Jan 1, 2000 10:00 AM -->
            <span
              class="badge message_count bg-success"
              :id="item._id"
              v-if="item.isview > 0"
              >{{ item.isview }}</span
            >
          </div>
        </div>
      </div>
    </div>
    <!-- setting modal -->
    <b-modal ref="my-modal" id="modal-1" size="lg" title="Settings" no-footer>
      <theme-button id-hide="false" />
      <form @submit.prevent="handleSubmit" class="ml-2 mr-2">
        <p v-if="numberLookup[selected]?.message" role="status" class="text-danger mt-2">
          {{ numberLookup[selected].message }}
        </p>
        <b-form-radio-group
          id="btn-radios-2"
          v-model="selected"
          :options="options"
          button-variant="outline-primary"
          size="lg"
          name="radio-btn-outline"
          buttons
        ></b-form-radio-group>
        <div class="card form-group mt-4">
          <div class="card-body">
            <div class="row m-auto">
              <div class="col-auto m-auto mb-1 mb-sm-auto">
                <label>
                  <b-icon icon="person-fill" aria-hidden="true"></b-icon>
                  Profile
                </label>
              </div>
              <div class="col-sm m-auto col-10">
                <input
                  class="form-control"
                  type="text"
                  placeholder="Alias/Name"
                  v-model="user.profile"
                  :class="{ 'is-invalid': submitted && v$.user.profile.$error }"
                />
                <div
                  v-if="submitted && v$.user.profile.$error"
                  class="invalid-feedback"
                >
                  <span v-if="v$.user.profile.required.$invalid"
                    >Profile is required</span
                  >
                </div>
              </div>
              <div class="col-1 m-auto">
                <span
                  class="float-right"
                  style="cursor: pointer"
                  title="Delete"
                >
                  <b-icon
                    @click="deleteProfile()"
                    font-scale="1.5"
                    icon="trash"
                    aria-hidden="true"
                  ></b-icon>
                </span>
              </div>
            </div>
          </div>
        </div>
        <div class="card form-group mt-4 overflow-visible-card" v-if="selected == 'telnyx'">
          <div class="card-body">
            <div class="row mb-2">
              <div class="col-auto m-auto">
                <label>
                  <b-icon icon="key" aria-hidden="true"></b-icon>
                  <b>Telnyx</b> API Key
                </label>
              </div>
              <div class="col-sm col-12 m-auto">
                <input
                  class="form-control"
                  type="text"
                  placeholder="Telnyx API Key"
                  v-model="user.api_key"
                  :class="{
                    'is-invalid':
                      submitted && v$.user.api_key.$error && user.profile == ''
                  }"
                />
                <div
                  v-if="
                    submitted && v$.user.api_key.$error && user.profile == ''
                  "
                  class="invalid-feedback"
                >
                  <span v-if="v$.user.api_key.required.$invalid"
                    >API Key is required</span
                  >
                </div>
              </div>
            </div>
            <div class="mb-3">
              <label :for="telnyxKeyInputId" class="form-label">Telnyx webhook signing public key</label>
              <input
                :id="telnyxKeyInputId"
                v-model.trim="user.telnyx_public_key"
                class="form-control"
                type="text"
                autocomplete="off"
                spellcheck="false"
                :aria-describedby="telnyxKeyInputId + '-help'"
              />
              <div :id="telnyxKeyInputId + '-help'" class="form-text">
                Copy the public key from your Telnyx account to enable inbound SMS.
              </div>
              <button
                v-if="user._id === activeProfile?._id && user.type === 'telnyx' && user.number"
                type="button"
                class="btn btn-secondary btn-sm mt-2"
                :disabled="!user.telnyx_public_key || savingTelnyxSigningKey"
                @click="saveTelnyxSigningKey"
              >
                Save signing key
              </button>
              <div v-if="telnyxSigningKeyError" role="status" class="text-danger mt-2">
                Check the public key and try saving again.
              </div>
            </div>
            <div class="row mb-2">
              <div class="col-auto m-auto">
                <button
                  class="dark-mode btn btn-secondary btn-sm"
                  type="button"
                  id="get-number"
                  :disabled="numberLookup.telnyx.loading"
                  @click="getNumbers('telnyx')"
                >
                  <b-icon icon="telephone-plus" aria-hidden="true"></b-icon>
                  {{ numberLookup[selected].loading ? "Loading numbers…" : "Get Number" }}
                </button>
              </div>
              <div class="col col-lg-6 m-auto">
                <div class="form-group">
                  <!-- <select
                    class=""
                    v-model="user.number"
                    :class="{
                      'is-invalid':
                        submitted && v$.user.number.$error && user.profile == ''
                    }"
                  >
                    <option
                      v-for="tNumber in tNumbers"
                      :key="tNumber.id"
                      :value="tNumber.phone_number"
                    >
                      {{ tNumber.phone_number }}
                    </option>
                  </select> -->
                  <custom-autocomplete-select
                    v-model="user.number"
                    :options="tNumbers"
                    labelProp="phone_number"
                    valueProp="phone_number"
                  ></custom-autocomplete-select>
                  <div
                    v-if="
                      submitted && v$.user.number.$error && user.profile == ''
                    "
                    class="invalid-feedback"
                  >
                    <span v-if="v$.user.number.required.$invalid"
                      >Number is required</span
                    >
                  </div>
                </div>
              </div>
              <div class="col-auto m-auto">
                <span
                  class="float-right"
                  style="cursor: pointer"
                  @click="deleteApiKey()"
                  title="Delete"
                  v-if="showDelete"
                >
                  <b-icon
                    font-scale="1.5"
                    icon="trash"
                    aria-hidden="true"
                  ></b-icon>
                </span>
              </div>
            </div>
          </div>
        </div>
        <div class="card form-group mt-4 overflow-visible-card" v-if="selected == 'twilio'">
          <div class="card-body">
            <div class="row mb-2">
              <div class="col-auto col-lg-3 m-auto">
                <label>
                  <b-icon icon="key" aria-hidden="true"></b-icon>
                  <b>Twilio</b> SID
                </label>
              </div>
              <div class="col-12 col-sm col-lg-9 m-auto">
                <input
                  class="form-control"
                  type="text"
                  placeholder="Twilio SID"
                  v-model="user.twilio_sid"
                  :class="{
                    'is-invalid':
                      submitted &&
                      v$.user.twilio_sid.$error &&
                      user.profile == ''
                  }"
                />
                <div
                  v-if="
                    submitted && v$.user.twilio_sid.$error && user.profile == ''
                  "
                  class="invalid-feedback"
                >
                  <span v-if="v$.user.twilio_sid.required.$invalid"
                    >Twilio sid is required</span
                  >
                </div>
              </div>
            </div>

            <div class="row mb-2">
              <div class="col-auto col-lg-3 m-auto">
                <label>
                  <b-icon icon="key" aria-hidden="true"></b-icon>
                  <b>Twilio</b> Token
                </label>
              </div>
              <div class="col-12 col-sm col-lg-9 m-auto">
                <input
                  class="form-control "
                  type="text"
                  placeholder="Twilio Token"
                  v-model="user.twilio_token"
                  :class="{
                    'is-invalid':
                      submitted &&
                      v$.user.twilio_token.$error &&
                      user.profile == ''
                  }"
                />
                <div
                  v-if="
                    submitted &&
                      v$.user.twilio_token.$error &&
                      user.profile == ''
                  "
                  class="invalid-feedback"
                >
                  <span v-if="v$.user.twilio_token.required.$invalid"
                    >Twilio token is required</span
                  >
                </div>
              </div>
            </div>
            <div class="row mb-2">
              <div class="col-auto m-auto">
                <button
                  class="dark-mode btn btn-secondary btn-sm"
                  type="button"
                  id="get-number-twilio"
                  :disabled="numberLookup.twilio.loading"
                  @click="getNumbers('twilio')"
                >
                  <b-icon icon="telephone-plus" aria-hidden="true"></b-icon>
                  {{ numberLookup[selected].loading ? "Loading numbers…" : "Get Number" }}
                </button>
              </div>
              <div class="col col-lg-6 m-auto">
                <div class="form-group">
                  <custom-autocomplete-select
                  v-model="user.twilio_number"
                  :options="twilioNumbers"
                  labelProp="phoneNumber"
                  valueProp="phoneNumber"
                ></custom-autocomplete-select>
                  <!-- <select
                    class=""
                    v-model="user.twilio_number"
                    :class="{
                      'is-invalid':
                        submitted &&
                        v$.user.twilio_number.$error &&
                        user.profile == ''
                    }"
                  >
                    <option
                      v-for="twilioNumber in twilioNumbers"
                      :key="twilioNumber.sid"
                      :value="twilioNumber.phoneNumber"
                      >{{ twilioNumber.phoneNumber }}</option
                    >
                  </select> -->
                  <div
                    v-if="
                      submitted &&
                        v$.user.twilio_number.$error &&
                        user.profile == ''
                    "
                    class="invalid-feedback"
                  >
                    <span v-if="v$.user.twilio_number.required.$invalid"
                      >Number is required</span
                    >
                  </div>
                </div>
              </div>
              <div class="col-auto m-auto">
                <span
                  class="float-right"
                  style="cursor: pointer;"
                  @click="deleteApiKey()"
                  title="Delete"
                  v-if="showDelete"
                >
                  <b-icon
                    font-scale="1.5"
                    icon="trash"
                    aria-hidden="true"
                  ></b-icon>
                </span>
              </div>
            </div>
          </div>
        </div>
        <div class="d-grid d-md-flex">
          <button class="btn btn-success mt-4" type="submit" id="login-button">
            Save
          </button>
        </div>
      </form>
    </b-modal>
    <!-- / modal -->
  </div>
</template>

<script>
import ApiService from '@/core/services/api.service';
import useVuelidate from '@vuelidate/core'
import { useId } from 'vue';
import ThemeButton from "@/components/ThemeButton.vue";
import ProfileView from "@/components/setting/ProfileView.vue";
import Contact from "@/components/setting/Contact.vue";
import { required } from "@vuelidate/validators";
import { get, post } from "../../core/module/common.module";
import PullToRefresh from "pulltorefreshjs";
import Setting from "@/components/setting/Setting.vue";
import { EventBus, listenToAppEvent } from "@/event-bus";
import CustomAutocompleteSelect from "../CustomAutocompleteSelect.vue";

export default {
  setup() { return { v$: useVuelidate(), telnyxKeyInputId: useId() } },
  components: {
    ProfileView,
    ThemeButton,
    Contact,
    Setting,
    CustomAutocompleteSelect
  },
  data() {
    return {
      user: {
        api_key: "",
        telnyx_public_key: "",
        number: "",
        twilio_sid: "",
        twilio_token: "",
        twilio_number: "",
        profile: ""
      },
      query: "",
      listFilter: "all",
      isLoading: false,
      savingTelnyxSigningKey: false,
      telnyxSigningKeyError: false,
      contacts: [],
      activeChat: "",
      submitted: false,
      messageListLoader: true,
      numbers: [],
      search_numbers: [],
      baseurl: "",
      userdata: null,
      access_token: null,
      activeProfile: null,
      headers: null,
      numberLookup: {
        telnyx: { loading: false, message: "", request: 0 },
        twilio: { loading: false, message: "", request: 0 },
      },
      tNumbers: [],
      twilioNumbers: [],
      activeItem: null,
      options: [
        { text: "Telnyx", value: "telnyx" },
        { text: "Twilio", value: "twilio" }
      ],
      selected: "telnyx",
      showDelete: false
    };
  },
  computed: {
    filteredNumbers() {
      if (this.listFilter === "unread") {
        return this.search_numbers.filter(item => item.isview > 0);
      }
      return this.search_numbers;
    }
  },
  validations: {
    user: {
      api_key: { required },
      number: { required },
      twilio_sid: { required },
      twilio_token: { required },
      twilio_number: { required },
      profile: { required }
    }
  },
  mounted: function() {
    var baseUrl = window.location.origin;
    if (baseUrl === "http://localhost:8080") {
      this.baseurl = "http://localhost:3000";
    }
    this.userdata = JSON.parse(this.$cookie.get("userdata"));
    this.access_token = this.$cookie.get("access_token");
    this.headers = {
      headers: {
        token: this.access_token
      }
    };
    this.onaddContact();
    var $this = this;
    PullToRefresh.init({
      mainElement: ".contact-list",
      triggerElement: ".contact-list",
      onRefresh() {
        $this.pullRefreshFunction($this);
        // $this.getNumberList()
        // $this.getOneProfile()
      },
      distThreshold: 120,
      distMax: 140
    });
    listenToAppEvent("getOneProfile", data => {
      try {
        this.getOneProfile();
      } catch (e) {
        // console.log(e)
      }
    });
    listenToAppEvent("changeProfile", data => {
      // console.log(data)
      // this.getOneProfile()
    });
    listenToAppEvent("contactAdded", number => {
      this.getNumberList();
      setTimeout(() => {
        if (number === "delete" || this.activeItem?._id === number) {
          var numberClass = document.getElementsByClassName(`activeChat`);
          if (numberClass.length > 0) {
            numberClass[0].click();
          }
        }
      }, 1500);
    });
  },
  methods: {
    pullRefreshFunction($this) {
      $this.getNumberList();
      $this.getOneProfile();
      $this.refreshProfile();
    },
    searchContact() {
      // console.log(this.numbers)
      var search = new RegExp(this.query, "i");
      this.search_numbers = this.numbers.filter(item => {
        if (search.test(item._id)) {
          return search.test(item._id);
        } else if (item.contact && search.test(item.contact.first_name)) {
          return search.test(item.contact.first_name);
        } else if (item.contact && search.test(item.contact.last_name)) {
          return search.test(item.contact.last_name);
        } else if (search.test(item.message)) {
          return search.test(item.message);
        }
      });
    },
    onaddContact() {
      var request = {
        url: "contact/get-all"
      };
      this.$emit("my_signal");
      this.$store
        .dispatch(get, request)
        .then(data => {
          if (data) {
            this.contacts = data.data;
            this.$emit("onaddContact", data.data);
          }
        })
        .catch(e => {
          console.log(e);
        });
    },
    getOneProfile() {
      if (this.activeProfile?._id) {
        var request = {
          data: { setting: this.activeProfile._id },
          url: "profile/getdata-one"
        };
        this.$store
          .dispatch(post, request)
          .then(response => {
            if (response) {
              this.activeProfile = response.data;
            }
          })
          .catch(e => {
            console.log(e);
          });
      }
    },
    refreshProfile() {
      this.$refs.childComponent.getallProfile();
    },
    onClickChild2(value) {
      this.activeProfile = value;
      // this.getSetting()
    },
    onClickChild(value) {
      this.activeProfile = value;
      if (!value) {
        this.numbers = [];
        this.messageListLoader = false;
        this.$emit("activeChat", null);
        return;
      }
      this.messageListLoader = true;
      this.getNumberList();
      value.refresh = true;
      this.$emit("activeChat", value);
      this.getSetting();
    },
    firstChatShow(id) {
      var element = document.getElementById(id.id);
      if (element) {
        element.style.display = "none";
      }
      this.activeChat = id._id;
      this.activeItem = id;
      localStorage.setItem("activenumber", JSON.stringify(id));
      this.$emit("clicked", id);
      // this.$emit('messageRefresh', true)
      // this.$emit('message', id)
    },
    logout() {
      this.$cookie.delete("access_token");
      this.$cookie.delete("userdata");
      window.location.href = `/${this.$route.params.appdirectory}/`;
    },
    getNumberList() {
      this.numbers = [];
      if (!this.userdata || !this.activeProfile?._id) return;
      var request = {
        data: { user: this.userdata._id, setting: this.activeProfile._id },
        url: "setting/sms-number-list"
      };
      this.$store
        .dispatch(post, request)
        .then(response => {
          if (response) {
            this.numbers = response;
            this.messageListLoader = false;
            this.searchContact();
          }
        })
        .catch(e => {
          console.log(e);
        });
    },
    hideShowDeleteIcon(response) {
      if (response.type === "telnyx" && response.api_key) {
        this.showDelete = true;
      } else if (response.type === "twilio" && response.twilio_sid) {
        this.showDelete = true;
      } else {
        this.showDelete = false;
      }
    },
    getSetting() {
      this.telnyxSigningKeyError = false;
      const profileId = this.activeProfile._id;
      var request = {
        data: { user: this.userdata._id, setting: profileId },
        url: "setting/get-setting"
      };
      this.$store
        .dispatch(post, request)
        .then(response => {
          if (response?.data && this.activeProfile?._id === profileId) {
            this.user = response.data;
            this.hideShowDeleteIcon(response.data);
            this.user.twilio_number = response.data.number;
            if (response.data.number) {
              // this.socket.emit('join_channel', this.user.number)
            }
            this.selected = response.data.type;
            this.getNumbers(response.data.type, false);
          }
        })
        .catch(e => {
          console.log(e);
        });
    },
    async saveTelnyxSigningKey() {
      const profile = this.user;
      this.telnyxSigningKeyError = false;
      this.savingTelnyxSigningKey = true;
      try {
        const result = await this.$store.dispatch(post, {
          url: "setting/telnyx-signing-key",
          data: { setting: profile._id, telnyx_public_key: profile.telnyx_public_key }
        });
        if (result?.status) {
          this.$swal.fire("Signing key saved", "", "success");
        } else if (this.user === profile) {
          this.telnyxSigningKeyError = true;
        }
      } finally {
        this.savingTelnyxSigningKey = false;
      }
    },
    deleteProfile() {
      this.$swal
        .fire({
          icon: "info",
          title: "Do you want to delete this Profile?",
          showDenyButton: true,
          showCancelButton: false,
          confirmButtonText: `Yes, Delete`,
          denyButtonText: `No`
        })
        .then(result => {
          if (result.isConfirmed) {
            var request = {
              data: {
                user: this.userdata._id,
                profile_id: this.activeProfile._id
              },
              url: "profile/delete-profile"
            };
            this.$store
              .dispatch(post, request)
              .then(response => {
                if (response.data) {
                  this.$swal({
                    icon: "success",
                    title: "Success",
                    text: "Profile deleted successfully!"
                  });
                  this.user.api_key = "";
                  this.user.telnyx_public_key = "";
                  this.user.number = "";
                  this.user.twilio_sid = "";
                  this.user.twilio_token = "";
                  this.user.twilio_number = "";
                  this.tNumbers = [];
                  this.twilioNumbers = [];
                  this.activeProfile = response.data;
                  localStorage.removeItem("activeProfile");
                  this.$refs["my-modal"].hide();
                  this.$refs.childComponent.getallProfile();
                  var $this = this;
                  setTimeout(function() {
                    $this.$refs.childComponent.activeFirstProfile();
                  }, 2000);
                }
              })
              .catch(e => {
                console.log(e);
              });
          } else if (result.isDenied) {
            // eslint-disable-next-line no-undef
            this.$swal.fire("Profile not deleted", "", "info");
          }
        });
    },
    deleteApiKey() {
      this.$swal
        .fire({
          icon: "info",
          title: "Do you want to delete this setting?",
          showDenyButton: true,
          showCancelButton: false,
          confirmButtonText: `Yes, Delete`,
          denyButtonText: `No`
        })
        .then(result => {
          if (result.isConfirmed) {
            var request = {
              data: {
                user: this.userdata._id,
                profile_id: this.activeProfile._id
              },
              url: "setting/delete-key"
            };
            this.$store
              .dispatch(post, request)
              .then(response => {
                this.$swal({
                  icon: "success",
                  title: "Success",
                  text: "Key deleted successfully!"
                });
                this.user.api_key = "";
                this.user.telnyx_public_key = "";
                this.user.number = "";
                this.user.twilio_sid = "";
                this.user.twilio_token = "";
                this.user.twilio_number = "";
                this.tNumbers = [];
                this.twilioNumbers = [];
                this.activeProfile = response.data;
                this.hideShowDeleteIcon(response.data);
                this.$refs.childComponent.getallProfile();
              })
              .catch(e => {
                console.log(e);
              });
          } else if (result.isDenied) {
            // eslint-disable-next-line no-undef
            this.$swal.fire("setting not deleted", "", "info");
          }
        });
    },
    async getNumbers(type, showFeedback = true) {
      const lookup = this.numberLookup[type];
      if (!lookup) return;
      const telnyx = type === "telnyx";
      const profile = this.user;
      const list = telnyx ? "tNumbers" : "twilioNumbers";
      const request = ++lookup.request;
      lookup.loading = false;
      lookup.message = "";
      this[list] = [];
      const values = telnyx ? ["api_key"] : ["twilio_sid", "twilio_token"];
      const payload = { type };
      for (const field of values) {
        payload[field] = profile[field]?.trim() || "";
      }
      if (values.some(field => !payload[field])) {
        if (showFeedback) lookup.message = telnyx ? "Enter your Telnyx API key first."
          : "Enter your Twilio account SID and auth token first.";
        return;
      }

      const isCurrent = () => request === lookup.request && this.user === profile
        && values.every(field => (profile[field]?.trim() || "") === payload[field]);
      lookup.loading = true;
      ApiService.setHeader();
      try {
        const { data } = await ApiService.post("setting/get-number", payload);
        const numbers = telnyx ? data.data?.data : data.data;
        if (!Array.isArray(numbers)) throw new Error("Unexpected phone number list");
        if (isCurrent()) {
          this[list] = numbers;
          if (showFeedback && !numbers.length) lookup.message = "No phone numbers were returned for this account.";
        }
      } catch (error) {
        if (isCurrent() && showFeedback) {
          lookup.message = error.response?.data?.message || "Could not load phone numbers. Try again shortly.";
        }
      } finally {
        if (request === lookup.request) lookup.loading = false;
      }
    },
    handleSubmit(e) {
      if (this.user._id !== this.activeProfile?._id) return;
      if (this.selected === "telnyx" && this.user.api_key && this.user.number && !this.user.telnyx_public_key) {
        this.$swal.fire("Enter the Telnyx webhook signing public key", "", "warning");
        return;
      }
      this.submitted = true;
      this.v$.$touch();
      if (
        // eslint-disable-next-line eqeqeq
        this.user.profile != "" ||
        (this.selected === "telnyx" &&
          !this.v$.user.api_key.$error &&
          !this.v$.user.number.$error &&
          !this.v$.user.profile.$error) ||
        // eslint-disable-next-line eqeqeq
        this.user.profile != "" ||
        (this.selected === "twilio" &&
          !this.v$.user.twilio_sid.$error &&
          !this.v$.user.twilio_token.$error &&
          !this.v$.user.twilio_number.$error &&
          !this.v$.user.profile.$error)
      ) {
        let sid = "";
        if (this.selected === "telnyx") {
          for (var i = 0; i < this.tNumbers.length; i++) {
            if (this.tNumbers[i].phone_number === this.user.number) {
              sid = this.tNumbers[i].id;
            }
          }
        } else {
          for (var j = 0; j < this.twilioNumbers.length; j++) {
            if (this.twilioNumbers[j].phoneNumber === this.user.twilio_number) {
              sid = this.twilioNumbers[j].sid;
            }
          }
        }
        var sendData = {
          api_key: this.user.api_key,
          number: this.user.number,
          user: this.userdata._id,
          sid: sid,
          type: this.selected,
          twilio_sid: this.user.twilio_sid,
          twilio_token: this.user.twilio_token,
          twilio_number: this.user.twilio_number,
          setting: this.activeProfile._id,
          profile: this.user.profile
        };
        if (this.selected === "telnyx" && this.user.telnyx_public_key) {
          sendData.telnyx_public_key = this.user.telnyx_public_key;
        }
        this.isLoading = true;
        var request = {
          data: sendData,
          url: "setting/check-setting"
        };
        this.$store
          .dispatch(post, request)
          .then(response => {
            var isCall = false;
            if (response) {
              if (
                this.selected === "telnyx" &&
                response.data.data.connection_id !== undefined &&
                response.data.data.connection_id &&
                response.data.data.connection_id !== ""
              ) {
                isCall = true;
              }

              if (this.selected === "twilio") {
                var appSidavilable = false;
                if (
                  response.data.voiceApplicationSid !== undefined &&
                  response.data.voiceApplicationSid &&
                  response.data.voiceApplicationSid !== ""
                ) {
                  isCall = true;
                  appSidavilable = true;
                }
                if (!appSidavilable) {
                  if (
                    response.data.voiceUrl !== undefined &&
                    response.data.voiceUrl &&
                    response.data.voiceUrl !== ""
                  ) {
                    isCall = true;
                  }
                }
              }
              if (isCall) {
                this.$swal
                  .fire({
                    icon: "warning",
                    title: "Call Setting",
                    text:
                      "The call setting is already available. Do you want to override the call setting?",
                    showDenyButton: true,
                    confirmButtonText: "Yes, override it",
                    denyButtonText: `No, Keep old`
                  })
                  .then(result => {
                    var updateCallSetting = false;
                    if (result.isConfirmed) {
                      updateCallSetting = true;
                      sendData.override = "true";
                    } else if (result.isDenied) {
                      updateCallSetting = true;
                      sendData.override = "false";
                    }
                    if (updateCallSetting) {
                      this.isLoading = true;
                      var request = {
                        data: sendData,
                        url: "setting/create"
                      };
                      this.$store
                        .dispatch(post, request)
                        .then(response => {
                          if (response) {
                            this.$refs["my-modal"].hide();
                            this.activeProfile = response.data;
                            this.hideShowDeleteIcon(response.data);
                            this.$refs.childComponent.getallProfile();
                            EventBus.emit("clicked", true);
                            EventBus.emit("changeProfile2", true);
                            this.v$.$reset();
                          }
                          this.isLoading = false;
                        })
                        .catch(e => {
                          this.isLoading = false;
                          console.log(e);
                        });
                    }
                  });
              } else {
                sendData.override = "true";
                var request = {
                  data: sendData,
                  url: "setting/create"
                };
                this.$store
                  .dispatch(post, request)
                  .then(response => {
                    if (response) {
                      this.$refs["my-modal"].hide();
                      this.activeProfile = response.data;
                      this.hideShowDeleteIcon(response.data);
                      this.$refs.childComponent.getallProfile();
                      EventBus.emit("clicked", true);
                      EventBus.emit("changeProfile2", true);
                      this.v$.$reset();
                    }
                    this.isLoading = false;
                  })
                  .catch(e => {
                    this.isLoading = false;
                    console.log(e);
                  });
              }
              // console.log(response)
            }
            this.isLoading = false;
          })
          .catch(e => {
            this.isLoading = false;
            console.log(e);
          });
      }
    }
  }
};
</script>

<style scoped>
.contact {
  cursor: pointer;
}
.contact-list {
  min-height: calc(100vh - 173px);
}

.icons {
  font-size: 38px;
}
@media (max-width: 576px) {
  .icons {
    font-size: 24px;
  }
}
.chat_loader {
  width: 100%;
  max-width: 100%;
}
.droupdownAdd {
  margin-left: 0.255em;
  vertical-align: 0.255em;
  border-top: 0.3em solid;
  border-right: 0.3em solid transparent;
  border-bottom: 0;
  border-left: 0.3em solid transparent;
}
.sp {
  width: 32px;
  height: 32px;
  clear: both;
  margin: 20px auto;
}

/* Spinner Circle Rotation */
.sp-circle {
  border: 4px rgba(0, 0, 0, 0.25) solid;
  border-top: 4px black solid;
  border-radius: 50%;
  -webkit-animation: spCircRot 0.6s infinite linear;
  animation: spCircRot 0.6s infinite linear;
}

@-webkit-keyframes spCircRot {
  from {
    -webkit-transform: rotate(0deg);
  }
  to {
    -webkit-transform: rotate(359deg);
  }
}
@keyframes spCircRot {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(359deg);
  }
}
#loader1 {
  position: absolute;
  background: white;
  height: 100%;
  width: 100%;
  z-index: 2050;
  top: 0;
  left: 0;
  opacity: 0.3;
}
.loader {
  height: 100%;
  width: 100%;
  z-index: 2100;
}
.overflow-visible-card{
  overflow: visible;
}
</style>

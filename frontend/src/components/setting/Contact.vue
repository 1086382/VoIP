<template>
    <div>
        <b-icon class="pointer-icon m-2" font-scale="1.5" icon="person-lines-fill" aria-hidden="true" title="Contacts" v-b-toggle="'sidebar-right'" ></b-icon>
        <b-offcanvas id="sidebar-right" placement="end" shadow no-header backdrop style="--bs-offcanvas-width: 380px">
            <template #default="{ hide }">
                <div class="d-flex flex-row align-items-center flex-wrap mt-2 bd-highlight sidebar-header-row">
                    <b-button class="icon-btn-sm icon-btn-close m-1" size="sm" variant="primary">
                      <b-icon @click="hide" icon="x" scale="1"></b-icon>
                    </b-button>
                    <b-button v-b-tooltip.hover title="Add Contact" aria-label="Add Contact" @click="openContactModel()" class="icon-btn-sm m-1" size="sm" variant="primary">
                        <b-icon icon="plus-circle" scale="1"></b-icon>
                    </b-button>
                    <b-button v-b-tooltip.hover title="Export Contact" @click="exportContact()" class="icon-btn-sm m-1" size="sm" variant="primary">
                        <b-icon icon="cloud-download" scale="1"></b-icon>
                    </b-button>
                    <b-button class="m-1" size="sm" variant="primary" @click="openImport">Import</b-button>
                    <h4 class="m-1 sidebar-header-title">
                        Contacts
                    </h4>
                </div>
                <div>
                  <div class="wrap-search">
                    <div class="search">
                      <i class="fa fa-search fa" aria-hidden="true"></i>
                      <input type="text" class="input-search" v-model="query" placeholder="Search" />
                    </div>
                  </div>
                  <ul class="list-group">
                    <li v-for="contact in search_contacts" :key="contact._id" class="list-group-item d-flex justify-content-between align-items-center">
                      <div class="d-flex flex-column bd-highlight">
                        <div class="bd-highlight">
                          {{contact.first_name}} {{contact.last_name}}
                        </div>
                        <div class="bd-highlight">{{contact.number}}</div>
                      </div>
                      <div>
                        <b-icon icon="pencil-square" title="Update" style="cursor: pointer;" @click="updateContact(contact)"></b-icon>
                        <b-icon icon="trash-fill" title="Delete" style="cursor: pointer;" @click="deleteContact(contact)"></b-icon>
                      </div>
                    </li>
                  </ul>
                </div>
            </template>
        </b-offcanvas>

        <b-modal ref="importModal" title="Import contacts" no-footer>
          <p>Choose a CSV with columns <code>first_name,last_name,number,note</code>. Existing numbers are skipped. The account limit is 500 contacts.</p>
          <button class="btn btn-link px-0" @click="sample">Download sample CSV</button>
          <input ref="file" type="file" class="form-control mb-3" accept=".csv,text/csv" aria-label="Contacts CSV" :disabled="busy" @change="selectFile">
          <p role="status">{{ feedback }}</p>
          <button class="btn btn-primary" :disabled="!file || busy" @click="importContacts">{{ busy ? 'Importing…' : 'Import' }}</button>
        </b-modal>
        <b-modal ref="modal-contact" id="modal-contact" :title="selected ? 'Edit contact' : 'Add contact'" no-footer>
                <form @submit.prevent="handleSubmit">
                  <div class=" form-group m-auto mb-2">
                    <label>First Name</label>
                    <input class="form-control" type="text" placeholder="First Name" v-model="form.first_name" id="first_name" name="first_name" :class="{ 'is-invalid': submitted && v$.form.first_name.$error }"  />
                    <div v-if="submitted && v$.form.first_name.required.$invalid" class="invalid-feedback">First Name is required</div>
                  </div>
                  <div class="form-group m-auto mb-2">
                    <label>Last Name</label>
                    <input class="form-control" type="text" placeholder="Last Name" v-model="form.last_name" id="last_name" name="last_name"  />
                  </div>
                  <div class="form-group m-auto mb-2">
                    <label>Number</label>
                    <input class="form-control" type="text" placeholder="Number" v-model="form.number" id="number" name="number" :class="{ 'is-invalid': submitted && v$.form.number.$error }"  />
                    <div v-if="submitted && v$.form.number.required.$invalid" class="invalid-feedback">Number is required</div>
                    <div v-if="submitted && v$.form.number.phonenumber.$invalid" class="invalid-feedback">Please enter valid number. </div>
                  </div>

                  <div class="form-group m-auto mb-2">
                    <label>Note</label>
                    <input class="form-control" type="text" placeholder="Note" v-model="form.note" id="note" name="note"  />
                  </div>
                  <div class="d-flex justify-content-between">
                    <button type="submit" class="btn btn-primary">Save</button>
                    <button v-if="selected" type="button" class="btn btn-danger" @click="deleteContact(selected)">Delete</button>
                  </div>
                </form>
        </b-modal>
    </div>
</template>
<script>
import useVuelidate from '@vuelidate/core'
import { post } from '../../core/module/common.module'
import { required } from '@vuelidate/validators'
import { listenToAppEvent } from '@/event-bus'
import { exportCsv, parseCsv } from '@/contacts.mjs'
import { contactNumber } from '../../../../shared/contact-number.mjs'

function blankForm () {
  return { first_name: '', last_name: '', number: '', note: '' }
}

export default {
  name: 'ContactManager',
  setup () { return { v$: useVuelidate() } },
  props: ['contacts'],
  data () {
    return {
      submitted: false,
      selected: null,
      form: blankForm(),
      query: '',
      file: null,
      busy: false,
      feedback: ''
    }
  },
  validations: {
    form: {
      first_name: { required },
      number: { required, phonenumber: value => Boolean(contactNumber(value)) }
    }
  },
  computed: {
    search_contacts () {
      const query = this.query.trim().toLowerCase()
      return this.contacts.filter(item => [item.first_name, item.last_name, item.number]
        .join(' ').toLowerCase().includes(query))
    }
  },
  mounted () {
    listenToAppEvent('addContact', number => {
      this.openContactModel()
      this.form.number = number
    })
  },
  methods: {
    exportContact () {
      this.downloadFile(this.contacts, 'contacts')
    },
    sample () {
      this.downloadFile([{ first_name: 'Alex', last_name: 'Rivera', number: '+12025550123', note: 'Example, only' }], 'sample')
    },
    downloadFile (rows, filename) {
      const blob = new Blob(['\uFEFF', exportCsv(rows)], { type: 'text/csv;charset=utf-8' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = filename + '.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    },
    openImport () {
      if (this.busy) return
      this.file = null
      this.feedback = ''
      if (this.$refs.file) this.$refs.file.value = ''
      this.$refs.importModal.show()
    },
    selectFile (event) {
      this.file = event.target.files[0]
      this.feedback = ''
    },
    async importContacts () {
      if (!this.file || this.busy) return
      this.busy = true
      try {
        const contacts = parseCsv(await this.file.text())
        const result = await this.$store.dispatch(post, { url: 'contact/multiple-add', data: { contacts } })
        this.$emit('onaddContact')
        if (!result) {
          this.feedback = 'Import could not be confirmed. Check contacts before retrying.'
          return
        }
        const { imported, invalid, duplicate, overLimit } = result.data
        this.feedback = 'Imported ' + imported + '. Skipped ' + invalid + ' invalid, ' + duplicate + ' duplicate and ' + overLimit + ' over the limit.'
        this.file = null
        if (this.$refs.file) this.$refs.file.value = ''
      } catch (error) {
        this.feedback = error.message
      } finally {
        this.busy = false
      }
    },
    openContactModel () {
      this.updateContact(null)
    },
    updateContact (contact) {
      this.selected = contact
      this.form = blankForm()
      if (contact) {
        for (const key of Object.keys(this.form)) this.form[key] = contact[key] || ''
      }
      this.submitted = false
      this.v$.$reset()
      this.$refs['modal-contact'].show()
    },
    async handleSubmit () {
      this.submitted = true
      if (!await this.v$.$validate()) return
      const result = await this.$store.dispatch(post, {
        url: this.selected ? 'contact/update' : 'contact/create',
        data: { ...this.form, contact_id: this.selected?._id }
      })
      if (result) {
        this.$refs['modal-contact'].hide()
        this.$emit('onaddContact')
      }
    },
    async deleteContact (contact) {
      const name = [contact.first_name, contact.last_name].filter(Boolean).join(' ')
      const confirmation = await this.$swal.fire({
        title: 'Delete contact?',
        text: name + ' (' + contact.number + '). SMS history will be kept.',
        showCancelButton: true,
        focusCancel: true,
        confirmButtonText: 'Delete'
      })
      if (!confirmation.isConfirmed) return
      const result = await this.$store.dispatch(post, {
        url: 'contact/delete', data: { contact_id: contact._id }
      })
      if (result) {
        this.$refs['modal-contact'].hide()
        this.$emit('onaddContact')
      }
    }
  }
}
</script>
<style scoped>
.pointer-icon { cursor: pointer; }
</style>

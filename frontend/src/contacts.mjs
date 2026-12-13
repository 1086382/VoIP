import Papa from 'papaparse'
import { contactNumber } from '../../shared/contact-number.mjs'

export function contactIndex (contacts, owner) {
  const index = new Map()
  for (const contact of contacts) {
    if (!owner || contact.user !== owner) continue
    const number = contactNumber(contact.number)
    const name = [contact.first_name, contact.last_name].filter(Boolean).join(' ').trim()
    // Ambiguous legacy entries should fall back to the number.
    if (number && name) index.set(number, index.has(number) ? '' : name)
  }
  return index
}

export function displayName (index, number) {
  return index.get(contactNumber(number)) || number
}

const columns = ['first_name', 'last_name', 'number', 'note']

export function exportCsv (rows) {
  return Papa.unparse({ fields: columns, data: rows.map(row => columns.map(key => row[key])) })
}

export function parseCsv (text) {
  const { data, errors } = Papa.parse(text.replace(/^\uFEFF/, ''), { delimiter: ',', skipEmptyLines: 'greedy' })
  const header = data.shift()?.map(key => key.trim().toLowerCase())
  if (errors.length || header?.join(',') !== columns.join(',')) {
    throw new Error('Check CSV quoting and the header first_name,last_name,number,note.')
  }
  if (!data.length) throw new Error('No contact records found.')
  return data.map(row => {
    // Old exports included an extra trailing comma.
    if (row.length === 5 && !row[4]) row.pop()
    return row.length === columns.length ? Object.fromEntries(columns.map((key, i) => [key, row[i]])) : null
  })
}

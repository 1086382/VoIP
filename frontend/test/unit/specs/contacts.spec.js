import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, exportCsv, contactIndex, displayName } from '../../../src/contacts.mjs'

test('CSV round trip preserves quotes, commas, newlines and international numbers', () => {
  const rows = [{ first_name: 'Alex', last_name: 'Doe', number: '+442079460123', note: 'A, "B"\nC' }]
  assert.deepEqual(parseCsv('\uFEFF' + exportCsv(rows)), rows)
})

test('invalid headers and broken quoting fail, bad width is isolated and legacy trailing comma works', () => {
  const header = 'first_name,last_name,number,note\n'
  assert.throws(() => parseCsv('name,number\nAlex,12345'))
  assert.throws(() => parseCsv(header + '"Alex,,12345,'))
  assert.throws(() => parseCsv(header))
  const rows = parseCsv(header + 'short,row\nAlex,,12345,,\n')
  assert.equal(rows[0], null)
  assert.equal(rows[1].number, '12345')
})

test('owner-scoped remote numbers track edits and removal in either message direction', () => {
  const alex = { user: 'a', first_name: 'Alex', number: '(202) 555-0123' }
  const other = { ...alex, user: 'b', first_name: 'Other' }
  const names = contactIndex([other, alex, { ...alex, number: '+44 20 7946 0123' }], 'a')
  for (const number of ['+12025550123', '1-202-555-0123', '00442079460123']) {
    assert.equal(displayName(names, number), 'Alex')
  }
  assert.equal(displayName(names, '+442025550123'), '+442025550123')
  assert.equal(displayName(contactIndex([other], 'a'), alex.number), alex.number)
  assert.equal(displayName(contactIndex([{ ...alex, first_name: 'New' }], 'a'), alex.number), 'New')
  assert.equal(displayName(contactIndex([alex, alex], 'a'), alex.number), alex.number)
})

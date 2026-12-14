// Both providers store the remote party in Message.number in either direction.
export function contactNumber (value) {
  if (typeof value !== 'string') return ''
  const compact = value.trim().replace(/[ ().-]/g, '')
  if (!/^(?:\+|00)?[1-9]\d{4,14}$/.test(compact)) return ''
  if (compact.startsWith('00')) return '+' + compact.slice(2)
  if (compact.startsWith('+')) return compact
  if (compact.length === 10) return '+1' + compact
  return compact.length > 10 ? '+' + compact : compact
}

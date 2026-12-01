import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { QUOTE_INBOX, quoteMailtoHref, quoteSubject, quoteText, quoteWhatsAppHref } from './quoteMessage.ts'

const quote = {
  name: 'Neo Molefe',
  company: 'Molefe Guest House',
  town: 'Gaborone West',
  phone: '+267 71 234 567',
  email: 'neo@example.com',
  service: 'Static guarding',
  guards: 2,
  details: 'Night guard from 18:00 to 06:00. Fenced yard with one gate.',
}

describe('quoteText', () => {
  it('contains the full inquiry, not a one-line greeting', () => {
    const text = quoteText(quote)
    for (const expected of [
      'Neo Molefe', 'Molefe Guest House', 'Gaborone West', '+267 71 234 567',
      'neo@example.com', 'Static guarding', '2', 'Night guard from 18:00 to 06:00',
    ]) assert.ok(text.includes(expected), `missing ${expected}`)
    assert.ok(text.includes('Site details:'))
  })

  it('marks missing details instead of dropping the section', () => {
    const text = quoteText({ name: 'Test' })
    assert.ok(text.includes('(Not provided)'))
  })
})

describe('quoteSubject', () => {
  it('includes the person and town', () => {
    const subject = quoteSubject(quote)
    assert.ok(subject.includes('Neo Molefe'))
    assert.ok(subject.includes('Gaborone West'))
  })
})

describe('quote links', () => {
  it('builds a wa.me link with the full message', () => {
    const href = quoteWhatsAppHref('+267 76 712 536', quote)
    assert.ok(href.startsWith('https://wa.me/26776712536?text='))
    const text = decodeURIComponent(href.split('text=')[1])
    assert.ok(text.includes('Neo Molefe'))
    assert.ok(text.includes('Night guard from 18:00 to 06:00'))
  })

  it('builds a mailto draft for the office inbox', () => {
    const href = quoteMailtoHref(QUOTE_INBOX, quote)
    assert.ok(href.startsWith(`mailto:${QUOTE_INBOX}?subject=`))
    assert.ok(decodeURIComponent(href).includes('Neo Molefe'))
  })
})

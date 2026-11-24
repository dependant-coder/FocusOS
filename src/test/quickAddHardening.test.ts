import { describe, it, expect } from 'vitest'
import { parseQuickAdd, QuickAddParsedSchema } from '../lib/quickAdd'

// Tuesday, 24 Nov 2026 (local time)
const REF = new Date(2026, 10, 24, 12, 0, 0)
const parse = (s: string, ignore?: Array<'priority' | 'category' | 'course' | 'dueDate' | 'dueTime' | 'estimate'>) =>
  parseQuickAdd(s, REF, ignore ? { ignore } : undefined)

describe('quick-add parser: must never throw and never emit values Postgres rejects', () => {
  it.each(['read 0m', 'read 0h', 'read 0h0m', 'study 0m 0h'])('does not throw on zero estimates: %s', (s) => {
    expect(() => parse(s)).not.toThrow()
    expect(parse(s).estimateMin).toBeUndefined()
    expect(parse(s).title).toBe(s) // unrecognised token stays in the title
  })

  it.each(['feb 30 party', '31/2 deadline', '31/4 report', 'feb 29 meetup'])('rejects impossible calendar dates: %s', (s) => {
    const r = parse(s)
    expect(r.dueDate).toBeUndefined()
    expect(r.title).toBe(s)
  })

  it.each(['call 25:00', 'meet 13pm', 'x 12:60', 'y 0pm'])('rejects impossible times: %s', (s) => {
    const r = parse(s)
    expect(r.dueTime).toBeUndefined()
    expect(r.title).toBe(s)
  })

  it('fuzz: 3000 random token mixes never throw and always produce schema-valid, calendar-valid output', () => {
    const tokens = ['today', 'tomorrow', 'mon', 'fri', 'sun', 'next week', 'in 3 days', 'in 0 days', 'oct 30', '30/10', '31/2', '5 oct', 'feb 30',
      '5pm', '17:30', '25:00', '13pm', '12am', 'by 11:59pm', '45m', '1h', '1h30m', '0m', '0h', '!1', '!high', '!crit', '#cs101', '#123', '#college',
      'buy', 'milk', 'on', 'by', 'for', 'at', 'due', '2h', '#', '!', ':', '/', '99', '']
    let seed = 42
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
    for (let i = 0; i < 3000; i++) {
      const n = 1 + Math.floor(rnd() * 6)
      const input = Array.from({ length: n }, () => tokens[Math.floor(rnd() * tokens.length)]).join(' ')
      const r = parse(input)
      expect(QuickAddParsedSchema.safeParse(r).success).toBe(true)
      if (r.dueDate) {
        const [y, m, d] = r.dueDate.split('-').map(Number)
        const dt = new Date(y, m - 1, d)
        expect([dt.getFullYear(), dt.getMonth() + 1, dt.getDate()]).toEqual([y, m, d])
      }
      if (r.dueTime) expect(r.dueTime).toMatch(/^([01]\d|2[0-3]):[0-5]\d:00$/)
    }
  })
})

describe('quick-add parser: formats and false positives', () => {
  it('understands day-first dates and ordinals', () => {
    for (const s of ['plan trip 5 oct', 'plan trip 5th oct', 'plan trip oct 5th', 'plan trip 5 october']) {
      const r = parse(s)
      expect(r.dueDate).toBe('2027-10-05') // 5 Oct 2026 already passed -> next occurrence
      expect(r.title).toBe('plan trip')
    }
  })

  it('a weekday word in the middle of a sentence is NOT a date', () => {
    const r = parse('Meet Don at the mon museum')
    expect(r.dueDate).toBeUndefined()
    expect(r.title).toBe('Meet Don at the mon museum')
  })

  it('a weekday after a preposition, or as the last word, IS a date', () => {
    expect(parse('exam on friday').dueDate).toBe('2026-11-27')
    expect(parse('call mom mon').dueDate).toBe('2026-11-30')
    expect(parse('friday exam').dueDate).toBe('2026-11-27')
  })

  it('does not leave dangling prepositions in the title', () => {
    expect(parse('prepare slides for sat').title).toBe('prepare slides')
    expect(parse('finish report by tomorrow').title).toBe('finish report')
    expect(parse('lab report due friday').title).toBe('lab report')
    expect(parse('submit essay before friday 5pm').title).toBe('submit essay')
  })

  it('#123 is plain text (an issue number), not a course; real course codes still work', () => {
    const a = parse('review PR #123')
    expect(a.courseId).toBeUndefined()
    expect(a.title).toBe('review PR #123')
    expect(parse('study #cs101').courseId).toBe('CS101')
  })
})

describe('quick-add parser: dismissing a chip puts the text back into the title', () => {
  it('ignore estimate', () => {
    const r = parse('buy 2h battery', ['estimate'])
    expect(r.estimateMin).toBeUndefined()
    expect(r.title).toBe('buy 2h battery')
  })
  it('ignore dueDate', () => {
    const r = parse('call mom on mon', ['dueDate'])
    expect(r.dueDate).toBeUndefined()
    expect(r.title).toBe('call mom on mon')
  })
  it('ignore priority and course', () => {
    expect(parse('!high fix bug', ['priority']).title).toBe('!high fix bug')
    expect(parse('#cs101 study', ['course']).title).toBe('#cs101 study')
  })
  it('ignoring one field does not affect the others', () => {
    const r = parse('write report tomorrow 45m !high', ['estimate'])
    expect(r.dueDate).toBe('2026-11-25')
    expect(r.priority).toBe('high')
    expect(r.title).toBe('write report 45m')
  })
})

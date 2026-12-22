import { describe, expect, it } from 'vitest'
import { readDay, readTime, showDay } from '../src/core/fields'

describe('typed times', () => {
  it.each([
    ['14:30', '14:30'], ['14.30', '14:30'], ['1430', '14:30'], ['930', '09:30'], ['9', '09:00'], ['kl 18', '18:00'], ['0330P', '15:30'], ['2:30 pm', '14:30'], ['12 am', '00:00'], ['12pm', '12:00'],
    ['24:30', null], ['14:75', null], ['13 pm', null], ['soon', null], ['', null]
  ])('%s', (text, time) => expect(readTime(text)).toBe(time))
})

describe('typed days', () => {
  it.each([
    ['5 jan', '2027-01-05'], ['5. januar 2027', '2027-01-05'], ['Jan 5', '2027-01-05'], ['January 5, 2028', '2028-01-05'], ['05.01.2027', '2027-01-05'], ['5.1.27', '2027-01-05'], ['5/1', '2027-01-05'],
    ['05012027', '2027-01-05'], ['2027-01-05', '2027-01-05'], ['17. mai', '2027-05-17'], ['3 des', '2026-12-03'], ['tir 5. jan', '2027-01-05'], ['Tuesday 5 January 2027', '2027-01-05'], ['29 feb 2028', '2028-02-29'],
    ['29 feb 2027', null], ['31.4', null], ['0', null], ['5', null], ['1 jan 0002', null], ['5 foo', null], ['', null]
  ])('%s', (text, day) => expect(readDay(text, '2026-12-22')).toBe(day))

  it('reads back what it shows, all year', () => {
    for (let i = 0; i < 366; i++) {
      const day = new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10)
      expect(readDay(showDay(day), '2020-01-01')).toBe(day)
    }
  })
})

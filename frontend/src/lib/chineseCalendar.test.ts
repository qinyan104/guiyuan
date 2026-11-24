import { describe, expect, it } from 'vitest'
import {
  formatChineseMonthDay,
  formatLunarDay,
  formatTraditionalYear,
  lunarToSolar,
  parseChineseEraYear,
  parseMonthDayFromText,
  solarToLunar,
  textLooksLunar,
  yearToGanzhi,
} from './chineseCalendar'
import { parseYear } from './dateUtils'

describe('chineseCalendar', () => {
  it('parses common Qing and Republic regnal years into Gregorian years', () => {
    expect(parseChineseEraYear('民国二十三年')).toBe(1934)
    expect(parseChineseEraYear('民国23年')).toBe(1934)
    expect(parseChineseEraYear('民国元年')).toBe(1912)
    expect(parseChineseEraYear('光绪三十二年')).toBe(1906)
    expect(parseChineseEraYear('道光二十二年')).toBe(1842)
    expect(parseChineseEraYear('乾隆元年')).toBe(1736)
    expect(parseChineseEraYear('宣统三年')).toBe(1911)
  })

  it('returns null for ambiguous pure Ganzhi or out-of-range regnal years', () => {
    expect(parseChineseEraYear('丙申年')).toBeNull()
    expect(parseChineseEraYear('光绪四十年')).toBeNull()
  })

  it('computes Ganzhi and traditional era info from Gregorian years', () => {
    expect(yearToGanzhi(1934)).toBe('甲戌年')
    expect(yearToGanzhi(1906)).toBe('丙午年')
    expect(formatTraditionalYear(1934)).toEqual({
      year: 1934,
      eraLabel: '民国二十三年',
      ganzhi: '甲戌年',
    })
    expect(formatTraditionalYear(1906)).toEqual({
      year: 1906,
      eraLabel: '光绪三十二年',
      ganzhi: '丙午年',
    })
    expect(formatTraditionalYear(1988)).toEqual({
      year: 1988,
      eraLabel: null,
      ganzhi: '戊辰年',
    })
  })

  it('parseYear falls back to Chinese era parsing when no Arabic year is present', () => {
    expect(parseYear('1934-05-01')).toBe(1934)
    expect(parseYear('民国二十三年')).toBe(1934)
    expect(parseYear('光绪三十二年冬月')).toBe(1906)
  })

  it('parses and formats month and day in Chinese text', () => {
    expect(parseMonthDayFromText('1931年11月20日')).toEqual({ month: 11, day: 20 })
    expect(parseMonthDayFromText('1931-11-20')).toEqual({ month: 11, day: 20 })
    expect(parseMonthDayFromText('民国二十年十一月二十日')).toEqual({ month: 11, day: 20 })
    expect(formatChineseMonthDay(11, 20)).toBe('十一月二十日')
    expect(formatChineseMonthDay(1, 5)).toBe('一月五日')
  })

  it('converts between solar and lunar dates accurately', () => {
    expect(solarToLunar(1931, 11, 20)).toEqual({
      lunarYear: 1931,
      yearName: '辛未',
      monthNumber: 10,
      monthText: '十月',
      dayNumber: 11,
      dayText: '十一',
      isLeap: false,
    })
    expect(lunarToSolar(1931, 10, 11)).toEqual({ year: 1931, month: 11, day: 20 })
    expect(formatLunarDay(1)).toBe('初一')
    expect(formatLunarDay(20)).toBe('二十')
    expect(formatLunarDay(25)).toBe('廿五')
    expect(textLooksLunar('1931年农历十月十一')).toBe(true)
    expect(textLooksLunar('1931年11月20日')).toBe(false)
  })
})

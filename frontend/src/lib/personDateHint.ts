import type { CalendarType } from '../types/family'
import { resolvePersonYear } from './dateUtils'
import {
  formatChineseMonthDay,
  formatLunarDay,
  formatLunarMonth,
  formatTraditionalYear,
  lunarToSolar,
  parseChineseEraYear,
  parseMonthDayFromText,
  solarToLunar,
  textLooksLunar,
} from './chineseCalendar'

export interface DateHintResult {
  text: string
  calendar: 'solar' | 'lunar'
  showToggle: boolean
}

export function buildDateHint(text?: string, manualYear?: number, calendar?: CalendarType): DateHintResult | null {
  const raw = text?.trim()
  if (!raw) return null

  const hasArabicYear = /\d{3,4}/.test(raw)
  const eraYear = parseChineseEraYear(raw)
  const resolved = resolvePersonYear(manualYear, raw)
  const md = parseMonthDayFromText(raw)
  const effectiveCalendar: 'solar' | 'lunar' =
    calendar === 'lunar' || (!calendar && textLooksLunar(raw)) ? 'lunar' : 'solar'

  if (eraYear !== null && !hasArabicYear) {
    const info = formatTraditionalYear(eraYear)
    if (effectiveCalendar === 'lunar' && md?.day) {
      const solar = lunarToSolar(eraYear, md.month, md.day)
      const solarStr = solar
        ? `${solar.year}-${String(solar.month).padStart(2, '0')}-${String(solar.day).padStart(2, '0')}`
        : null
      return {
        text: solarStr
          ? `公历 ${solarStr} · ${info?.ganzhi ?? ''}`.replace(/ · $/, '')
          : `约公历 ${eraYear}年${md.month}月${md.day}日 · ${info?.ganzhi ?? ''}`.replace(/ · $/, ''),
        calendar: effectiveCalendar,
        showToggle: true,
      }
    }
    const datePart = md ? `${eraYear}年${md.month}月${md.day ? `${md.day}日` : ''}` : `${eraYear} 年`
    return {
      text: info ? `约公历 ${datePart} · ${info.ganzhi}` : `约公历 ${datePart}`,
      calendar: effectiveCalendar,
      showToggle: Boolean(md?.day),
    }
  }

  if (resolved !== null) {
    const info = formatTraditionalYear(resolved)
    if (!info) return null
    const eraPrefix = info.eraLabel && hasArabicYear ? `${info.eraLabel} · ` : ''

    if (effectiveCalendar === 'lunar' && md?.day) {
      const lunarText = `农历${info.ganzhi}${formatLunarMonth(md.month)}${formatLunarDay(md.day)}`
      const solar = lunarToSolar(resolved, md.month, md.day)
      const solarText = solar
        ? `（公历 ${solar.year}-${String(solar.month).padStart(2, '0')}-${String(solar.day).padStart(2, '0')}）`
        : ''
      return {
        text: `${eraPrefix}${lunarText}${solarText}`,
        calendar: 'lunar',
        showToggle: true,
      }
    }

    if (effectiveCalendar === 'solar' && md?.day) {
      const lunar = solarToLunar(resolved, md.month, md.day)
      if (lunar) {
        return {
          text: `${eraPrefix}农历${lunar.yearName}年${lunar.monthText}${lunar.dayText}`,
          calendar: 'solar',
          showToggle: true,
        }
      }
    }

    const cnMd = md ? formatChineseMonthDay(md.month, md.day) : ''
    if (info.eraLabel && hasArabicYear) {
      return {
        text: `${info.eraLabel}${cnMd} · ${info.ganzhi}`,
        calendar: effectiveCalendar,
        showToggle: Boolean(md?.day),
      }
    }
    return {
      text: cnMd ? `${info.ganzhi} ${cnMd}` : info.ganzhi,
      calendar: effectiveCalendar,
      showToggle: Boolean(md?.day),
    }
  }

  return null
}

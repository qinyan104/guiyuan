const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const
const EARTHLY_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const

interface EraDefinition {
  name: string
  startYear: number
  endYear: number
}

// 常用明、清及民国年号（按时间倒序，便于同一年号或跨年查询时优先匹配近代）
const ERA_DEFINITIONS: EraDefinition[] = [
  { name: '民国', startYear: 1912, endYear: 1949 },
  { name: '宣统', startYear: 1909, endYear: 1911 },
  { name: '光绪', startYear: 1875, endYear: 1908 },
  { name: '同治', startYear: 1862, endYear: 1874 },
  { name: '咸丰', startYear: 1851, endYear: 1861 },
  { name: '道光', startYear: 1821, endYear: 1850 },
  { name: '嘉庆', startYear: 1796, endYear: 1820 },
  { name: '乾隆', startYear: 1736, endYear: 1795 },
  { name: '雍正', startYear: 1723, endYear: 1735 },
  { name: '康熙', startYear: 1662, endYear: 1722 },
  { name: '顺治', startYear: 1644, endYear: 1661 },
  { name: '崇祯', startYear: 1628, endYear: 1644 },
  { name: '天启', startYear: 1621, endYear: 1627 },
  { name: '泰昌', startYear: 1620, endYear: 1620 },
  { name: '万历', startYear: 1573, endYear: 1620 },
  { name: '隆庆', startYear: 1567, endYear: 1572 },
  { name: '嘉靖', startYear: 1522, endYear: 1566 },
  { name: '正德', startYear: 1506, endYear: 1521 },
  { name: '弘治', startYear: 1488, endYear: 1505 },
  { name: '成化', startYear: 1465, endYear: 1487 },
  { name: '天顺', startYear: 1457, endYear: 1464 },
  { name: '景泰', startYear: 1450, endYear: 1457 },
  { name: '正统', startYear: 1436, endYear: 1449 },
  { name: '宣德', startYear: 1426, endYear: 1435 },
  { name: '洪熙', startYear: 1425, endYear: 1425 },
  { name: '永乐', startYear: 1403, endYear: 1424 },
  { name: '建文', startYear: 1399, endYear: 1402 },
  { name: '洪武', startYear: 1368, endYear: 1398 },
]

const CHINESE_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}

const DIGIT_CHARS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const

export function parseChineseNumeral(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null
  if (s === '元') return 1
  if (/^\d+$/.test(s)) {
    const num = Number.parseInt(s, 10)
    return num > 0 ? num : null
  }

  let total = 0
  let current = 0
  let hasDigit = false

  for (const ch of s) {
    if (ch === '十') {
      total += (current === 0 ? 1 : current) * 10
      current = 0
      hasDigit = true
    } else if (ch === '廿') {
      total += 20
      current = 0
      hasDigit = true
    } else if (ch === '卅') {
      total += 30
      current = 0
      hasDigit = true
    } else if (ch in CHINESE_DIGITS) {
      current = CHINESE_DIGITS[ch]
      hasDigit = true
    } else {
      return null
    }
  }

  if (!hasDigit) return null
  const result = total + current
  return result > 0 ? result : null
}

export function toChineseNumeral(num: number): string {
  if (!Number.isInteger(num) || num <= 0) return String(num)
  if (num === 1) return '元'
  if (num < 10) return DIGIT_CHARS[num]
  if (num === 10) return '十'
  if (num < 20) return `十${DIGIT_CHARS[num % 10]}`
  if (num < 100) {
    const tens = Math.floor(num / 10)
    const ones = num % 10
    return `${DIGIT_CHARS[tens]}十${ones === 0 ? '' : DIGIT_CHARS[ones]}`
  }
  return String(num)
}

function toChineseOrdinal(num: number): string {
  return num === 1 ? '一' : toChineseNumeral(num)
}

export function formatChineseMonthDay(month: number, day?: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) return ''
  const monthText = `${toChineseOrdinal(month)}月`
  if (day !== undefined && Number.isInteger(day) && day >= 1 && day <= 31) {
    return `${monthText}${toChineseOrdinal(day)}日`
  }
  return monthText
}

export function parseMonthDayFromText(text: string): { month: number; day?: number } | null {
  const s = text.trim()
  if (!s) return null

  const arabicMatch = s.match(/\d{3,4}\s*[年\-/.]\s*(\d{1,2})(?:\s*[月\-/.]\s*(\d{1,2})\s*日?)?/)
  if (arabicMatch) {
    const month = Number.parseInt(arabicMatch[1], 10)
    if (month < 1 || month > 12) return null
    const day = arabicMatch[2] ? Number.parseInt(arabicMatch[2], 10) : undefined
    return day && day >= 1 && day <= 31 ? { month, day } : { month }
  }

  const cnMatch = s.match(/年\s*(正|[一二三四五六七八九十冬腊]{1,2})\s*月(?:\s*(?:初)?([一二三四五六七八九十廿卅]{1,3})\s*日?)?/)
  if (cnMatch) {
    const monthRaw = cnMatch[1]
    const month =
      monthRaw === '正'
        ? 1
        : monthRaw === '冬'
          ? 11
          : monthRaw === '腊'
            ? 12
            : parseChineseNumeral(monthRaw)
    if (!month || month < 1 || month > 12) return null
    const day = cnMatch[2] ? parseChineseNumeral(cnMatch[2]) ?? undefined : undefined
    return day && day >= 1 && day <= 31 ? { month, day } : { month }
  }

  return null
}

export function yearToGanzhi(year: number): string {
  const stemIndex = (((year - 4) % 10) + 10) % 10
  const branchIndex = (((year - 4) % 12) + 12) % 12
  return `${HEAVENLY_STEMS[stemIndex]}${EARTHLY_BRANCHES[branchIndex]}年`
}

export function parseChineseEraYear(text?: string): number | null {
  if (!text) return null
  const normalized = text.trim()
  if (!normalized) return null

  for (const era of ERA_DEFINITIONS) {
    const pattern = new RegExp(`${era.name}\\s*([元0-9一二两三四五六七八九十廿卅〇零]{1,5})\\s*年?`)
    const match = normalized.match(pattern)
    if (!match) continue

    const regnalYear = parseChineseNumeral(match[1])
    if (!regnalYear) continue

    const maxSpan = era.name === '民国' ? 120 : era.endYear - era.startYear + 1
    if (regnalYear >= 1 && regnalYear <= maxSpan) {
      return era.startYear + regnalYear - 1
    }
  }

  return null
}

export interface TraditionalYearInfo {
  year: number
  eraLabel: string | null
  ganzhi: string
}

export function formatTraditionalYear(year: number): TraditionalYearInfo | null {
  if (!Number.isInteger(year) || year < 1000 || year > 2200) return null
  const ganzhi = yearToGanzhi(year)
  const era = ERA_DEFINITIONS.find(item => year >= item.startYear && year <= item.endYear)
  const eraLabel = era ? `${era.name}${toChineseNumeral(year - era.startYear + 1)}年` : null
  return { year, eraLabel, ganzhi }
}

const LUNAR_MONTH_NAMES = [
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '十一月',
  '腊月',
] as const

export function formatLunarMonth(month: number, isLeap = false): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) return ''
  return `${isLeap ? '闰' : ''}${LUNAR_MONTH_NAMES[month - 1]}`
}

export function formatLunarDay(day: number): string {
  if (!Number.isInteger(day) || day < 1 || day > 30) return ''
  if (day <= 10) return day === 10 ? '初十' : `初${DIGIT_CHARS[day]}`
  if (day < 20) return `十${DIGIT_CHARS[day - 10]}`
  if (day === 20) return '二十'
  if (day < 30) return `廿${DIGIT_CHARS[day - 20]}`
  return '三十'
}

export function textLooksLunar(text?: string): boolean {
  if (!text) return false
  return /农历|阴历|旧历|正月|冬月|腊月|闰[一二三四五六七八九十冬腊正]月|初[一二三四五六七八九十]|廿[一二三四五六七八九]|卅/.test(
    text,
  )
}

export interface LunarDateInfo {
  lunarYear: number
  yearName: string
  monthNumber: number
  monthText: string
  dayNumber: number
  dayText: string
  isLeap: boolean
}

let chineseCalendarFormatter: Intl.DateTimeFormat | null = null
function getChineseCalendarFormatter(): Intl.DateTimeFormat | null {
  if (chineseCalendarFormatter) return chineseCalendarFormatter
  try {
    chineseCalendarFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
    return chineseCalendarFormatter
  } catch {
    return null
  }
}

function parseLunarMonthName(monthText: string): { monthNumber: number; isLeap: boolean } | null {
  const isLeap = monthText.startsWith('闰')
  const clean = (isLeap ? monthText.slice(1) : monthText).replace(/月$/, '')
  const map: Record<string, number> = {
    正: 1,
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
    十一: 11,
    冬: 11,
    十二: 12,
    腊: 12,
  }
  const monthNumber = map[clean]
  return monthNumber ? { monthNumber, isLeap } : null
}

export function solarToLunar(year: number, month: number, day: number): LunarDateInfo | null {
  if (!Number.isInteger(year) || year < 1900 || year > 2100) return null
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  if (!Number.isInteger(day) || day < 1 || day > 31) return null

  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }

  const fmt = getChineseCalendarFormatter()
  if (!fmt) return null

  const parts = fmt.formatToParts(date)
  const relatedYear = Number.parseInt(parts.find(p => (p.type as string) === 'relatedYear')?.value ?? '', 10)
  const yearName =
    parts.find(p => (p.type as string) === 'yearName')?.value ?? yearToGanzhi(year).replace(/年$/, '')
  const monthTextRaw = parts.find(p => p.type === 'month')?.value ?? ''
  const dayNumber = Number.parseInt(parts.find(p => p.type === 'day')?.value ?? '', 10)
  const parsedMonth = parseLunarMonthName(monthTextRaw)

  if (!Number.isInteger(relatedYear) || !parsedMonth || !Number.isInteger(dayNumber)) {
    return null
  }

  return {
    lunarYear: relatedYear,
    yearName,
    monthNumber: parsedMonth.monthNumber,
    monthText: formatLunarMonth(parsedMonth.monthNumber, parsedMonth.isLeap),
    dayNumber,
    dayText: formatLunarDay(dayNumber),
    isLeap: parsedMonth.isLeap,
  }
}

export function lunarToSolar(
  lunarYear: number,
  lunarMonth: number,
  lunarDay: number,
): { year: number; month: number; day: number } | null {
  if (!Number.isInteger(lunarYear) || lunarYear < 1900 || lunarYear > 2100) return null
  if (!Number.isInteger(lunarMonth) || lunarMonth < 1 || lunarMonth > 12) return null
  if (!Number.isInteger(lunarDay) || lunarDay < 1 || lunarDay > 30) return null

  // 农历日期通常落在对应公历年同日之后的 15~55 天内，扫描 [-5, +65] 天即可精确匹配
  const base = new Date(lunarYear, lunarMonth - 1, lunarDay)
  for (let offset = -5; offset <= 65; offset++) {
    const candidate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset)
    const info = solarToLunar(candidate.getFullYear(), candidate.getMonth() + 1, candidate.getDate())
    if (
      info &&
      info.lunarYear === lunarYear &&
      info.monthNumber === lunarMonth &&
      !info.isLeap &&
      info.dayNumber === lunarDay
    ) {
      return {
        year: candidate.getFullYear(),
        month: candidate.getMonth() + 1,
        day: candidate.getDate(),
      }
    }
  }
  return null
}

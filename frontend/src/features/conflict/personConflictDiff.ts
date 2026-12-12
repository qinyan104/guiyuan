import type { Person } from '../../types/family'

const profileFields = [
  ['name', '姓名'],
  ['gender', '性别'],
  ['birth', '出生日期'],
  ['death', '逝世日期'],
  ['birthYear', '出生年份'],
  ['deathYear', '逝世年份'],
  ['birthCalendar', '出生历法'],
  ['deathCalendar', '逝世历法'],
  ['deceased', '在世状态'],
  ['age', '年龄'],
  ['titleName', '字号 / 称谓'],
  ['clan', '宗支'],
  ['note', '备注'],
  ['highlightRole', '头衔'],
  ['avatarUrl', '头像'],
] as const satisfies ReadonlyArray<readonly [keyof Person, string]>

type ProfileField = (typeof profileFields)[number][0]

export interface PersonConflictDiffRow {
  field: ProfileField
  label: string
  localValue: string
  serverValue: string
}

const displayNames: Partial<Record<ProfileField, Record<string, string>>> = {
  gender: { male: '男', female: '女', unknown: '未知' },
  birthCalendar: { solar: '公历', lunar: '农历', unknown: '未知' },
  deathCalendar: { solar: '公历', lunar: '农历', unknown: '未知' },
  deceased: { true: '已故', false: '在世' },
  highlightRole: { emperor: '帝王', heir: '储君', consort: '后妃' },
}

function displayValue(field: ProfileField, value: unknown): string {
  if (value === undefined || value === null || value === '') return '未填写'
  const text = String(value)
  return displayNames[field]?.[text] ?? text
}

/** 只比较资料字段；同步令牌、数据库标识与家庭 / 挂载结构不属于资料冲突。 */
export function buildPersonConflictDiffRows(localPerson: Person, serverPerson: Person): PersonConflictDiffRow[] {
  return profileFields
    .filter(([field]) => (localPerson[field] ?? '') !== (serverPerson[field] ?? ''))
    .map(([field, label]) => ({
      field,
      label,
      localValue: displayValue(field, localPerson[field]),
      serverValue: displayValue(field, serverPerson[field]),
    }))
}

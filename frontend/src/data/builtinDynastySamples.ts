import type { Gender, Person, PublicationData } from '../types/family'
import { samplePublication } from './sampleFamily'

type ImperialHighlightRole = NonNullable<Person['highlightRole']>

interface SuccessionSampleRuler {
  name: string
  note: string
  gender?: Gender
  birth?: string
  death?: string
  deceased?: boolean
  highlightRole?: ImperialHighlightRole
  displayName?: string
  titleName?: string
  clan?: string
  /** 父节点名称。缺省时沿用「上一位君主为父」的线性简化；兄弟相继、叔侄继位须显式声明。 */
  parent?: string
  consort?: SuccessionSampleRelative
}

interface SuccessionSampleRelative {
  name: string
  note: string
  gender?: Gender
  birth?: string
  death?: string
  deceased?: boolean
  highlightRole?: ImperialHighlightRole
  displayName?: string
  titleName?: string
  clan?: string
}

interface SuccessionSampleBranch {
  parent: string
  children: Array<string | SuccessionSampleRelative>
}

interface SuccessionSampleDefinition {
  id: string
  label: string
  group: string
  title?: string
  subtitle?: string
  info?: PublicationData['info']
  rulers: SuccessionSampleRuler[]
  branches?: SuccessionSampleBranch[]
}

export interface BuiltinSampleRecord {
  id: string
  label: string
  group: string
  publication: PublicationData
}

export interface BuiltinSampleGroup {
  label: string
  samples: Array<Pick<BuiltinSampleRecord, 'id' | 'label'>>
}

type HistoricalRulerProfile = Pick<
  SuccessionSampleRuler,
  'birth' | 'death' | 'note' | 'displayName' | 'titleName' | 'clan'
>

const dynastyClanProfiles: Record<string, string> = {
  tang: '陇西李氏 · 唐王室',
}

const personClanOverrides: Record<string, Record<string, string>> = {}

const historicalRulerProfiles: Record<string, Record<string, HistoricalRulerProfile>> = {
  tang: {
    唐高祖: { birth: '566年', death: '635年', note: '高祖·李渊' },
    唐太宗: { birth: '598年', death: '649年', note: '太宗·李世民' },
    唐高宗: { birth: '628年', death: '683年', note: '高宗·李治' },
    唐中宗: { birth: '656年', death: '710年', note: '中宗·李显' },
    唐睿宗: { birth: '662年', death: '716年', note: '睿宗·李旦' },
    唐殇帝: { birth: '695年', death: '714年', note: '殇帝·李重茂' },
    唐玄宗: { birth: '685年', death: '762年', note: '玄宗·李隆基' },
    唐肃宗: { birth: '711年', death: '762年', note: '肃宗·李亨' },
    唐代宗: { birth: '726年', death: '779年', note: '代宗·李豫' },
    唐德宗: { birth: '742年', death: '805年', note: '德宗·李适' },
    唐顺宗: { birth: '761年', death: '806年', note: '顺宗·李诵' },
    唐宪宗: { birth: '778年', death: '820年', note: '宪宗·李纯' },
    唐穆宗: { birth: '795年', death: '824年', note: '穆宗·李恒' },
    唐敬宗: { birth: '809年', death: '826年', note: '敬宗·李湛' },
    唐文宗: { birth: '809年', death: '840年', note: '文宗·李昂' },
    唐武宗: { birth: '814年', death: '846年', note: '武宗·李炎' },
    唐宣宗: { birth: '810年', death: '859年', note: '宣宗·李忱' },
    唐懿宗: { birth: '833年', death: '873年', note: '懿宗·李漼' },
    唐僖宗: { birth: '862年', death: '888年', note: '僖宗·李儇' },
    唐昭宗: { birth: '867年', death: '904年', note: '昭宗·李晔' },
    唐哀帝: { birth: '892年', death: '908年', note: '哀帝·李柷' },
  },
}

function resolveHistoricalRuler(
  sampleId: string,
  ruler: SuccessionSampleRuler | SuccessionSampleRelative,
): SuccessionSampleRuler | SuccessionSampleRelative {
  const profile = historicalRulerProfiles[sampleId]?.[ruler.name]
  const historicalPresentation = profile?.note
    ? inferImperialPresentation({
        ...ruler,
        note: profile.note,
        displayName: profile.displayName,
        titleName: profile.titleName,
      })
    : undefined

  return {
    ...profile,
    ...ruler,
    displayName: ruler.displayName ?? profile?.displayName ?? historicalPresentation?.displayName,
    titleName: ruler.titleName ?? profile?.titleName ?? historicalPresentation?.titleName,
    deceased: ruler.deceased ?? true,
  }
}

function looksLikePersonalName(value: string): boolean {
  if (!/^[\p{Script=Han}A-Za-z·]+$/u.test(value)) return false
  if (value.length > 12) return false
  return !/(之|为|时期|中兴|建国|即位|在位|亡国|复位|称帝|末主|嫡系|后代|先君)/.test(value)
}

function inferImperialPresentation(member: SuccessionSampleRuler | SuccessionSampleRelative): {
  displayName: string
  titleName?: string
} {
  if (member.displayName || member.titleName) {
    return {
      displayName: member.displayName ?? member.name,
      titleName: member.titleName,
    }
  }

  const [noteTitle, noteTail] = member.note.split('·', 2)
  const hasTitleMarker = /[帝王宗主侯公祖皇]/.test(member.name)
  const displayName = hasTitleMarker && noteTail && looksLikePersonalName(noteTail) ? noteTail : member.name
  const titleName = (() => {
    const value = hasTitleMarker ? member.name : noteTitle || undefined
    return value === displayName ? undefined : value
  })()

  return { displayName, titleName }
}

function createSuccessionSample(definition: SuccessionSampleDefinition): PublicationData {
  const people: PublicationData['people'] = {}
  const families: PublicationData['families'] = {}
  const personIdByName = new Map<string, string>()
  const familyIdByAdultId = new Map<string, string>()
  const childrenByParentId = new Map<string, string[]>()
  let personCounter = 1
  let familyCounter = 1

  function addChild(parentId: string, childId: string): void {
    const children = childrenByParentId.get(parentId) ?? []
    if (children.includes(childId)) {
      return
    }
    children.push(childId)
    childrenByParentId.set(parentId, children)
  }

  function createPerson(
    rawMember: SuccessionSampleRuler | SuccessionSampleRelative,
    defaultHighlightRole?: ImperialHighlightRole,
  ): string {
    const member = resolveHistoricalRuler(definition.id, rawMember)
    const presentation = inferImperialPresentation(member)
    const personId = `p${personCounter++}`
    personIdByName.set(member.name, personId)
    personIdByName.set(presentation.displayName, personId)
    people[personId] = {
      id: personId,
      name: presentation.displayName,
      gender: member.gender ?? 'male',
      birth: member.birth,
      death: member.death,
      deceased: member.deceased ?? true,
      titleName: presentation.titleName,
      clan:
        member.clan ??
        personClanOverrides[definition.id]?.[member.name] ??
        // 外姓嫁入者不套用皇族郡望
        (defaultHighlightRole === 'consort' ? undefined : dynastyClanProfiles[definition.id]),
      note: member.note,
      highlightRole: member.highlightRole ?? defaultHighlightRole,
    }
    return personId
  }

  function ensureFamily(adultId: string): string {
    const existingFamilyId = familyIdByAdultId.get(adultId)
    if (existingFamilyId) {
      return existingFamilyId
    }

    const familyId = `f${familyCounter++}`
    familyIdByAdultId.set(adultId, familyId)
    families[familyId] = {
      id: familyId,
      adults: [adultId],
      children: [],
    }
    return familyId
  }

  function resolveChild(child: string | SuccessionSampleRelative): string {
    if (typeof child === 'string') {
      const existingId = personIdByName.get(child)
      if (!existingId) {
        throw new Error(`未找到王朝示例人物：${child}`)
      }
      return existingId
    }

    // Check by name first, then by displayName (for references to rulers)
    const existingId =
      personIdByName.get(child.name) ?? (child.displayName ? personIdByName.get(child.displayName) : undefined)
    if (existingId) {
      return existingId
    }

    return createPerson(child)
  }

  const rulerIds = definition.rulers.map(ruler => createPerson(ruler, 'emperor'))

  definition.rulers.forEach((ruler, index) => {
    const rulerId = rulerIds[index]
    const familyId = ensureFamily(rulerId)

    // Add consort if present
    if (ruler.consort) {
      const consortId = createPerson(ruler.consort, 'consort')
      families[familyId].adults.push(consortId)
    }
  })

  // 先落支系子嗣、再补君主本人，保证「太子/公主在前、继位者在后」的展示顺序
  definition.branches?.forEach(branch => {
    const parentId = personIdByName.get(branch.parent)
    if (!parentId) {
      throw new Error(`未找到王朝示例父节点：${branch.parent}`)
    }

    branch.children.forEach(child => {
      addChild(parentId, resolveChild(child))
    })
  })

  definition.rulers.forEach((ruler, index) => {
    const parentName = ruler.parent ?? (index > 0 ? definition.rulers[index - 1].name : undefined)
    if (!parentName) {
      return
    }

    const parentId = personIdByName.get(parentName)
    if (!parentId) {
      throw new Error(`未找到王朝示例父节点：${parentName}`)
    }

    addChild(parentId, rulerIds[index])
  })

  childrenByParentId.forEach((children, parentId) => {
    families[ensureFamily(parentId)].children = [...children]
  })

  return {
    title: definition.title ?? `${definition.label}世系示例图`,
    subtitle: definition.subtitle ?? '按关键君主串联皇统承续关系进行简化建模，便于快速预览前端排版效果。',
    info: definition.info,
    focusFamilyId: 'f1',
    people,
    families,
  }
}

const successionSampleDefinitions: SuccessionSampleDefinition[] = [
  {
    id: 'tang',
    label: '唐朝',
    group: '隋唐五代',
    title: '唐朝帝王世系图',
    subtitle: '按实际父子关系挂接高祖至哀帝二十一位皇帝，标注武周则天皇帝，并兼收太子、公主等关键支系。',
    info: {
      description:
        '唐朝（618—907）帝王世系谱系图，涵盖高祖李渊至哀帝李柷共二十一位皇帝，含殇帝李重茂，并以高宗皇后身份标注武周则天皇帝；补入顺宗、穆宗、敬宗、武宗、懿宗等在位较短的君主。',
      ancestralOrigin: '陇西成纪',
      hallName: '陇西李氏 · 唐王室',
      revisionNotes:
        '按《新唐书》《旧唐书》本纪与「唐朝君主列表」交叉核对，生卒年取通行纪年；早夭宗室与大部分后妃未收录。敬宗卒于宝历二年十二月（公历已入 827 年），此处从年号纪年作 826 年。',
    },
    rulers: [
      {
        name: '唐高祖',
        note: '李渊建唐',
        consort: {
          name: '窦皇后',
          gender: 'female',
          birth: '569年',
          death: '613年',
          note: '太穆皇后',
          clan: '扶风窦氏',
        },
      },
      {
        name: '唐太宗',
        note: '贞观之治',
        parent: '唐高祖',
        consort: {
          name: '长孙皇后',
          gender: 'female',
          birth: '601年',
          death: '636年',
          note: '文德皇后',
          clan: '洛阳长孙氏',
        },
      },
      {
        name: '唐高宗',
        note: '永徽之治',
        parent: '唐太宗',
        consort: {
          name: '武则天',
          gender: 'female',
          birth: '624年',
          death: '705年',
          note: '则天皇后·690年称帝建周',
          highlightRole: 'emperor',
          displayName: '武曌',
          titleName: '则天皇帝',
        },
      },
      {
        name: '唐中宗',
        note: '神龙复辟',
        parent: '唐高宗',
        consort: { name: '韦皇后', gender: 'female', death: '710年', note: '中宗韦后', clan: '京兆韦氏' },
      },
      { name: '唐睿宗', note: '让位玄宗', parent: '唐高宗' },
      { name: '唐殇帝', note: '即位月余即废', parent: '唐中宗' },
      {
        name: '唐玄宗',
        note: '开元盛世',
        parent: '唐睿宗',
        consort: {
          name: '杨玉环',
          gender: 'female',
          birth: '719年',
          death: '756年',
          note: '杨贵妃',
          displayName: '杨贵妃',
        },
      },
      { name: '唐肃宗', note: '安史之乱中继位', parent: '唐玄宗' },
      { name: '唐代宗', note: '乱后收束', parent: '唐肃宗' },
      { name: '唐德宗', note: '中唐转折', parent: '唐代宗' },
      {
        name: '唐顺宗',
        note: '永贞革新',
        parent: '唐德宗',
        consort: { name: '庄宪皇后', gender: 'female', note: '顺宗皇后王氏' },
      },
      {
        name: '唐宪宗',
        note: '元和中兴',
        parent: '唐顺宗',
        consort: { name: '懿安皇后', gender: 'female', note: '宪宗皇后郭氏' },
      },
      {
        name: '唐穆宗',
        note: '长庆销兵',
        parent: '唐宪宗',
        consort: { name: '恭僖皇后', gender: 'female', note: '穆宗皇后王氏' },
      },
      { name: '唐敬宗', note: '少年遇弑', parent: '唐穆宗' },
      { name: '唐文宗', note: '甘露之变时期', parent: '唐穆宗' },
      { name: '唐武宗', note: '会昌灭佛', parent: '唐穆宗' },
      {
        name: '唐宣宗',
        note: '大中之治',
        parent: '唐宪宗',
        consort: { name: '元昭皇后', gender: 'female', note: '宣宗皇后晁氏' },
      },
      {
        name: '唐懿宗',
        note: '咸通衰象',
        parent: '唐宣宗',
        consort: { name: '惠安皇后', gender: 'female', note: '懿宗皇后王氏' },
      },
      { name: '唐僖宗', note: '黄巢之乱时期', parent: '唐懿宗' },
      { name: '唐昭宗', note: '晚唐乱局', parent: '唐懿宗' },
      { name: '唐哀帝', note: '唐朝末帝', parent: '唐昭宗' },
    ],
    branches: [
      {
        parent: '唐太宗',
        children: [
          { name: '李承乾', birth: '619年', death: '645年', note: '废太子·李承乾', highlightRole: 'heir' },
          '唐高宗',
        ],
      },
      {
        parent: '唐高宗',
        children: [
          { name: '李弘', birth: '652年', death: '675年', note: '孝敬皇帝·李弘', highlightRole: 'heir' },
          { name: '李贤', birth: '655年', death: '684年', note: '章怀太子·李贤', highlightRole: 'heir' },
          '唐中宗',
          '唐睿宗',
          { name: '太平公主', gender: 'female', birth: '665年', death: '713年', note: '镇国太平公主' },
        ],
      },
      {
        parent: '唐中宗',
        children: [
          { name: '李重润', birth: '682年', death: '701年', note: '懿德太子', highlightRole: 'heir' },
          '唐殇帝',
          { name: '安乐公主', gender: 'female', birth: '684年', death: '710年', note: '安乐公主·李裹儿' },
        ],
      },
      {
        parent: '唐睿宗',
        children: [{ name: '李成器', birth: '679年', death: '742年', note: '让皇帝·李宪' }, '唐玄宗'],
      },
      {
        parent: '唐玄宗',
        children: [
          { name: '李瑛', death: '737年', note: '废太子·李瑛', highlightRole: 'heir' },
          { name: '李亨', note: '即唐肃宗', displayName: '唐肃宗', highlightRole: 'heir' },
        ],
      },
    ],
  },
]

export const defaultSampleId = 'ming'

export const builtinSamples: BuiltinSampleRecord[] = [
  ...successionSampleDefinitions.map(definition => ({
    id: definition.id,
    label: definition.label,
    group: definition.group,
    publication: createSuccessionSample(definition),
  })),
  {
    id: 'ming',
    label: '明朝',
    group: '宋辽夏金元明清',
    publication: samplePublication,
  },
]

const builtinSampleIndex = new Map(builtinSamples.map(sample => [sample.id, sample]))

export function getBuiltinSampleById(id: string): BuiltinSampleRecord | undefined {
  return builtinSampleIndex.get(id)
}

export const builtinSampleGroups: BuiltinSampleGroup[] = (() => {
  const groups = new Map<string, BuiltinSampleGroup>()

  for (const sample of builtinSamples) {
    const existingGroup = groups.get(sample.group)
    if (existingGroup) {
      existingGroup.samples.push({ id: sample.id, label: sample.label })
      continue
    }

    groups.set(sample.group, {
      label: sample.group,
      samples: [{ id: sample.id, label: sample.label }],
    })
  }

  return Array.from(groups.values())
})()

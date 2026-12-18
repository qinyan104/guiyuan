import { reorderEmperorsByChronology } from '../lib/imperialChronology'
import type { ChildRelationType, Gender, Person, PublicationData } from '../types/family'
import { mingClanSample } from './mingClanSample'
import { ordinaryFamilySample } from './ordinaryFamilySample'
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
  /** 生母须有史料依据；未注明时只记录父系。 */
  mother?: string
  consort?: SuccessionSampleRelative
  additionalConsorts?: SuccessionSampleRelative[]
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
  /** 生母须有史料依据；未注明时只记录父系。 */
  mother?: string
  childRelation?: ChildRelationType
}

interface SuccessionSampleBranch {
  /** 支系父节点。可引用已声明人物，也可内联声明根节点/旁支祖先（如王朝追尊始祖）。 */
  parent: string | SuccessionSampleRelative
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
  /** 帝王继位顺序（人物 name），用于非父子相继或生成顺序与实际即位顺序不同的王朝。 */
  imperialOrder?: string[]
  branches?: SuccessionSampleBranch[]
  focusPerson?: string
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
  song: '涿郡赵氏 · 宋皇室',
  qing: '爱新觉罗氏 · 清皇室',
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
  const motherFamilyIdByParentAndMother = new Map<string, string>()
  const fatherOnlyFamilyIdByAdultId = new Map<string, string>()
  const motherNameByPersonId = new Map<string, string>()
  const childRelationByPersonId = new Map<string, ChildRelationType>()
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
    if (member.mother) motherNameByPersonId.set(personId, member.mother)
    if ('childRelation' in member && member.childRelation) childRelationByPersonId.set(personId, member.childRelation)
    const deceased = member.deceased ?? true
    const death = member.death?.trim() ? member.death : deceased ? '不详' : undefined
    people[personId] = {
      id: personId,
      name: presentation.displayName,
      gender: member.gender ?? 'male',
      birth: member.birth,
      death,
      deceased,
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

  function addConsort(parentId: string, consort: SuccessionSampleRelative): void {
    const consortId = createPerson(consort, 'consort')
    const primaryFamilyId = ensureFamily(parentId)
    const primaryFamily = families[primaryFamilyId]
    const familyId = primaryFamily.adults.length === 1 ? primaryFamilyId : `f${familyCounter++}`
    if (familyId === primaryFamilyId) {
      primaryFamily.adults.push(consortId)
    } else {
      families[familyId] = { id: familyId, adults: [parentId, consortId], children: [] }
    }
    motherFamilyIdByParentAndMother.set(`${parentId}:${consortId}`, familyId)
  }

  function familyForChild(parentId: string, childId: string): string {
    const motherName = motherNameByPersonId.get(childId)
    if (motherName) {
      const motherId = personIdByName.get(motherName)
      const familyId = motherFamilyIdByParentAndMother.get(`${parentId}:${motherId}`)
      if (!familyId) throw new Error(`未找到${people[childId].name}的生母家庭：${motherName}`)
      return familyId
    }

    const primaryFamilyId = ensureFamily(parentId)
    if (families[primaryFamilyId].adults.length === 1) return primaryFamilyId
    const existing = fatherOnlyFamilyIdByAdultId.get(parentId)
    if (existing) return existing
    const familyId = `f${familyCounter++}`
    families[familyId] = { id: familyId, adults: [parentId], children: [] }
    fatherOnlyFamilyIdByAdultId.set(parentId, familyId)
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
    ensureFamily(rulerId)

    if (ruler.consort) addConsort(rulerId, ruler.consort)
    ruler.additionalConsorts?.forEach(consort => {
      addConsort(rulerId, consort)
    })
  })

  // 先落支系子嗣、再补君主本人，保证「太子/公主在前、继位者在后」的展示顺序
  definition.branches?.forEach(branch => {
    const parentId = typeof branch.parent === 'string' ? personIdByName.get(branch.parent) : resolveChild(branch.parent)
    if (!parentId) {
      throw new Error(`未找到王朝示例父节点：${typeof branch.parent === 'string' ? branch.parent : branch.parent.name}`)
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
    children.forEach(childId => {
      const family = families[familyForChild(parentId, childId)]
      family.children.push(childId)
      const relation = childRelationByPersonId.get(childId)
      if (relation && relation !== 'biological') {
        family.childRelations = { ...family.childRelations, [childId]: relation }
      }
    })
  })

  const focusPersonId = definition.focusPerson ? personIdByName.get(definition.focusPerson) : rulerIds[0]
  const focusFamilyId = focusPersonId ? familyIdByAdultId.get(focusPersonId) : undefined
  if (!focusFamilyId) throw new Error(`未找到王朝示例入口人物：${definition.focusPerson}`)

  const orderedPeople = definition.imperialOrder
    ? reorderEmperorsByChronology(
        people,
        definition.imperialOrder.map(name => {
          const personId = personIdByName.get(name)
          if (!personId) throw new Error(`未找到帝王继位顺序人物：${name}`)
          return personId
        }),
      )
    : people

  return {
    title: definition.title ?? `${definition.label}世系示例图`,
    subtitle: definition.subtitle ?? '按关键君主串联皇统承续关系进行简化建模，便于快速预览前端排版效果。',
    info: definition.info,
    focusFamilyId,
    people: orderedPeople,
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
        '按《新唐书》《旧唐书》本纪与宗室传整理，补入高祖、太宗及中晚唐皇子、公主；生母可核实者单列家庭，未核实者仅挂父系，新增旁支不推测生卒年。敬宗卒于宝历二年十二月（公历已入827年），此处从年号纪年作826年。',
    },
    imperialOrder: [
      '唐高祖',
      '唐太宗',
      '唐高宗',
      '唐中宗',
      '唐睿宗',
      '武曌',
      '唐殇帝',
      '唐玄宗',
      '唐肃宗',
      '唐代宗',
      '唐德宗',
      '唐顺宗',
      '唐宪宗',
      '唐穆宗',
      '唐敬宗',
      '唐文宗',
      '唐武宗',
      '唐宣宗',
      '唐懿宗',
      '唐僖宗',
      '唐昭宗',
      '唐哀帝',
    ],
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
        mother: '窦皇后',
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
        mother: '长孙皇后',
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
        additionalConsorts: [{ name: '萧淑妃', gender: 'female', note: '高宗妃，李素节与宣城公主生母', clan: '萧氏' }],
      },
      {
        name: '唐中宗',
        mother: '武则天',
        note: '神龙复辟',
        parent: '唐高宗',
        consort: { name: '韦皇后', gender: 'female', death: '710年', note: '中宗韦后', clan: '京兆韦氏' },
      },
      { name: '唐睿宗', note: '让位玄宗', parent: '唐高宗', mother: '武则天' },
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
        additionalConsorts: [
          {
            name: '元献皇后杨氏',
            displayName: '元献杨氏',
            titleName: '元献皇后',
            gender: 'female',
            note: '玄宗妃，肃宗生母',
            clan: '杨氏',
          },
        ],
      },
      { name: '唐肃宗', note: '安史之乱中继位', parent: '唐玄宗', mother: '元献皇后杨氏' },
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
        mother: '懿安皇后',
        consort: { name: '恭僖皇后', gender: 'female', note: '穆宗皇后王氏' },
      },
      { name: '唐敬宗', note: '少年遇弑', parent: '唐穆宗', mother: '恭僖皇后' },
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
        parent: '唐高祖',
        children: [
          { name: '李建成', note: '隐太子·唐高祖长子', mother: '窦皇后', highlightRole: 'heir' },
          { name: '李元吉', note: '巢剌王·唐高祖四子', mother: '窦皇后' },
          { name: '平阳昭公主', gender: 'female', note: '唐高祖女，协助起兵建唐', mother: '窦皇后' },
          { name: '李玄霸', note: '卫怀王·唐高祖三子，早夭' },
          { name: '李元景', note: '荆王·唐高祖子' },
          { name: '李元昌', note: '汉王·唐高祖子' },
          { name: '李元方', note: '周王·唐高祖子' },
        ],
      },
      {
        parent: '唐太宗',
        children: [
          { name: '李承乾', birth: '619年', death: '645年', note: '废太子·李承乾', highlightRole: 'heir' },
          { name: '李泰', note: '魏王·唐太宗子', mother: '长孙皇后' },
          { name: '李恪', note: '吴王·唐太宗子' },
          { name: '李祐', note: '齐王·唐太宗子' },
          { name: '李愔', note: '蜀王·唐太宗子' },
          { name: '李福', note: '赵王·唐太宗子' },
          { name: '李贞', note: '越王·唐太宗子' },
          '唐高宗',
        ],
      },
      {
        parent: '唐高宗',
        children: [
          { name: '李素节', note: '许王·唐高宗子', mother: '萧淑妃' },
          { name: '宣城公主', gender: 'female', note: '唐高宗女，母萧淑妃', mother: '萧淑妃' },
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
          { name: '李重福', note: '谯王·唐中宗子' },
          { name: '李重俊', note: '节愍太子·唐中宗子', highlightRole: 'heir' },
          '唐殇帝',
          { name: '安乐公主', gender: 'female', birth: '684年', death: '710年', note: '安乐公主·李裹儿' },
        ],
      },
      {
        parent: '唐睿宗',
        children: [
          { name: '李成器', birth: '679年', death: '742年', note: '让皇帝·李宪' },
          { name: '李隆范', note: '岐王·唐睿宗子' },
          '唐玄宗',
        ],
      },
      {
        parent: '唐玄宗',
        children: [
          { name: '李瑛', death: '737年', note: '废太子·李瑛', highlightRole: 'heir' },
          { name: '李琰', note: '棣王·唐玄宗子' },
          { name: '李瑁', note: '寿王·唐玄宗子' },
          { name: '李璘', note: '永王·唐玄宗子' },
          { name: '李亨', note: '即唐肃宗', displayName: '唐肃宗', highlightRole: 'heir' },
        ],
      },
      { parent: '唐肃宗', children: [{ name: '李倓', note: '建宁王·唐肃宗子' }] },
      { parent: '唐宪宗', children: [{ name: '李悟', note: '绛王·唐宪宗子' }] },
      {
        parent: '唐昭宗',
        children: [
          { name: '李祤', note: '棣王·唐昭宗子' },
          { name: '李禋', note: '虔王·唐昭宗子' },
        ],
      },
    ],
  },
  {
    id: 'song',
    label: '宋朝',
    group: '宋辽夏金元明清',
    focusPerson: '赵弘殷',
    title: '宋朝帝王世系图',
    subtitle:
      '按真实父子、本生父与宗室入继关系统筹北宋九帝与南宋九帝，附主要皇子、公主与后妃；太祖、太宗两系与宋末三帝并见。',
    info: {
      description:
        '宋朝（960—1279）帝王世系谱系图，含北宋九帝与南宋九帝：以宋宣祖赵弘殷为共同祖源，兼收太祖、太宗、真宗、仁宗、英宗、神宗、哲宗、徽宗、钦宗、高宗、孝宗、光宗、宁宗、理宗、度宗诸系主要皇子与公主，用支系呈现宋英宗、宋孝宗、宋理宗入继前的本生世系，以及宋度宗以下恭帝、端宗、少帝一脉。',
      ancestralOrigin: '涿郡',
      hallName: '涿郡赵氏 · 宋皇室',
      revisionNotes:
        '按《宋史》本纪、宗室传与「宋朝君主列表」「宋朝皇帝世系图」交叉核对，生卒年取通行公历纪年；英宗、孝宗、理宗分别以本生父赵允让、赵子偁、赵希瓐挂接，以显其宗室来源（实际继位分别为仁宗、高宗、宁宗之养子/嗣君）；度宗为理宗之侄、赵与芮之子。皇子、公主择要收录：太祖早夭二子与三女、太宗九子、真宗悼献太子、仁宗三子与福康公主、英宗诸子、神宗十四子、徽宗诸子与诸帝姬、孝宗四子、宁宗九子及养子等；徽宗诸子多靖康北迁，宁宗九子皆早夭，末三帝为度宗之子。',
    },
    rulers: [
      {
        name: '宋太祖',
        note: '太祖·赵匡胤',
        birth: '927年',
        death: '976年',
        consort: {
          name: '孝章皇后',
          displayName: '宋氏',
          titleName: '孝章皇后',
          gender: 'female',
          birth: '952年',
          death: '995年',
          note: '宋太祖第三任皇后',
          clan: '宋氏',
        },
        additionalConsorts: [
          {
            name: '孝惠皇后贺氏',
            displayName: '贺氏',
            titleName: '孝惠皇后',
            gender: 'female',
            note: '太祖元配，昭庆、延庆公主生母',
            clan: '贺氏',
          },
        ],
      },
      {
        name: '宋太宗',
        note: '太宗·赵光义',
        parent: '赵弘殷',
        birth: '939年',
        death: '997年',
        consort: {
          name: '明德皇后',
          displayName: '李氏',
          titleName: '明德皇后',
          gender: 'female',
          birth: '960年',
          death: '1004年',
          note: '宋太宗第三任皇后',
          clan: '李氏',
        },
        additionalConsorts: [
          {
            name: '元德皇后李氏',
            displayName: '元德李氏',
            titleName: '元德皇后',
            gender: 'female',
            note: '太宗妃，元佐、真宗生母',
            clan: '李氏',
          },
        ],
      },
      {
        name: '宋真宗',
        mother: '元德皇后李氏',
        note: '真宗·赵恒',
        parent: '宋太宗',
        birth: '968年',
        death: '1022年',
        consort: {
          name: '章献明肃皇后',
          displayName: '刘娥',
          titleName: '章献明肃皇后',
          gender: 'female',
          birth: '969年',
          death: '1033年',
          note: '宋真宗皇后，仁宗朝垂帘听政',
          clan: '刘氏',
        },
        additionalConsorts: [
          {
            name: '章懿皇后李氏',
            displayName: '章懿李氏',
            titleName: '章懿皇后',
            gender: 'female',
            note: '真宗妃，仁宗生母',
            clan: '李氏',
          },
        ],
      },
      {
        name: '宋仁宗',
        mother: '章懿皇后李氏',
        note: '仁宗·赵祯',
        parent: '宋真宗',
        birth: '1010年',
        death: '1063年',
        consort: {
          name: '慈圣光献皇后',
          displayName: '曹氏',
          titleName: '慈圣光献皇后',
          gender: 'female',
          birth: '1016年',
          death: '1079年',
          note: '宋仁宗第二任皇后',
          clan: '曹氏',
        },
      },
      {
        name: '宋英宗',
        note: '英宗·赵曙',
        parent: '赵允让',
        birth: '1032年',
        death: '1067年',
        consort: {
          name: '宣仁圣烈皇后',
          displayName: '高滔滔',
          titleName: '宣仁圣烈皇后',
          gender: 'female',
          birth: '1032年',
          death: '1093年',
          note: '宋英宗皇后，哲宗朝太皇太后',
          clan: '高氏',
        },
      },
      {
        name: '宋神宗',
        note: '神宗·赵顼',
        parent: '宋英宗',
        birth: '1048年',
        death: '1085年',
        consort: {
          name: '钦圣献肃皇后',
          displayName: '向氏',
          titleName: '钦圣献肃皇后',
          gender: 'female',
          birth: '1046年',
          death: '1101年',
          note: '宋神宗皇后，徽宗朝皇太后',
          clan: '向氏',
        },
      },
      {
        name: '宋哲宗',
        note: '哲宗·赵煦',
        parent: '宋神宗',
        birth: '1077年',
        death: '1100年',
        consort: {
          name: '昭慈圣献皇后',
          displayName: '孟氏',
          titleName: '昭慈圣献皇后',
          gender: 'female',
          birth: '1073年',
          death: '1131年',
          note: '宋哲宗元后，南宋初垂帘听政',
          clan: '孟氏',
        },
      },
      {
        name: '宋徽宗',
        note: '徽宗·赵佶',
        parent: '宋神宗',
        birth: '1082年',
        death: '1135年',
        consort: {
          name: '显肃皇后',
          displayName: '郑氏',
          titleName: '显肃皇后',
          gender: 'female',
          birth: '1079年',
          death: '1130年',
          note: '宋徽宗第二任皇后',
          clan: '郑氏',
        },
      },
      {
        name: '宋钦宗',
        note: '钦宗·赵桓',
        parent: '宋徽宗',
        birth: '1100年',
        death: '1156年',
      },
      {
        name: '宋高宗',
        note: '高宗·赵构',
        parent: '宋徽宗',
        birth: '1107年',
        death: '1187年',
        consort: {
          name: '宪圣慈烈皇后',
          displayName: '吴氏',
          titleName: '宪圣慈烈皇后',
          gender: 'female',
          birth: '1115年',
          death: '1197年',
          note: '宋高宗第二任皇后，光宗朝太皇太后',
          clan: '吴氏',
        },
      },
      {
        name: '宋孝宗',
        note: '孝宗·赵昚',
        parent: '赵子偁',
        birth: '1127年',
        death: '1194年',
        consort: {
          name: '成穆皇后',
          displayName: '郭氏',
          titleName: '成穆皇后',
          gender: 'female',
          birth: '1126年',
          death: '1156年',
          note: '宋孝宗元配，光宗生母',
          clan: '郭氏',
        },
      },
      {
        name: '宋光宗',
        note: '光宗·赵惇',
        parent: '宋孝宗',
        mother: '成穆皇后',
        birth: '1147年',
        death: '1200年',
        consort: {
          name: '慈懿皇后',
          displayName: '李凤娘',
          titleName: '慈懿皇后',
          gender: 'female',
          birth: '1144年',
          death: '1200年',
          note: '宋光宗皇后',
          clan: '李氏',
        },
      },
      {
        name: '宋宁宗',
        note: '宁宗·赵扩',
        parent: '宋光宗',
        birth: '1168年',
        death: '1224年',
        consort: {
          name: '恭圣仁烈皇后',
          displayName: '杨桂枝',
          titleName: '恭圣仁烈皇后',
          gender: 'female',
          birth: '1162年',
          death: '1233年',
          note: '宋宁宗皇后，理宗朝皇太后',
          clan: '杨氏',
        },
      },
      {
        name: '宋理宗',
        note: '理宗·赵昀',
        parent: '赵希瓐',
        birth: '1205年',
        death: '1264年',
        consort: {
          name: '寿和圣福皇后',
          displayName: '谢道清',
          titleName: '寿和圣福皇后',
          gender: 'female',
          birth: '1210年',
          death: '1283年',
          note: '宋理宗皇后，恭帝朝太皇太后',
          clan: '谢氏',
        },
      },
      {
        name: '宋度宗',
        note: '度宗·赵禥',
        parent: '赵与芮',
        birth: '1240年',
        death: '1274年',
        consort: {
          name: '全皇后',
          displayName: '全氏',
          titleName: '全皇后',
          gender: 'female',
          birth: '1241年',
          death: '1309年',
          note: '宋度宗元后，恭帝生母',
          clan: '全氏',
        },
      },
      {
        name: '宋恭帝',
        note: '恭帝·赵㬎',
        parent: '宋度宗',
        birth: '1271年',
        death: '1323年',
      },
      {
        name: '宋端宗',
        note: '端宗·赵昰',
        parent: '宋度宗',
        birth: '1269年',
        death: '1278年',
      },
      {
        name: '宋少帝',
        note: '少帝·赵昺',
        parent: '宋度宗',
        birth: '1272年',
        death: '1279年',
      },
    ],
    branches: [
      {
        parent: { name: '宋宣祖', note: '宣祖·赵弘殷', birth: '899年', death: '956年' },
        children: ['宋太祖', '宋太宗'],
      },
      {
        parent: '宋太祖',
        children: [
          { name: '赵德秀', note: '滕王·赵德秀，太祖长子，早夭，徽宗时追封' },
          { name: '赵德昭', birth: '951年', death: '979年', note: '燕懿王·赵德昭' },
          { name: '赵德林', note: '舒王·赵德林，太祖三子，早夭，徽宗时追封' },
          { name: '赵德芳', birth: '959年', death: '981年', note: '秦康惠王·赵德芳' },
          {
            name: '昭庆公主',
            displayName: '昭庆公主',
            titleName: '魏国公主',
            gender: 'female',
            mother: '孝惠皇后贺氏',
            note: '魏国大长公主，太祖长女，母贺皇后，嫁王承衍',
          },
          {
            name: '延庆公主',
            displayName: '延庆公主',
            titleName: '鲁国公主',
            gender: 'female',
            mother: '孝惠皇后贺氏',
            note: '鲁国大长公主，太祖女，母贺皇后，嫁石保吉',
          },
          {
            name: '永庆公主',
            displayName: '永庆公主',
            titleName: '陈国公主',
            gender: 'female',
            note: '陈国大长公主，太祖女，嫁魏咸信',
          },
        ],
      },
      {
        parent: '宋太宗',
        children: [
          {
            name: '赵元佐',
            birth: '965年',
            death: '1027年',
            mother: '元德皇后李氏',
            note: '汉恭宪王·赵元佐，太宗长子，母元德皇后',
          },
          { name: '赵元僖', birth: '966年', death: '992年', note: '许王·赵元僖，太宗次子，追赠太子' },
          '宋真宗',
          { name: '赵元份', birth: '969年', death: '1005年', note: '商恭靖王·赵元份' },
          { name: '赵元杰', birth: '972年', death: '1003年', note: '越文惠王·赵元杰，太宗五子' },
          { name: '赵元偓', birth: '976年', death: '1017年', note: '邓恭懿王·赵元偓，太宗六子' },
          { name: '赵元偁', birth: '981年', death: '1014年', note: '楚恭惠王·赵元偁，太宗七子' },
          { name: '赵元俨', birth: '986年', death: '1044年', note: '周恭肃王·赵元俨，太宗八子，民间称八贤王' },
          { name: '赵元亿', note: '崇王·赵元亿，太宗九子，早亡' },
        ],
      },
      {
        parent: '宋真宗',
        children: [{ name: '赵祐', birth: '995年', death: '1003年', note: '悼献太子·赵祐，真宗次子，母章穆皇后' }],
      },
      {
        parent: '宋仁宗',
        children: [
          { name: '赵昉', birth: '1037年', death: '1037年', note: '杨王·赵昉，仁宗长子，母俞德妃，出生当日夭折' },
          { name: '赵昕', note: '雍王·赵昕，仁宗次子，早夭' },
          { name: '赵曦', note: '荆王·赵曦，仁宗三子，早夭' },
          {
            name: '福康公主',
            displayName: '福康公主',
            titleName: '兖国公主',
            gender: 'female',
            birth: '1038年',
            death: '1070年',
            note: '仁宗长女，母苗贵妃，嫁李玮，追封庄孝明懿大长帝姬',
          },
        ],
      },
      {
        parent: '宋英宗',
        children: [
          '宋神宗',
          { name: '赵颢', birth: '1050年', death: '1096年', note: '吴荣王·赵颢，英宗次子，母高皇后' },
          { name: '赵颜', note: '润王·赵颜，英宗三子，早逝无子' },
          { name: '赵頵', birth: '1056年', death: '1088年', note: '益端献王·赵頵，英宗四子，母高皇后' },
        ],
      },
      {
        parent: '宋神宗',
        children: [
          { name: '赵佾', note: '成王·赵佾，神宗长子，早殇' },
          { name: '赵仅', birth: '1071年', death: '1071年', note: '惠王·赵仅，神宗次子，生二日而夭' },
          { name: '赵俊', note: '唐哀献王·赵俊，神宗三子，早殇' },
          { name: '赵伸', note: '褒王·赵伸，神宗四子，早殇' },
          { name: '赵僩', birth: '1074年', death: '1075年', note: '冀冲孝王·赵僩，神宗五子' },
          '宋哲宗',
          { name: '赵价', birth: '1077年', death: '1078年', note: '豫悼惠王·赵价，神宗七子' },
          { name: '赵倜', note: '徐冲惠王·赵倜，神宗八子，早殇' },
          { name: '赵佖', birth: '1082年', death: '1106年', note: '吴荣穆王·赵佖，神宗九子' },
          { name: '赵伟', note: '仪王·赵伟，神宗十子，早殇' },
          '宋徽宗',
          { name: '赵俣', birth: '1083年', death: '1127年', note: '燕王·赵俣，神宗十二子，母林贤妃' },
          {
            name: '赵似',
            birth: '1083年',
            death: '1106年',
            note: '楚荣宪王·赵似，神宗十三子，母钦成皇后',
          },
          { name: '赵偲', birth: '1085年', death: '1129年', note: '越王·赵偲，神宗十四子，母林贤妃' },
        ],
      },
      {
        parent: '宋哲宗',
        children: [{ name: '赵茂', note: '越王·赵茂，哲宗独子，昭怀皇后所生，三月夭折' }],
      },
      {
        parent: '宋徽宗',
        children: [
          '宋钦宗',
          { name: '赵柽', birth: '1101年', death: '1101年', note: '兖王·赵柽，徽宗次子，生二日而夭' },
          { name: '赵楷', birth: '1101年', death: '1130年', note: '郓王·赵楷，徽宗第三子' },
          { name: '赵枢', birth: '1103年', death: '1130年', note: '肃王·赵枢，徽宗第五子' },
          { name: '赵杞', birth: '1104年', note: '景王·赵杞，徽宗第六子，靖康北迁' },
          { name: '赵栩', birth: '1106年', note: '济王·赵栩，徽宗第七子' },
          { name: '赵棫', note: '益王·赵棫，徽宗第八子，靖康北迁' },
          '宋高宗',
          { name: '赵模', note: '祁王·赵模，徽宗子，靖康北迁' },
          { name: '赵植', birth: '1108年', death: '1148年', note: '莘王·赵植，徽宗第十二子' },
          { name: '赵棣', note: '徐王·赵棣，徽宗子，靖康北迁' },
          { name: '赵㮙', note: '沂王·赵㮙，徽宗子，靖康北迁' },
          { name: '赵栻', birth: '1111年', death: '1128年', note: '和王·赵栻，徽宗第十七子' },
          { name: '赵榛', birth: '1111年', note: '信王·赵榛，徽宗第十八子，靖康后起兵五马山' },
          {
            name: '嘉德帝姬',
            displayName: '赵玉盘',
            titleName: '嘉德帝姬',
            gender: 'female',
            mother: '显肃皇后',
            birth: '1100年',
            death: '1140年',
            note: '徽宗长女，母显肃皇后郑氏，靖康北迁',
          },
          {
            name: '茂德帝姬',
            displayName: '赵福金',
            titleName: '茂德帝姬',
            gender: 'female',
            birth: '1106年',
            death: '1128年',
            note: '徽宗第五女，母明达皇后刘氏，嫁蔡鞗，靖康北迁',
          },
          {
            name: '顺德帝姬',
            displayName: '赵缨络',
            titleName: '顺德帝姬',
            gender: 'female',
            birth: '1111年',
            note: '徽宗女，母懿肃贵妃王氏，靖康北迁',
          },
          {
            name: '柔福帝姬',
            displayName: '赵多富',
            titleName: '柔福帝姬',
            gender: 'female',
            birth: '1111年',
            note: '徽宗女，母懿肃贵妃王氏，靖康北迁，后有归宋真伪之讼',
          },
          {
            name: '荣德帝姬',
            displayName: '赵金奴',
            titleName: '荣德帝姬',
            gender: 'female',
            birth: '1101年',
            note: '徽宗女，母显恭皇后王氏，靖康北迁',
          },
          {
            name: '保福帝姬',
            displayName: '赵仙郎',
            titleName: '保福帝姬',
            gender: 'female',
            birth: '1112年',
            death: '1127年',
            note: '徽宗第二十三女，母韩修容，靖康北迁途中卒',
          },
        ],
      },
      {
        parent: '宋钦宗',
        children: [{ name: '赵谌', displayName: '赵谌', titleName: '皇太子', note: '钦宗长子，靖康之变北迁' }],
      },
      {
        parent: '宋高宗',
        children: [
          {
            name: '赵旉',
            displayName: '赵旉',
            titleName: '元懿太子',
            birth: '1127年',
            death: '1129年',
            note: '高宗独子，母潘贤妃，三岁早夭',
          },
        ],
      },
      {
        parent: '宋孝宗',
        children: [
          {
            name: '赵愭',
            birth: '1144年',
            death: '1167年',
            mother: '成穆皇后',
            note: '庄文太子·赵愭，孝宗嫡长子，母成穆皇后',
          },
          { name: '赵恺', birth: '1146年', death: '1180年', note: '魏惠宪王·赵恺，孝宗次子' },
          '宋光宗',
          { name: '赵恪', note: '邵悼肃王·赵恪，孝宗第四子，早夭' },
        ],
      },
      {
        parent: '宋光宗',
        children: [
          { name: '赵梃', displayName: '赵梃', titleName: '光宗长子', note: '光宗长子，保宁军节度使，早夭' },
          '宋宁宗',
        ],
      },
      {
        parent: '宋宁宗',
        children: [
          { name: '赵埈', displayName: '赵埈', titleName: '宁宗子', note: '宁宗长子，早夭' },
          { name: '赵坦', displayName: '赵坦', titleName: '宁宗子', note: '宁宗子，早夭' },
          { name: '赵增', displayName: '赵增', titleName: '郢王', note: '宁宗子，早夭，追封郢王' },
          { name: '赵觌', displayName: '赵觌', titleName: '安定郡王', note: '宁宗子，早夭，封安定郡王' },
          { name: '赵埛', displayName: '赵埛', titleName: '宁宗子', note: '宁宗子，早夭' },
          { name: '赵圻', displayName: '赵圻', titleName: '宁宗子', note: '宁宗子，早夭' },
          { name: '赵墌', displayName: '赵墌', titleName: '申王', note: '宁宗子，早夭，追封申王，谥冲懿' },
          { name: '赵垍', displayName: '赵垍', titleName: '肃王', note: '宁宗子，早夭，追封肃王' },
          { name: '赵坁', displayName: '赵坁', titleName: '宁宗子', note: '宁宗子，早夭' },
          {
            name: '赵询',
            displayName: '赵询',
            titleName: '景献太子',
            childRelation: 'adoptive',
            note: '宁宗养子，景献太子',
          },
          {
            name: '赵竑',
            displayName: '赵竑',
            titleName: '济国公',
            childRelation: 'adoptive',
            note: '宁宗养子，济国公，后废',
          },
        ],
      },
      {
        parent: '宋理宗',
        children: [
          { name: '赵缉', note: '永王·赵缉，理宗子，早殇' },
          { name: '赵绎', note: '昭王·赵绎，理宗子，早殇' },
        ],
      },
      {
        parent: '宋度宗',
        children: [
          { name: '赵焯', displayName: '赵焯', titleName: '度宗子', note: '度宗子，出生三月而夭' },
          { name: '赵舒', displayName: '赵舒', titleName: '度宗子', note: '度宗子，出生不久而夭' },
          { name: '赵宪', displayName: '赵宪', titleName: '度宗子', note: '度宗子，两岁而夭' },
          { name: '赵锽', displayName: '赵锽', titleName: '度宗子', note: '度宗子，出生未满月而夭' },
          '宋恭帝',
          '宋端宗',
          '宋少帝',
        ],
      },
      {
        parent: '赵元份',
        children: [{ name: '赵允让', birth: '995年', death: '1060年', note: '濮安懿王·赵允让' }],
      },
      {
        parent: '赵德芳',
        children: [{ name: '赵惟宪', birth: '979年', death: '1016年', note: '英国公·赵惟宪' }],
      },
      {
        parent: '赵惟宪',
        children: [{ name: '赵从郁', birth: '1016年', death: '1048年', note: '新兴侯·赵从郁' }],
      },
      {
        parent: '赵从郁',
        children: [{ name: '赵世将', birth: '1048年', death: '1080年', note: '赠福国公·赵世将' }],
      },
      {
        parent: '赵世将',
        children: [{ name: '赵令譮', birth: '1080年', death: '1112年', note: '庆国公·赵令譮' }],
      },
      {
        parent: '赵令譮',
        children: [{ name: '赵子偁', birth: '1112年', death: '1143年', note: '秀安僖王·赵子偁' }],
      },
      {
        parent: '赵德昭',
        children: [{ name: '赵惟吉', birth: '966年', death: '1010年', note: '冀康孝王·赵惟吉' }],
      },
      {
        parent: '赵惟吉',
        children: [{ name: '赵守度', birth: '1010年', death: '1038年', note: '庐江侯·赵守度' }],
      },
      {
        parent: '赵守度',
        children: [{ name: '赵世括', birth: '1038年', death: '1056年', note: '嘉国公·赵世括' }],
      },
      {
        parent: '赵世括',
        children: [{ name: '赵令稼', birth: '1056年', death: '1094年', note: '房国公·赵令稼' }],
      },
      {
        parent: '赵令稼',
        children: [{ name: '赵子奭', birth: '1094年', death: '1122年', note: '周元肃王·赵子奭' }],
      },
      {
        parent: '赵子奭',
        children: [{ name: '赵伯旿', birth: '1122年', death: '1150年', note: '楚孝节王·赵伯旿' }],
      },
      {
        parent: '赵伯旿',
        children: [{ name: '赵师意', birth: '1150年', death: '1178年', note: '吴宣献王·赵师意' }],
      },
      {
        parent: '赵师意',
        children: [{ name: '赵希瓐', birth: '1178年', death: '1212年', note: '嗣荣文恭王·赵希瓐' }],
      },
      {
        parent: '赵希瓐',
        children: ['宋理宗', { name: '赵与芮', birth: '1208年', death: '1287年', note: '嗣荣王·赵与芮' }],
      },
    ],
  },
  {
    id: 'qing',
    label: '清朝',
    group: '宋辽夏金元明清',
    title: '清朝帝王世系图',
    subtitle: '按真实父子关系与醇亲王一系入继挂接太祖至宣统十二位皇帝；顺治至宣统以通行年号立卡，并附庙号与本名。',
    info: {
      description:
        '清朝（1636—1912）帝王世系谱系图，涵盖太祖努尔哈赤至宣统帝溥仪十二位皇帝，含天命年间后金大汗时期；光绪帝由醇亲王奕譞之子入继，宣统帝为奕譞之孙，以支系挂接呈现晚清帝系承继。',
      ancestralOrigin: '辽东赫图阿拉',
      hallName: '爱新觉罗氏 · 清皇室',
      revisionNotes:
        '按《清史稿》本纪、宗室传整理，生卒年取通行公历纪年；增补太祖、康熙、乾隆等诸皇子及醇亲王支系，生母可核实者单列家庭，未核实者仅挂父系。太祖以天命年间后金大汗身份计入十二帝；载湉、溥仪以本生父亲一系呈现晚清入继背景，1912年退位诏书颁布后清朝终结。',
    },
    rulers: [
      {
        name: '清太祖',
        note: '太祖·努尔哈赤',
        birth: '1559年',
        death: '1626年',
        consort: {
          name: '孝慈高皇后',
          displayName: '孟古哲哲',
          titleName: '孝慈高皇后',
          gender: 'female',
          birth: '1575年',
          death: '1603年',
          note: '叶赫那拉氏，皇太极生母，追尊皇后',
          clan: '叶赫那拉氏',
        },
        additionalConsorts: [{ name: '阿巴亥', gender: 'female', note: '大妃，多尔衮、多铎生母', clan: '乌拉那拉氏' }],
      },
      {
        name: '清太宗',
        mother: '孝慈高皇后',
        note: '太宗·皇太极',
        parent: '清太祖',
        birth: '1592年',
        death: '1643年',
        consort: {
          name: '孝端文皇后',
          displayName: '哲哲',
          titleName: '孝端文皇后',
          gender: 'female',
          birth: '1600年',
          death: '1649年',
          note: '博尔济吉特氏，皇太极中宫皇后',
          clan: '博尔济吉特氏',
        },
        additionalConsorts: [
          {
            name: '孝庄文皇后布木布泰',
            displayName: '布木布泰',
            titleName: '孝庄文皇后',
            gender: 'female',
            note: '皇太极妃，顺治生母',
            clan: '博尔济吉特氏',
          },
        ],
      },
      {
        name: '清世祖',
        mother: '孝庄文皇后布木布泰',
        note: '世祖·福临',
        parent: '清太宗',
        displayName: '顺治',
        titleName: '清世祖福临',
        birth: '1638年',
        death: '1661年',
        consort: {
          name: '孝康章皇后',
          displayName: '佟佳氏',
          titleName: '孝康章皇后',
          gender: 'female',
          birth: '1640年',
          death: '1663年',
          note: '顺治妃，康熙生母，追尊皇后',
          clan: '佟佳氏',
        },
      },
      {
        name: '清圣祖',
        note: '圣祖·玄烨',
        parent: '清世祖',
        displayName: '康熙',
        titleName: '清圣祖玄烨',
        mother: '孝康章皇后',
        birth: '1654年',
        death: '1722年',
        consort: {
          name: '孝诚仁皇后',
          displayName: '赫舍里氏',
          titleName: '孝诚仁皇后',
          gender: 'female',
          birth: '1654年',
          death: '1674年',
          note: '康熙元后，胤礽生母',
          clan: '赫舍里氏',
        },
        additionalConsorts: [
          {
            name: '孝恭仁皇后乌雅氏',
            displayName: '乌雅氏',
            titleName: '孝恭仁皇后',
            gender: 'female',
            note: '康熙妃，雍正、胤禵生母',
            clan: '乌雅氏',
          },
        ],
      },
      {
        name: '清世宗',
        mother: '孝恭仁皇后乌雅氏',
        note: '世宗·胤禛',
        parent: '清圣祖',
        displayName: '雍正',
        titleName: '清世宗胤禛',
        birth: '1678年',
        death: '1735年',
        consort: {
          name: '孝敬宪皇后',
          displayName: '乌拉那拉氏',
          titleName: '孝敬宪皇后',
          gender: 'female',
          birth: '1681年',
          death: '1731年',
          note: '雍正元后',
          clan: '乌拉那拉氏',
        },
        additionalConsorts: [
          {
            name: '孝圣宪皇后钮祜禄氏',
            displayName: '钮祜禄氏',
            titleName: '孝圣宪皇后',
            gender: 'female',
            note: '雍正妃，乾隆生母',
            clan: '钮祜禄氏',
          },
        ],
      },
      {
        name: '清高宗',
        mother: '孝圣宪皇后钮祜禄氏',
        note: '高宗·弘历',
        parent: '清世宗',
        displayName: '乾隆',
        titleName: '清高宗弘历',
        birth: '1711年',
        death: '1799年',
        consort: {
          name: '孝贤纯皇后',
          displayName: '富察氏',
          titleName: '孝贤纯皇后',
          gender: 'female',
          birth: '1712年',
          death: '1748年',
          note: '乾隆元后',
          clan: '富察氏',
        },
        additionalConsorts: [
          {
            name: '孝仪纯皇后魏佳氏',
            displayName: '魏佳氏',
            titleName: '孝仪纯皇后',
            gender: 'female',
            note: '乾隆妃，嘉庆生母',
            clan: '魏佳氏',
          },
        ],
      },
      {
        name: '清仁宗',
        mother: '孝仪纯皇后魏佳氏',
        note: '仁宗·颙琰',
        parent: '清高宗',
        displayName: '嘉庆',
        titleName: '清仁宗颙琰',
        birth: '1760年',
        death: '1820年',
        consort: {
          name: '孝淑睿皇后',
          displayName: '喜塔腊氏',
          titleName: '孝淑睿皇后',
          gender: 'female',
          birth: '1760年',
          death: '1797年',
          note: '嘉庆元后，道光生母',
          clan: '喜塔腊氏',
        },
      },
      {
        name: '清宣宗',
        note: '宣宗·旻宁',
        parent: '清仁宗',
        displayName: '道光',
        titleName: '清宣宗旻宁',
        mother: '孝淑睿皇后',
        birth: '1782年',
        death: '1850年',
        consort: {
          name: '孝全成皇后',
          displayName: '钮祜禄氏',
          titleName: '孝全成皇后',
          gender: 'female',
          birth: '1808年',
          death: '1840年',
          note: '道光皇后，咸丰生母',
          clan: '钮祜禄氏',
        },
      },
      {
        name: '清文宗',
        note: '文宗·奕詝',
        parent: '清宣宗',
        displayName: '咸丰',
        titleName: '清文宗奕詝',
        mother: '孝全成皇后',
        birth: '1831年',
        death: '1861年',
        consort: {
          name: '孝钦显皇后',
          displayName: '慈禧',
          titleName: '孝钦显皇后',
          gender: 'female',
          birth: '1835年',
          death: '1908年',
          note: '叶赫那拉氏，咸丰懿贵妃，同治生母',
          clan: '叶赫那拉氏',
        },
      },
      {
        name: '清穆宗',
        note: '穆宗·载淳',
        parent: '清文宗',
        displayName: '同治',
        titleName: '清穆宗载淳',
        mother: '孝钦显皇后',
        birth: '1856年',
        death: '1875年',
        consort: {
          name: '孝哲毅皇后',
          displayName: '阿鲁特氏',
          titleName: '孝哲毅皇后',
          gender: 'female',
          birth: '1854年',
          death: '1875年',
          note: '同治皇后',
          clan: '阿鲁特氏',
        },
      },
      {
        name: '清德宗',
        note: '德宗·载湉',
        parent: '奕譞',
        displayName: '光绪',
        titleName: '清德宗载湉',
        birth: '1871年',
        death: '1908年',
        consort: {
          name: '孝定景皇后',
          displayName: '叶赫那拉氏',
          titleName: '孝定景皇后',
          gender: 'female',
          birth: '1868年',
          death: '1913年',
          note: '光绪皇后，隆裕太后',
          clan: '叶赫那拉氏',
        },
      },
      {
        name: '宣统帝',
        note: '宣统帝·溥仪',
        parent: '载沣',
        displayName: '宣统',
        titleName: '宣统帝溥仪',
        birth: '1906年',
        death: '1967年',
        consort: {
          name: '婉容',
          displayName: '婉容',
          titleName: '逊清皇后',
          gender: 'female',
          birth: '1906年',
          death: '1946年',
          note: '郭布罗氏，逊清皇后',
          clan: '郭布罗氏',
        },
      },
    ],
    branches: [
      {
        parent: '清太祖',
        children: [
          { name: '褚英', note: '广略贝勒·太祖长子' },
          { name: '代善', note: '礼烈亲王·太祖子' },
          { name: '莽古尔泰', note: '太祖子' },
          { name: '多尔衮', note: '睿忠亲王·太祖子', mother: '阿巴亥' },
          { name: '多铎', note: '豫通亲王·太祖子', mother: '阿巴亥' },
        ],
      },
      {
        parent: '清太宗',
        children: [
          { name: '豪格', note: '肃武亲王·太宗长子' },
          { name: '博穆博果尔', note: '襄昭亲王·太宗子' },
        ],
      },
      {
        parent: '清世祖',
        children: [
          { name: '福全', note: '裕宪亲王·顺治子' },
          { name: '常宁', note: '恭亲王·顺治子' },
        ],
      },
      {
        parent: '清圣祖',
        children: [
          { name: '胤禔', note: '康熙长子' },
          { name: '胤礽', note: '康熙太子', mother: '孝诚仁皇后', highlightRole: 'heir' },
          { name: '胤祉', note: '诚隐郡王·康熙子' },
          { name: '胤禩', note: '廉亲王·康熙子' },
          { name: '胤祥', note: '怡贤亲王·康熙子' },
          { name: '胤禵', note: '恂勤郡王·康熙子', mother: '孝恭仁皇后乌雅氏' },
        ],
      },
      {
        parent: '清世宗',
        children: [
          { name: '弘时', note: '雍正子' },
          { name: '弘昼', note: '和恭亲王·雍正子' },
          { name: '弘曕', note: '果恭郡王·雍正子' },
        ],
      },
      {
        parent: '清高宗',
        children: [
          { name: '永璜', note: '定安亲王·乾隆长子' },
          { name: '永琏', note: '端慧太子·乾隆子', mother: '孝贤纯皇后', highlightRole: 'heir' },
          { name: '永琪', note: '荣纯亲王·乾隆子' },
          { name: '永瑢', note: '质庄亲王·乾隆子' },
          { name: '永璂', note: '乾隆子' },
          { name: '永璘', note: '庆僖亲王·乾隆子', mother: '孝仪纯皇后魏佳氏' },
        ],
      },
      {
        parent: '清仁宗',
        children: [
          { name: '绵恺', note: '惇恪亲王·嘉庆子' },
          { name: '绵忻', note: '瑞怀亲王·嘉庆子' },
          { name: '绵愉', note: '惠端亲王·嘉庆子' },
        ],
      },
      {
        parent: '清宣宗',
        children: [
          { name: '奕譞', birth: '1840年', death: '1891年', note: '醇贤亲王·奕譞' },
          { name: '奕訢', note: '恭忠亲王·道光子' },
          { name: '奕誴', note: '惇勤亲王·道光子' },
        ],
      },
      {
        parent: '奕譞',
        children: [{ name: '载沣', birth: '1883年', death: '1951年', note: '醇亲王·载沣·监国摄政王' }],
      },
      { parent: '载沣', children: [{ name: '溥杰', note: '宣统帝溥仪之弟' }] },
    ],
  },
]

export const defaultSampleId = 'ming'

const successionSampleDefinitionsById = new Map(
  successionSampleDefinitions.map(definition => [definition.id, definition]),
)

function createSuccessionSampleById(id: string): BuiltinSampleRecord {
  const definition = successionSampleDefinitionsById.get(id)
  if (!definition) {
    throw new Error(`未找到王朝范本定义：${id}`)
  }
  return {
    id: definition.id,
    label: definition.label,
    group: definition.group,
    publication: createSuccessionSample(definition),
  }
}

export const builtinSamples: BuiltinSampleRecord[] = [
  { id: 'ordinary', label: '普通家庭', group: '普通家庭', publication: ordinaryFamilySample },
  createSuccessionSampleById('tang'),
  createSuccessionSampleById('song'),
  {
    id: 'ming',
    label: '明朝',
    group: '宋辽夏金元明清',
    publication: samplePublication,
  },
  {
    id: 'ming-clan',
    label: '明代藩王',
    group: '宋辽夏金元明清',
    publication: mingClanSample,
  },
  createSuccessionSampleById('qing'),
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

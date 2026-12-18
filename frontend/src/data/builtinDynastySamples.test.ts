import { describe, expect, it } from 'vitest'
import { buildPublicationBookModel } from '../features/book-editor/bookModel'
import { layoutPublication } from '../lib/layout'
import { builtinSamples } from './builtinDynastySamples'
import { defaultSettings } from './sampleFamily'

function indexSample(publicationId: string) {
  const publication = builtinSamples.find(sample => sample.id === publicationId)?.publication
  if (!publication) {
    throw new Error(`未找到内置范本：${publicationId}`)
  }

  const parentIds = new Map<string, string[]>()
  for (const family of Object.values(publication.families)) {
    for (const childId of family.children) {
      parentIds.set(childId, [...(parentIds.get(childId) ?? []), ...family.adults])
    }
  }

  const idByName = new Map<string, string>()
  const people = publication.people
  for (const person of Object.values(people)) {
    idByName.set(person.titleName ?? person.name, person.id)
    idByName.set(person.name, person.id)
  }

  function parentsOf(name: string): string[] {
    const personId = idByName.get(name)
    if (!personId) {
      throw new Error(`未找到人物：${name}`)
    }
    return (parentIds.get(personId) ?? []).map(pid => people[pid]?.titleName ?? people[pid]?.name ?? pid)
  }

  return { publication, parentsOf }
}

describe('内置王朝范本', () => {
  it('唐朝按真实父子关系挂接，兄弟相继与叔侄继位不串辈', () => {
    const { parentsOf } = indexSample('tang')

    const patriarchs: Array<[string, string]> = [
      ['唐太宗', '唐高祖'],
      ['唐高宗', '唐太宗'],
      ['唐中宗', '唐高宗'],
      ['唐睿宗', '唐高宗'],
      ['唐殇帝', '唐中宗'],
      ['唐玄宗', '唐睿宗'],
      ['唐肃宗', '唐玄宗'],
      ['唐顺宗', '唐德宗'],
      ['唐穆宗', '唐宪宗'],
      ['唐敬宗', '唐穆宗'],
      ['唐文宗', '唐穆宗'],
      ['唐武宗', '唐穆宗'],
      ['唐宣宗', '唐宪宗'],
      ['唐懿宗', '唐宣宗'],
      ['唐僖宗', '唐懿宗'],
      ['唐昭宗', '唐懿宗'],
      ['唐哀帝', '唐昭宗'],
    ]

    for (const [child, father] of patriarchs) {
      expect(parentsOf(child)[0], `${child} 的父系应为 ${father}`).toBe(father)
    }
  })

  it('唐朝与明朝内置范本的帝王顺序即继位先后', () => {
    const emperorNames = (publicationId: string) =>
      Object.values(indexSample(publicationId).publication.people)
        .filter(person => person.highlightRole === 'emperor')
        .map(person => person.titleName ?? person.name)

    expect(emperorNames('tang')).toEqual([
      '唐高祖',
      '唐太宗',
      '唐高宗',
      '唐中宗',
      '唐睿宗',
      '则天皇帝',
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
    ])
    expect(emperorNames('ming')).toEqual([
      '朱元璋',
      '朱允炆',
      '朱棣',
      '朱高炽',
      '朱瞻基',
      '朱祁镇',
      '朱祁钰',
      '朱见深',
      '朱祐樘',
      '朱厚照',
      '朱厚熜',
      '朱载垕',
      '朱翊钧',
      '朱常洛',
      '朱由校',
      '朱由检',
      '朱由崧',
      '朱聿键',
      '朱聿鐭',
      '朱由榔',
    ])
  })

  it('唐朝范本的人物引用完整，外姓后妃不套用皇族郡望', () => {
    const { publication } = indexSample('tang')

    for (const family of Object.values(publication.families)) {
      for (const personId of [...family.adults, ...family.children]) {
        expect(publication.people[personId], `家庭 ${family.id} 引用了不存在的人物 ${personId}`).toBeTruthy()
      }
    }

    const empressWu = Object.values(publication.people).find(person => person.name === '武曌')
    expect(empressWu?.clan).toBeUndefined()

    const princess = Object.values(publication.people).find(person => person.name.includes('太平公主'))
    expect(princess?.clan).toContain('陇西李氏')
  })

  it('明朝包含十六帝与南明四帝，隆武、绍武归属唐藩世系', () => {
    const { publication, parentsOf } = indexSample('ming')

    const tangLine: Array<[string, string]> = [
      ['朱琼炟', '朱桱'],
      ['朱芝址', '朱琼炟'],
      ['朱弥钳', '朱芝址'],
      ['朱宇温', '朱弥钳'],
      ['朱宙栐', '朱宇温'],
      ['朱硕熿', '朱宙栐'],
      ['朱器墭', '朱硕熿'],
      ['朱聿键', '朱器墭'],
      ['朱聿鐭', '朱器墭'],
    ]

    expect(parentsOf('朱桱')).toEqual(['朱元璋', '李贤妃'])
    for (const [child, father] of tangLine) {
      expect(parentsOf(child)[0], `${child} 的父系应为 ${father}`).toBe(father)
    }

    const southernMing = Object.values(publication.people).filter(person => person.note?.includes('南明'))
    expect(southernMing.map(person => person.name).sort()).toEqual(['朱由崧', '朱由榔', '朱聿键', '朱聿鐭'].sort())
  })

  it('瑞王、桂端王的生卒年与藩王列表一致', () => {
    const { publication } = indexSample('ming')

    const findPerson = (name: string) => Object.values(publication.people).find(person => person.name === name)

    expect(findPerson('朱常浩')).toMatchObject({ birth: '1590年', death: '1644年' })
    expect(findPerson('朱常瀛')).toMatchObject({ birth: '1597年', death: '1645年' })
  })

  it('清朝按真实父子与醇亲王入继关系挂接十二帝', () => {
    const { publication, parentsOf } = indexSample('qing')

    const imperialLine: Array<[string, string]> = [
      ['皇太极', '清太祖'],
      ['顺治', '清太宗'],
      ['康熙', '清世祖福临'],
      ['雍正', '清圣祖玄烨'],
      ['乾隆', '清世宗胤禛'],
      ['嘉庆', '清高宗弘历'],
      ['道光', '清仁宗颙琰'],
      ['咸丰', '清宣宗旻宁'],
      ['同治', '清文宗奕詝'],
      ['光绪', '醇贤亲王'],
      ['宣统', '醇亲王'],
    ]

    for (const [child, father] of imperialLine) {
      expect(parentsOf(child)[0], `${child} 的父系应为 ${father}`).toBe(father)
    }

    expect(parentsOf('奕譞')[0]).toBe('清宣宗旻宁')
    expect(parentsOf('载沣')[0]).toBe('醇贤亲王')

    const emperors = Object.values(publication.people)
      .filter(person => person.highlightRole === 'emperor')
      .map(person => person.name)
    expect(emperors).toEqual([
      '努尔哈赤',
      '皇太极',
      '顺治',
      '康熙',
      '雍正',
      '乾隆',
      '嘉庆',
      '道光',
      '咸丰',
      '同治',
      '光绪',
      '宣统',
    ])
  })

  it('清朝后妃不套用皇族郡望，关键人物称谓、生卒与人物引用完整', () => {
    const { publication } = indexSample('qing')
    const people = Object.values(publication.people)
    const findPerson = (name: string) => people.find(person => person.name === name)

    expect(findPerson('努尔哈赤')?.clan).toBe('爱新觉罗氏 · 清皇室')
    expect(findPerson('慈禧')?.clan).toBe('叶赫那拉氏')
    expect(findPerson('慈禧')?.titleName).toBe('孝钦显皇后')
    expect(findPerson('康熙')).toMatchObject({ titleName: '清圣祖玄烨', birth: '1654年', death: '1722年' })
    expect(findPerson('乾隆')).toMatchObject({ titleName: '清高宗弘历', birth: '1711年', death: '1799年' })

    expect(findPerson('宣统')).toMatchObject({
      titleName: '宣统帝溥仪',
      birth: '1906年',
      death: '1967年',
    })
    expect(findPerson('光绪')).toMatchObject({ titleName: '清德宗载湉', birth: '1871年', death: '1908年' })
    expect(findPerson('奕譞')).toMatchObject({
      birth: '1840年',
      death: '1891年',
      titleName: '醇贤亲王',
    })

    for (const family of Object.values(publication.families)) {
      for (const personId of [...family.adults, ...family.children]) {
        expect(publication.people[personId], `家庭 ${family.id} 引用了不存在的人物 ${personId}`).toBeTruthy()
      }
    }
  })

  it('宋朝按真实父子与宗室入继关系挂接十八帝', () => {
    const { publication, parentsOf } = indexSample('song')

    expect(parentsOf('宋太宗')).toEqual(['宋宣祖'])
    expect(parentsOf('宋孝宗')).toEqual(['秀安僖王'])
    expect(parentsOf('宋光宗').sort()).toEqual(['宋孝宗', '成穆皇后'].sort())
    expect(parentsOf('宋度宗')).toEqual(['嗣荣王'])

    const imperialLine: Array<[string, string]> = [
      ['宋真宗', '宋太宗'],
      ['宋仁宗', '宋真宗'],
      ['宋英宗', '濮安懿王'],
      ['宋神宗', '宋英宗'],
      ['宋哲宗', '宋神宗'],
      ['宋徽宗', '宋神宗'],
      ['宋钦宗', '宋徽宗'],
      ['宋高宗', '宋徽宗'],
      ['宋孝宗', '秀安僖王'],
      ['宋光宗', '宋孝宗'],
      ['宋宁宗', '宋光宗'],
      ['宋理宗', '嗣荣文恭王'],
      ['宋度宗', '嗣荣王'],
      ['宋恭帝', '宋度宗'],
      ['宋端宗', '宋度宗'],
      ['宋少帝', '宋度宗'],
    ]

    for (const [child, father] of imperialLine) {
      expect(parentsOf(child)[0], `${child} 的父系应为 ${father}`).toBe(father)
    }

    const emperors = Object.values(publication.people)
      .filter(person => person.highlightRole === 'emperor')
      .map(person => person.titleName)
    expect(emperors).toEqual([
      '宋太祖',
      '宋太宗',
      '宋真宗',
      '宋仁宗',
      '宋英宗',
      '宋神宗',
      '宋哲宗',
      '宋徽宗',
      '宋钦宗',
      '宋高宗',
      '宋孝宗',
      '宋光宗',
      '宋宁宗',
      '宋理宗',
      '宋度宗',
      '宋恭帝',
      '宋端宗',
      '宋少帝',
    ])
  })

  it('宋朝人物引用完整，后妃不套皇族郡望且生卒与列表一致', () => {
    const { publication } = indexSample('song')
    const people = Object.values(publication.people)
    const findPerson = (label: string) => people.find(person => person.name === label || person.titleName === label)
    const findConsort = (name: string) =>
      people.find(person => person.name === name && person.highlightRole === 'consort')

    expect(findPerson('赵匡胤')?.clan).toBe('涿郡赵氏 · 宋皇室')
    expect(findConsort('刘娥')).toMatchObject({ titleName: '章献明肃皇后', clan: '刘氏' })
    expect(findConsort('李凤娘')).toMatchObject({ titleName: '慈懿皇后', clan: '李氏' })
    expect(findConsort('谢道清')).toMatchObject({ titleName: '寿和圣福皇后', clan: '谢氏' })

    expect(findPerson('宋太祖')).toMatchObject({ birth: '927年', death: '976年' })
    expect(findPerson('宋真宗')).toMatchObject({ birth: '968年', death: '1022年' })
    expect(findPerson('宋徽宗')).toMatchObject({ birth: '1082年', death: '1135年' })
    expect(findPerson('宋钦宗')).toMatchObject({ birth: '1100年', death: '1156年' })
    expect(findPerson('宋少帝')).toMatchObject({ birth: '1272年', death: '1279年' })
    expect(findPerson('赵子偁')).toMatchObject({ titleName: '秀安僖王', death: '1143年' })
    expect(findPerson('赵与芮')).toMatchObject({ titleName: '嗣荣王', birth: '1208年', death: '1287年' })

    for (const family of Object.values(publication.families)) {
      for (const personId of [...family.adults, ...family.children]) {
        expect(publication.people[personId], `家庭 ${family.id} 引用了不存在的人物 ${personId}`).toBeTruthy()
      }
    }
  })

  it('宋朝范本收录主要皇子、公主与后妃，支系不再单线', () => {
    const { publication, parentsOf } = indexSample('song')
    const people = Object.values(publication.people)
    const findPerson = (label: string) => people.find(person => person.name === label || person.titleName === label)

    expect(people.length).toBeGreaterThanOrEqual(125)
    expect(people.filter(person => person.highlightRole === 'consort').length).toBeGreaterThanOrEqual(14)
    expect(people.filter(person => person.gender === 'female' && person.highlightRole === undefined).length).toBe(10)

    expect(parentsOf('赵元佐')[0]).toBe('宋太宗')
    expect(parentsOf('赵楷')[0]).toBe('宋徽宗')
    expect(parentsOf('赵玉盘')).toEqual(['宋徽宗', '显肃皇后'])
    expect(parentsOf('赵愭')).toEqual(['宋孝宗', '成穆皇后'])
    expect(parentsOf('赵询')[0]).toBe('宋宁宗')

    expect(findPerson('福康公主')).toMatchObject({
      name: '福康公主',
      titleName: '兖国公主',
      birth: '1038年',
      death: '1070年',
    })
    expect(findPerson('赵栻')).toMatchObject({ titleName: '和王', birth: '1111年', death: '1128年' })
    expect(findPerson('赵愭')).toMatchObject({ titleName: '庄文太子', birth: '1144年', death: '1167年' })
    expect(findPerson('赵元俨')).toMatchObject({ titleName: '周恭肃王', birth: '986年', death: '1044年' })
  })

  it('所有王朝范本的人物均能从默认家庭进入画布', () => {
    for (const sample of builtinSamples.filter(item => item.id !== 'ordinary')) {
      const visible = new Set(layoutPublication(sample.publication, defaultSettings).cards.map(card => card.personId))
      expect(visible.size, `${sample.label}画布漏掉已录人物`).toBe(Object.keys(sample.publication.people).length)
    }
  })

  it('后妃只作为有依据的孩子生母，已知的母系按家庭记录', () => {
    expect(indexSample('tang').parentsOf('唐肃宗')).not.toContain('杨贵妃')
    expect(indexSample('song').parentsOf('昭庆公主')).not.toContain('孝章皇后')
    expect(indexSample('ming').parentsOf('朱桱')).not.toContain('马秀英')
    expect(indexSample('ming').parentsOf('朱祁钰')).toContain('吴贤妃')
    expect(indexSample('ming').parentsOf('朱祁钰')).not.toContain('孙皇后')
    expect(indexSample('qing').parentsOf('雍正')).toContain('孝恭仁皇后')
    expect(indexSample('qing').parentsOf('雍正')).not.toContain('孝诚仁皇后')
    expect(indexSample('qing').parentsOf('嘉庆')).toContain('孝仪纯皇后')
    expect(indexSample('qing').parentsOf('嘉庆')).not.toContain('孝贤纯皇后')

    for (const sample of builtinSamples.filter(item => item.id !== 'ordinary')) {
      for (const family of Object.values(sample.publication.families)) {
        for (const adultId of family.adults) {
          const mother = sample.publication.people[adultId]
          const deathYear = /^([0-9]{3,4})年$/.exec(mother.death ?? '')?.[1]
          if (mother.gender !== 'female' || !deathYear) continue
          for (const childId of family.children) {
            if (family.childRelations?.[childId] && family.childRelations[childId] !== 'biological') continue
            const child = sample.publication.people[childId]
            const birthYear = /^([0-9]{3,4})年$/.exec(child.birth ?? '')?.[1]
            if (birthYear) {
              expect(
                Number(birthYear),
                `${sample.label}：${mother.name}去世后被标为${child.name}生母`,
              ).toBeLessThanOrEqual(Number(deathYear))
            }
          }
        }
      }
    }
  })

  it('谱书不会把仅展示的后妃误写为皇子生母', () => {
    const song = buildPublicationBookModel(indexSample('song').publication)
    const taizu = song.generations.flatMap(generation => generation.entries).find(entry => entry.name === '赵匡胤')
    expect(taizu?.marriages.find(marriage => marriage.spouseName === '宋氏')?.childrenClause).toBeUndefined()

    const qing = buildPublicationBookModel(indexSample('qing').publication)
    const qianlong = qing.generations.flatMap(generation => generation.entries).find(entry => entry.name === '乾隆')
    const fuchaChildren = qianlong?.marriages.find(marriage => marriage.spouseName === '富察氏')?.childrenClause
    expect(fuchaChildren).toContain('永琏')
    expect(fuchaChildren).not.toContain('嘉庆')
  })

  it('宋朝的入继子嗣有明确的关系标记', () => {
    const { publication } = indexSample('song')
    for (const name of ['赵询', '赵竑']) {
      const childId = Object.values(publication.people).find(person => person.name === name)?.id
      if (!childId) throw new Error(`未找到宋朝入继人物：${name}`)
      const family = Object.values(publication.families).find(item => item.children.includes(childId))
      expect(family?.childRelations?.[childId]).toBe('adoptive')
    }
  })

  it('唐、明、清补入可追溯父系的旁支，明朝旧人不显示在世', () => {
    const sizes: Array<[string, number]> = [
      ['tang', 60],
      ['ming', 80],
      ['qing', 55],
    ]
    for (const [id, minimum] of sizes) {
      expect(Object.keys(indexSample(id).publication.people).length, `${id}新增旁支`).toBeGreaterThanOrEqual(minimum)
    }
    expect(indexSample('tang').parentsOf('李建成')[0]).toBe('唐高祖')
    expect(indexSample('ming').parentsOf('朱权')[0]).toBe('朱元璋')
    expect(indexSample('qing').parentsOf('胤礽')[0]).toBe('清圣祖玄烨')
    const { publication } = indexSample('ming')
    for (const name of ['江都公主', '袁祯', '朱器墭']) {
      expect(Object.values(publication.people).find(person => person.name === name)?.deceased).toBe(true)
    }
    expect(publication.info?.familyMotto).toBeUndefined()
  })

  it('明代藩王范本独立于帝王范本，补录可核实的皇子、公主与诸藩世系', () => {
    const base = indexSample('ming')
    const clan = indexSample('ming-clan')
    expect(base.publication.title).toBe('明朝帝王世系图')
    expect(Object.keys(base.publication.people)).toHaveLength(87)
    expect(clan.publication.title).toBe('明代藩王世系图')
    expect(Object.keys(clan.publication.people).length).toBeGreaterThanOrEqual(290)

    expect(clan.parentsOf('朱瞻墡')).toEqual(['朱高炽', '张皇后'])
    expect(clan.parentsOf('朱载基')).toEqual(['朱厚熜'])
    expect(clan.parentsOf('临安公主')).toEqual(['朱元璋'])
    expect(clan.parentsOf('世宗嘉善公主')).toEqual(['朱厚熜'])
    expect(clan.parentsOf('朱见泽')).toEqual(['朱祁镇'])
    expect(clan.parentsOf('朱翊铃')).toEqual(['朱载垕'])
    expect(clan.parentsOf('长平公主')).toEqual(['朱由检'])
    expect(clan.parentsOf('朱尚炳')).toEqual(['朱樉'])
    expect(clan.parentsOf('朱志堩')).toEqual(['朱尚炳'])
    expect(clan.parentsOf('朱观𤊟')).toEqual(['朱健杙'])
    expect(clan.parentsOf('朱以海')).toEqual(['朱寿镛'])
    expect(clan.parentsOf('朱宸濠')).toEqual(['朱觐钧'])
    expect(clan.parentsOf('朱定燿')).toEqual(['朱誉荣'])
    expect(clan.parentsOf('光化郡主')).toEqual(['朱栋'])

    const people = Object.values(clan.publication.people)
    expect(people.find(person => person.name === '朱祐极')?.highlightRole).toBe('heir')
    expect(people.find(person => person.name === '长平公主')?.gender).toBe('female')
    expect(clan.publication.info?.description).toContain('明史')
  })

  it('普通家庭范本演示迁居、再婚和收养', () => {
    const { publication } = indexSample('ordinary')
    expect(publication.info?.description).toContain('虚构')
    expect(Object.values(publication.people).length).toBeGreaterThanOrEqual(12)
    expect(
      Object.values(publication.families).some(family =>
        Object.values(family.adultRelations ?? {}).includes('remarried'),
      ),
    ).toBe(true)
    expect(
      Object.values(publication.families).some(family =>
        Object.values(family.childRelations ?? {}).includes('adoptive'),
      ),
    ).toBe(true)
    const visible = new Set(layoutPublication(publication, defaultSettings).cards.map(card => card.personId))
    expect(visible.size).toBe(Object.keys(publication.people).length)
  })
})

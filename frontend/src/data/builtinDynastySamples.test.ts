import { describe, expect, it } from 'vitest'
import { builtinSamples } from './builtinDynastySamples'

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

    expect(parentsOf('朱桱')).toEqual(['朱元璋', '马秀英'])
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
})

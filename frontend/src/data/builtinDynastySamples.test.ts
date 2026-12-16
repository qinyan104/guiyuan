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
})

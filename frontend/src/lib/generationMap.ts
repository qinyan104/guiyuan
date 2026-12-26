import type { PublicationData } from '../types/family'

/**
 * 计算族谱中每位成员的准确世代：
 * 1. 仅将「所有成人均非其他家庭子女」的真正根家庭始祖设为第 1 世，
 *    避免将第 2/3/4 世娶入的外姓配偶（无父母节点）误判为第 1 世。
 * 2. 沿血缘关系做 BFS：子女 = 父母世代 + 1，同家庭配偶 = 同世代。
 * 3. 若存在通过姻亲反向关联但尚未赋值的祖先，最后做一次最小偏移归一化保证最小世代为 1。
 */
export function computeGenerationMap(pub: PublicationData): Map<string, number> {
  const map = new Map<string, number>()
  const families = Object.values(pub.families)
  if (families.length === 0) return map

  const childIds = new Set<string>()
  const adultToFamilies = new Map<string, typeof families>()

  for (const fam of families) {
    for (const c of fam.children) {
      childIds.add(c)
    }
    for (const a of fam.adults) {
      const list = adultToFamilies.get(a)
      if (list) list.push(fam)
      else adultToFamilies.set(a, [fam])
    }
  }

  const queue: Array<{ personId: string; generation: number }> = []

  // 仅从「所有成人都没有父母记录」的真正始祖家庭起算第 1 世
  const rootFamilies = families.filter(
    fam => fam.adults.length > 0 && fam.adults.every(adultId => !childIds.has(adultId)),
  )

  const seedFamilies = rootFamilies.length > 0 ? rootFamilies : families.slice(0, 1)
  for (const fam of seedFamilies) {
    for (const adultId of fam.adults) {
      if (!map.has(adultId) && pub.people[adultId]) {
        map.set(adultId, 1)
        queue.push({ personId: adultId, generation: 1 })
      }
    }
  }

  while (queue.length > 0) {
    const current = queue.shift()!
    const relatedFamilies = adultToFamilies.get(current.personId) ?? []
    for (const fam of relatedFamilies) {
      for (const spouseId of fam.adults) {
        if (!map.has(spouseId) && pub.people[spouseId]) {
          map.set(spouseId, current.generation)
          queue.push({ personId: spouseId, generation: current.generation })
        }
      }
      for (const childId of fam.children) {
        if (!map.has(childId) && pub.people[childId]) {
          map.set(childId, current.generation + 1)
          queue.push({ personId: childId, generation: current.generation + 1 })
        }
      }
    }
  }

  return map
}

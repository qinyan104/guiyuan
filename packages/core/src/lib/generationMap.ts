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
  const childToFamilies = new Map<string, typeof families>()

  for (const fam of families) {
    for (const c of fam.children) {
      childIds.add(c)
      const list = childToFamilies.get(c)
      if (list) list.push(fam)
      else childToFamilies.set(c, [fam])
    }
    for (const a of fam.adults) {
      const list = adultToFamilies.get(a)
      if (list) list.push(fam)
      else adultToFamilies.set(a, [fam])
    }
  }

  const queue: Array<{ personId: string; generation: number }> = []
  let queueHead = 0

  function enqueue(personId: string, generation: number) {
    if (!map.has(personId) && pub.people[personId]) {
      map.set(personId, generation)
      queue.push({ personId, generation })
    }
  }

  function drainQueue() {
    while (queueHead < queue.length) {
      const current = queue[queueHead++]
      const relatedFamilies = adultToFamilies.get(current.personId) ?? []
      for (const fam of relatedFamilies) {
        for (const spouseId of fam.adults) {
          enqueue(spouseId, current.generation)
        }
        for (const childId of fam.children) {
          enqueue(childId, current.generation + 1)
        }
      }
      // 通过姻亲反向关联但尚未赋值的父母（向上推算世代 - 1）
      const parentFamilies = childToFamilies.get(current.personId) ?? []
      for (const fam of parentFamilies) {
        for (const parentId of fam.adults) {
          enqueue(parentId, current.generation - 1)
        }
      }
    }
  }

  // 1. 按连通分量逐一从「所有成人都没有父母记录」的真正始祖家庭起算第 1 世，
  //    避免同一连通分量内不同深度的双始祖同时入队抢占导致辈分错位
  const rootFamilies = families.filter(
    fam => fam.adults.length > 0 && fam.adults.every(adultId => !childIds.has(adultId)),
  )

  for (const fam of rootFamilies) {
    let seeded = false
    for (const adultId of fam.adults) {
      if (!map.has(adultId) && pub.people[adultId]) {
        enqueue(adultId, 1)
        seeded = true
      }
    }
    if (seeded) drainQueue()
  }

  // 2. 兜底处理循环引用或独立未连通分量（包含仅含子女的无成人家庭）
  for (const fam of families) {
    const seeds = fam.adults.length > 0 ? fam.adults : fam.children
    let seeded = false
    for (const personId of seeds) {
      if (!map.has(personId) && pub.people[personId]) {
        enqueue(personId, 1)
        seeded = true
      }
    }
    if (seeded) drainQueue()
  }

  // 3. 若因反向推导出现小于 1 的世代，做最小偏移归一化保证最小世代为 1
  let minGen = Number.POSITIVE_INFINITY
  for (const gen of map.values()) {
    if (gen < minGen) minGen = gen
  }
  if (minGen < 1 && Number.isFinite(minGen)) {
    const offset = 1 - minGen
    for (const [personId, gen] of map.entries()) {
      map.set(personId, gen + offset)
    }
  }

  return map
}

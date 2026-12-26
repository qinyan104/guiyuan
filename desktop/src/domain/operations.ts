import {
  generateUlid,
  type FamilyUnit,
  type Gender,
  type Person,
  type PublicationData,
} from '@guiyuan/core'

function clonePublication(pub: PublicationData): PublicationData {
  return JSON.parse(JSON.stringify(pub)) as PublicationData
}

function findPrimaryAdultFamily(pub: PublicationData, personId: string): FamilyUnit | undefined {
  return Object.values(pub.families).find(f => f.adults.includes(personId))
}

export function updatePersonFields(
  pub: PublicationData,
  personId: string,
  patch: Partial<Pick<Person, 'name' | 'gender' | 'birth' | 'death' | 'deceased' | 'note' | 'titleName' | 'clan'>>,
): PublicationData {
  const next = clonePublication(pub)
  const target = next.people[personId]
  if (!target) return next
  Object.assign(target, patch)
  if (patch.birth !== undefined) {
    const m = patch.birth.match(/\d{4}/)
    target.birthYear = m ? Number(m[0]) : undefined
  }
  if (patch.death !== undefined) {
    const m = patch.death.match(/\d{4}/)
    target.deathYear = m ? Number(m[0]) : undefined
  }
  return next
}

export function addSpouseToPerson(
  pub: PublicationData,
  personId: string,
  spouseName = '新配偶',
): { publication: PublicationData; newPersonId: string } {
  const next = clonePublication(pub)
  const base = next.people[personId]
  if (!base) {
    return { publication: next, newPersonId: personId }
  }
  const spouseId = `p_${generateUlid()}`
  const spouseGender: Gender = base.gender === 'male' ? 'female' : base.gender === 'female' ? 'male' : 'unknown'
  next.people[spouseId] = {
    id: spouseId,
    name: spouseName,
    gender: spouseGender,
    deceased: false,
    note: '',
  }

  let fam = findPrimaryAdultFamily(next, personId)
  if (!fam) {
    const familyId = `f_${generateUlid()}`
    fam = { id: familyId, adults: [personId, spouseId], children: [] }
    next.families[familyId] = fam
  } else {
    fam.adults.push(spouseId)
  }
  return { publication: next, newPersonId: spouseId }
}

export function addChildToPerson(
  pub: PublicationData,
  parentId: string,
  childName = '新子女',
  gender: Gender = 'male',
): { publication: PublicationData; newPersonId: string } {
  const next = clonePublication(pub)
  if (!next.people[parentId]) {
    return { publication: next, newPersonId: parentId }
  }
  const childId = `p_${generateUlid()}`
  next.people[childId] = {
    id: childId,
    name: childName,
    gender,
    deceased: false,
    note: '',
  }

  let fam = findPrimaryAdultFamily(next, parentId)
  if (!fam) {
    const familyId = `f_${generateUlid()}`
    fam = { id: familyId, adults: [parentId], children: [childId] }
    next.families[familyId] = fam
  } else {
    fam.children.push(childId)
  }
  return { publication: next, newPersonId: childId }
}

export function deletePersonFromPublication(
  pub: PublicationData,
  personId: string,
): { publication: PublicationData; nextSelectedId: string | null } {
  const next = clonePublication(pub)
  if (Object.keys(next.people).length <= 1) {
    return { publication: next, nextSelectedId: personId }
  }
  delete next.people[personId]

  for (const [fid, fam] of Object.entries(next.families)) {
    fam.adults = fam.adults.filter(id => id !== personId)
    fam.children = fam.children.filter(id => id !== personId)
    if (fam.adults.length === 0 && fam.children.length === 0) {
      delete next.families[fid]
    }
  }

  if (!next.families[next.focusFamilyId]) {
    const firstFamilyId = Object.keys(next.families)[0]
    if (firstFamilyId) {
      next.focusFamilyId = firstFamilyId
    }
  }

  const nextSelectedId = Object.keys(next.people)[0] ?? null
  return { publication: next, nextSelectedId }
}

export function redactLivingPeople(pub: PublicationData): PublicationData {
  const next = clonePublication(pub)
  for (const person of Object.values(next.people)) {
    const isDeceased = Boolean(person.deceased || (person.death && person.death.trim().length > 0))
    if (!isDeceased) {
      const surname = person.name.trim().slice(0, 1) || '某'
      person.name = `${surname}**`
      person.birth = ''
      person.birthYear = undefined
      person.note = ''
    }
  }
  return next
}

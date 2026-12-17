import type { Person } from '../types/family'

type PersonStatusShape = Pick<Person, 'age' | 'death' | 'deathYear' | 'deathCalendar' | 'deceased'>

export function isPersonDeceased(
  person: Pick<PersonStatusShape, 'death' | 'deathYear' | 'deathCalendar' | 'deceased'>,
): boolean {
  return Boolean(
    person.deceased ||
      person.death ||
      (person.deathYear !== undefined && person.deathYear !== null) ||
      person.deathCalendar,
  )
}

export function hasPersonLifeRecord(person: PersonStatusShape): boolean {
  return Boolean(person.death || person.deathYear || person.deathCalendar || person.age || person.deceased)
}

export function getPersonStatusLabel(
  person: Pick<PersonStatusShape, 'death' | 'deathYear' | 'deathCalendar' | 'deceased'>,
): '已故' | '在世' {
  return isPersonDeceased(person) ? '已故' : '在世'
}

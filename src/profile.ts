export const relationships = {
  wife: ['Wife', '妻'],
  husband: ['Husband', '夫'],
  daughter: ['Daughter', '娘'],
  son: ['Son', '息子'],
  mother: ['Mother', '母'],
  father: ['Father', '父'],
  'older-sister': ['Older sister', '姉'],
  'younger-sister': ['Younger sister', '妹'],
  'older-brother': ['Older brother', '兄'],
  'younger-brother': ['Younger brother', '弟'],
  friend: ['Friend', '友達'],
  family: ['Family member', ''],
} as const

export type Relationship = keyof typeof relationships
export type FamiliarPerson = { name: string; japaneseName: string; relationship: Relationship }
export type LearnerProfile = {
  name: string
  japaneseName: string
  origin: string
  residence: string
  people: FamiliarPerson[]
}

export const emptyProfile: LearnerProfile = { name: '', japaneseName: '', origin: '', residence: '', people: [] }
export const profileFieldLimit = 60
export const maxFamiliarPeople = 3
export const blankPerson: FamiliarPerson = { name: '', japaneseName: '', relationship: 'family' }

export function validateProfile(value: unknown): LearnerProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid study profile.')
  const profile = value as LearnerProfile
  const text = (entry: unknown) => {
    if (typeof entry !== 'string' || entry.length > profileFieldLimit || /[\r\n]/.test(entry)) throw new Error('Invalid study profile field.')
    return entry.trim()
  }
  if (!Array.isArray(profile.people) || profile.people.length > maxFamiliarPeople) throw new Error('Invalid family practice list.')
  const people = profile.people.map(person => {
    if (!person || !Object.hasOwn(relationships, person.relationship)) throw new Error('Choose a relationship for each practice name.')
    return { name: text(person.name), japaneseName: text(person.japaneseName), relationship: person.relationship }
  }).filter(person => person.name || person.japaneseName)
  return { name: text(profile.name), japaneseName: text(profile.japaneseName), origin: text(profile.origin), residence: text(profile.residence), people }
}

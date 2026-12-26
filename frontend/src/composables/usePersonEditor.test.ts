import { describe, expect, it, vi } from 'vitest'
import { defaultSettings, samplePublication } from '../data/sampleFamily'
import { usePublicationState } from './usePublicationState'
import { usePersonEditor } from './usePersonEditor'

describe('usePersonEditor', () => {
  it('provides progressive suggestions, details, and mutates selected person fields', () => {
    const pub = usePublicationState(samplePublication, defaultSettings)
    const onMutate = vi.fn()
    const editor = usePersonEditor(pub, onMutate)

    const personId = pub.selectedPersonId.value
    expect(personId).toBeTruthy()
    expect(editor.selectedPersonDetails.value.length).toBeGreaterThanOrEqual(7)

    // Missing birth triggers birth suggestion
    editor.updateSelectedPersonField({ field: 'birth', value: '' })
    expect(onMutate).toHaveBeenCalledTimes(1)
    expect(editor.selectedPersonSuggestion.value).toContain('出生时间')

    // Populate birth & death/age & note
    editor.updateSelectedPersonField({ field: 'birth', value: '1950-01-01' })
    editor.updateSelectedPersonField({ field: 'death', value: '2020-05-01' })
    editor.updateSelectedPersonField({ field: 'deceased', value: true })
    editor.updateSelectedPersonField({ field: 'note', value: '长房长子' })
    editor.updateSelectedPersonGender('female')

    expect(pub.publication.people[personId].gender).toBe('female')
    expect(pub.publication.people[personId].note).toBe('长房长子')
    expect(editor.editorSelectedPersonDetails.value.some(d => d.label === '出生' && d.value === '1950-01-01')).toBe(
      true,
    )
  })
})

import type { Gender } from '../../types/family'

export function parseBatchChildrenInput(raw: string): Array<{ name: string; gender: Gender }> {
  return raw
    .split(/[,，\r\n]+/)
    .map(entry => entry.trim())
    .filter(Boolean)
    .map((entry): { name: string; gender: Gender } => {
      const suffix = entry.match(/\s*[(（]\s*([男女])\s*[)）]$/)
      return {
        name: suffix ? entry.slice(0, suffix.index).trim() : entry,
        gender: suffix ? (suffix[1] === '男' ? 'male' : 'female') : 'unknown',
      }
    })
    .filter(child => child.name.length > 0)
}

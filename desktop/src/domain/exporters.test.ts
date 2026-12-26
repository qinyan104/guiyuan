import { describe, expect, it } from 'vitest'
import { createStarterPublication, DEFAULT_PUBLICATION_SETTINGS } from '@guiyuan/core'
import {
  buildPublicationMarkdownDraft,
  buildPublicationSvg,
  buildStandaloneHtmlShare,
  parseDraftPackageJson,
  serializeDraftPackage,
} from './exporters'

describe('desktop exporters', () => {
  it('renders SVG and standalone HTML share with optional living-person redaction', () => {
    const pub = createStarterPublication('张氏家谱')
    const svg = buildPublicationSvg(pub, DEFAULT_PUBLICATION_SETTINGS, { redactLiving: true })
    expect(svg).toContain('<svg')
    expect(svg).toContain('张**')
    expect(svg).not.toContain('张大明')

    const html = buildStandaloneHtmlShare(pub, DEFAULT_PUBLICATION_SETTINGS, { redactLiving: false })
    expect(html).toContain('<!doctype html>')
    expect(html).toContain('张大明')
  })

  it('generates generation-grouped markdown draft via @guiyuan/core', () => {
    const pub = createStarterPublication('张氏家谱')
    const md = buildPublicationMarkdownDraft(pub)
    expect(md).toContain('# 张氏家谱')
    expect(md).toContain('## 第 1 世')
    expect(md).toContain('## 第 2 世')
    expect(md).toContain('张大明')
    expect(md).toContain('张强')
  })

  it('round-trips Web-v1-compatible DraftPackage JSON', () => {
    const pub = createStarterPublication('张氏家谱')
    const json = serializeDraftPackage(pub, DEFAULT_PUBLICATION_SETTINGS)
    const restored = parseDraftPackageJson(json)
    expect(restored.publication.title).toBe('张氏家谱')
    expect(Object.keys(restored.publication.people)).toHaveLength(3)
    expect(restored.settings.paper).toBe('A3')
  })
})

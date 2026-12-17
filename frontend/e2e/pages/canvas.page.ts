import type { Page } from '@playwright/test'

export function canvasSelectors(page: Page) {
  return {
    canvas: page.locator('canvas.publication-canvas'),
    viewport: page.locator('.canvas-viewport'),
    sourceSvg: page.locator('.publication-source-svg'),
    sourceCards: page.locator('.publication-source-svg .person-card'),
    sourceCardNodes: page.locator('.person-cards-source .person-card'),
    overlayCards: page.locator('.publication-canvas-overlay-card'),
    svgRenderer: page.locator('.publication-svg'),
    svgCards: page.locator('.publication-svg .person-card'),
    visiblePersonCards: page.locator('.person-card:visible'),
    treeLines: page.locator('.tree-lines path, .tree-lines circle'),
    layoutPanel: page.locator('.layout-panel'),
    layoutPanelClose: page.locator('.layout-panel .floating-panel__close'),
    toolPanelButton: page.locator('.tool-btn--panel').first(),
    settingsButton: page.locator('button[title="版式设置"]'),
    themeToggle: page.getByRole('button', { name: '切换界面主题' }),
    classicTheme: page.getByRole('button', { name: '经典 · 宣纸' }),
    printPreset: page.getByRole('button', { name: '打印素雅' }),
    exportButton: page.getByRole('button', { name: '导出', exact: true }),
    exportHtmlButton: page.getByRole('button', { name: '导出图片与 HTML' }),
    exportSvgButton: page.getByRole('button', { name: '矢量 SVG' }),
    downloadSvgButton: page.getByRole('button', { name: '立即下载矢量 SVG' }),
  }
}

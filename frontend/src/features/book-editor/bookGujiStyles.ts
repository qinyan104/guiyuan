export interface GujiStylePalette {
  rule: string
  ruleSoft: string
  ink: string
  note: string
  stamp: string
  cartoucheBg: string
}

export interface GujiStyleFontPreset {
  body: string
  display: string
  nameFont: string
  accent: string
  bodyWeight: number
  nameWeight: number
  letterSpacingEm: number
  jiazhuSpacingEm: number
}

export interface GujiStyleLayout {
  name: string
  topMarginMm: number
  bottomMarginMm: number
  sideMarginMm: number
  banxinWidthMm: number
  fontSizePx: number
  noteFontSizePx: number
  indentMm: number
}

export interface GujiStyleParams {
  palette: GujiStylePalette
  fontPreset: GujiStyleFontPreset
  layout: GujiStyleLayout
  paperColor: string
  pageWidthMm: number
  pageHeightMm: number
  isSingle: boolean
  showFoldGuide: boolean
  extBSerifFallback: string
}

export function buildGujiStyles(params: GujiStyleParams): string {
  const {
    palette,
    fontPreset,
    layout,
    paperColor,
    pageWidthMm,
    pageHeightMm,
    isSingle,
    showFoldGuide,
    extBSerifFallback,
  } = params
  const EXT_B_SERIF_FALLBACK = extBSerifFallback
  return `:root {
  --rule: ${palette.rule};
  --rule-soft: ${palette.ruleSoft};
  --ink: ${palette.ink};
  --note: ${palette.note};
  --stamp: ${palette.stamp};
  --cartouche-bg: ${palette.cartoucheBg};
  --paper: ${paperColor};
  --paper-stage: #f2f3f5;
  --font-body: ${fontPreset.body};
  --font-display: ${fontPreset.display};
  --font-name: ${fontPreset.nameFont};
  --font-accent: ${fontPreset.accent};
  --leaf-width: ${pageWidthMm}mm;
  --leaf-height: ${pageHeightMm}mm;
  --leaf-zoom: 1;
}
* { box-sizing: border-box; }
html { color-scheme: light; background: var(--paper-stage); }
body {
  margin: 0;
  padding: 20px 16px 32px;
  color: var(--ink);
  background: var(--paper-stage);
  font-family: var(--font-body);
  font-size: ${layout.fontSizePx}px;
  font-weight: ${fontPreset.bodyWeight};
  font-feature-settings: "vert" 1, "vhal" 1;
  text-rendering: geometricPrecision;
}
.v-num {
  text-orientation: upright;
  font-family: var(--font-display);
  font-variant-numeric: lining-nums tabular-nums;
  font-size: 0.84em;
  letter-spacing: 0.02em;
}
.v-dash {
  position: relative;
  display: inline-block;
  inline-size: 0.65em;
  color: transparent;
  text-orientation: upright;
}
.v-dash::after {
  content: "·";
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--rule);
  opacity: 0.72;
  font-family: var(--font-display);
}
.v-zero {
  font-family: var(--font-display);
}
.v-space {
  display: inline-block;
  inline-size: 0.24em;
  overflow: hidden;
}
.v-punc {
  font-feature-settings: "vert" 1, "vhal" 1;
}
body[data-punct-style="zhudian"] .guji-col--lead .v-punc--stop,
body[data-punct-style="zhudian"] .guji-col--body .v-punc--stop,
body[data-punct-style="zhudian"] .guji-col--lead .v-punc--pause,
body[data-punct-style="zhudian"] .guji-col--body .v-punc--pause {
  display: inline-block;
  color: var(--stamp);
  font-family: var(--font-display);
  font-size: 0.76em;
  inline-size: 0.46em;
  line-height: 1;
  transform: translateX(0.15em);
}
body[data-punct-style="zhudian"] .guji-col--lead .v-punc--colon,
body[data-punct-style="zhudian"] .guji-col--body .v-punc--colon {
  display: inline-block;
  color: var(--stamp);
  font-family: var(--font-display);
  font-size: 0.78em;
  inline-size: 0.68em;
  line-height: 1;
  transform: translateX(0.05em);
}
body[data-punct-style="zhudian"] .jiazhu-line .v-punc {
  color: var(--stamp);
  opacity: 0.86;
}

/* 行内双行小字夹注（右先左后双轨内嵌于正文单栏内） */
.inline-jiazhu {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 0.08em;
  vertical-align: middle;
  margin-inline: 0.14em;
  color: var(--note);
}
.ij-sub {
  display: block;
  font-size: 0.54em;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.06;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
body[data-punct-style="zhudian"] .ij-sub .v-punc {
  display: inline;
  font-size: 1em;
  inline-size: auto;
  transform: none;
  color: var(--stamp);
  opacity: 0.85;
}

.book-leaf {
  position: relative;
  width: var(--leaf-width);
  height: var(--leaf-height);
  zoom: var(--leaf-zoom);
  margin: 0 auto 24px;
  padding: ${layout.topMarginMm}mm ${layout.sideMarginMm}mm ${layout.bottomMarginMm}mm;
  background-color: var(--paper);
  background-image: linear-gradient(
    90deg,
    transparent 47.4%,
    rgba(15, 23, 42, 0.028) 49.55%,
    rgba(255, 255, 255, 0.7) 50%,
    rgba(15, 23, 42, 0.028) 50.45%,
    transparent 52.6%
  );
  box-shadow: 0 6px 24px rgba(15, 23, 42, 0.075), 0 1px 4px rgba(15, 23, 42, 0.05), 0 0 0 1px rgba(15, 23, 42, 0.06);
  overflow: hidden;
  break-before: page;
  break-inside: avoid;
}
.book-leaf--cover { background-image: none; }
.book-leaf:first-child { break-before: auto; }

/* 书耳（明清善本紧贴右上方外框的小标） */
.book-ear {
  position: absolute;
  top: ${layout.topMarginMm}mm;
  left: calc(100% - ${layout.sideMarginMm}mm);
  width: 5.2mm;
  max-height: 24mm;
  padding: 1.8mm 0.4mm;
  border: 0.75px solid var(--rule-soft);
  border-left: 0;
  background: var(--paper);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--rule);
  pointer-events: none;
}
.book-ear span {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--font-accent);
  font-size: 9.5px;
  font-weight: 500;
  letter-spacing: 0.14em;
  line-height: 1;
}

/* 四周双边版框（外粗内细，比例克制） */
.leaf-outer {
  width: 100%;
  height: 100%;
  padding: 2px;
  border: 2.2px solid var(--rule);
  overflow: hidden;
}
.leaf-inner {
  position: relative;
  display: grid;
  grid-template-columns: 1fr ${layout.banxinWidthMm}mm 1fr;
  width: 100%;
  height: 100%;
  border: 0.75px solid var(--rule);
  overflow: hidden;
}
.half-leaf {
  display: flex;
  flex-direction: row-reverse;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  grid-row: 1;
}
.half-leaf--left { grid-column: 1; }
.half-leaf--right { grid-column: 3; }

.guji-col {
  flex: 1 1 0;
  min-width: 0;
  height: 100%;
  padding: 3mm 0 2.4mm;
  border-left: 0.6px solid var(--rule-soft);
  writing-mode: vertical-rl;
  text-orientation: mixed;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  overflow: hidden;
}
.half-leaf .guji-col:last-child { border-left: 0; }
.guji-col--empty { pointer-events: none; }

/* 卷端题行（开卷首栏） */
.guji-col--roll {
  padding-top: 3.4mm;
  gap: 2.4mm;
}
.roll-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 0.96em;
  font-weight: 700;
  letter-spacing: 0.14em;
  line-height: 1.1;
  color: var(--ink);
  white-space: nowrap;
}
.roll-sep {
  display: block;
  width: 0.75px;
  height: 4mm;
  background: var(--rule-soft);
  flex-shrink: 0;
}
.roll-sub {
  margin: 0;
  flex-shrink: 0;
  white-space: nowrap;
  font-family: var(--font-accent);
  font-size: 0.78em;
  font-weight: 500;
  letter-spacing: 0.18em;
  line-height: 1.1;
  color: var(--rule);
}

/* 卷首 / 世次双线阴文书牌 */
.guji-col--section {
  gap: 2.2mm;
  padding-top: 3mm;
}
.section-cartouche {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2.4mm 1.1mm;
  background: var(--cartouche-bg);
  color: #ffffff;
  outline: 0.7px solid var(--rule);
  outline-offset: 1.3px;
  box-shadow: inset 0 0 0 0.7px rgba(255, 255, 255, 0.42);
}
.section-cartouche h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 0.86em;
  font-weight: 700;
  letter-spacing: 0.2em;
  line-height: 1;
}
.section-divider {
  display: block;
  width: 0.65px;
  height: 3mm;
  background: var(--rule-soft);
  flex-shrink: 0;
}
.section-count {
  color: var(--rule);
  font-family: var(--font-accent);
  font-size: 0.68em;
  font-weight: 500;
  letter-spacing: 0.14em;
  line-height: 1.15;
}

/* 人物首行（古籍空心鱼眼圈 + 粗体名讳 + 续接传文） */
.guji-col--lead {
  padding-top: 3mm;
}
.person-lead-line {
  margin: 0;
  font-size: 1em;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.1;
  letter-spacing: ${fontPreset.letterSpacingEm}em;
  white-space: nowrap;
}
.person-mark {
  display: inline-block;
  width: 0.44em;
  height: 0.44em;
  margin-bottom: 0.3em;
  border: 1.4px solid var(--rule);
  border-radius: 50%;
  background: var(--paper);
  vertical-align: middle;
}
.person-name {
  display: inline;
  margin: 0;
  font-family: var(--font-name);
  font-size: 1.02em;
  font-weight: ${fontPreset.nameWeight};
  letter-spacing: 0.08em;
  color: var(--ink);
}
.person-tail {
  font-weight: ${fontPreset.bodyWeight};
  color: var(--ink);
}
.guji-col--name {
  gap: 1.8mm;
  padding-top: 3mm;
}
.guji-col--name .person-mark {
  margin-bottom: 0;
  flex-shrink: 0;
}

/* 正文、垂足低一格续行与防孤字微紧排 */
.guji-col--body p {
  margin: 0;
  font-size: 1em;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.1;
  letter-spacing: ${fontPreset.letterSpacingEm}em;
  white-space: nowrap;
}
.guji-col--indent { padding-top: ${layout.indentMm}mm; }
.guji-col--tight .person-lead-line,
.guji-col--tight p { letter-spacing: 0.012em; }

/* 整栏双行小字夹注（用于附记、另系归属与修订说明） */
.guji-col--jiazhu {
  padding: ${layout.indentMm}mm 0.6mm 2.4mm;
  writing-mode: horizontal-tb;
  display: block;
}
.jiazhu-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  direction: rtl;
  width: 100%;
  height: 100%;
  gap: 0.3mm;
}
.jiazhu-line {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  direction: ltr;
  justify-self: center;
  color: var(--note);
  font-size: ${layout.noteFontSizePx}px;
  font-weight: ${fontPreset.bodyWeight};
  line-height: 1.1;
  letter-spacing: ${fontPreset.jiazhuSpacingEm}em;
  white-space: nowrap;
  overflow: hidden;
}

/* 居中版心（黑口粗象鼻 + 精雕双花鱼尾 + 书题卷次叶码） */
.banxin {
  position: relative;
  grid-column: 2;
  grid-row: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  height: 100%;
  border-left: 0.85px solid var(--rule);
  border-right: 0.85px solid var(--rule);
  color: var(--rule);
  overflow: hidden;
}${
    showFoldGuide
      ? `
.banxin::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  border-left: 0.8px dashed var(--rule-soft);
  pointer-events: none;
}`
      : ''
  }
.banxin-nose {
  width: 3.4px;
  background: var(--rule);
  flex-shrink: 0;
}
.banxin-nose--top { height: 10mm; }
.banxin-nose--bottom { height: 7.5mm; }
.banxin-rule {
  width: 100%;
  height: 0;
  border-top: 1.3px solid var(--rule);
  margin: 1.8mm 0;
  flex-shrink: 0;
}
.fish-tail {
  width: 100%;
  height: 8.4mm;
  flex-shrink: 0;
  display: block;
}
.banxin-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 3.8mm 0 3.2mm;
  min-height: 0;
  overflow: hidden;
}
.banxin-title,
.banxin-vol,
.banxin-page {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  line-height: 1.12;
}
.banxin-title {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.16em;
  max-height: 62%;
  overflow: hidden;
}
.banxin-vol {
  font-family: var(--font-accent);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.14em;
}
.banxin-footer {
  padding: 2.2mm 0 1.8mm;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.banxin-page {
  font-family: var(--font-display);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
}

/* 极简清刻三栏牌记扉叶（去繁琐角饰 + 双线题签栏 + 篆韵朱文方印） */
.leaf-inner--cover {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1.24fr 1fr;
  grid-template-rows: minmax(0, 1fr);
  width: 100%;
  height: 100%;
  border: 0.75px solid var(--rule);
  overflow: hidden;
}
.cover-panel {
  display: flex;
  height: 100%;
  min-height: 0;
  min-width: 0;
  padding: 11mm 6.5mm;
  position: relative;
  overflow: hidden;
}
.cover-panel--left {
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 5mm;
  padding-bottom: 13mm;
  border-right: 2.6px double var(--rule-soft);
}
.cover-panel--center {
  align-items: center;
  justify-content: center;
  padding: 10mm 7mm;
  border-right: 2.6px double var(--rule-soft);
}
.cover-panel--right {
  flex-direction: row-reverse;
  align-items: flex-start;
  justify-content: center;
  gap: 4.8mm;
  padding-top: 14mm;
}
.cover-title-group {
  display: flex;
  flex-direction: row-reverse;
  align-items: center;
  justify-content: center;
  gap: 4.5mm;
  max-height: 100%;
  overflow: hidden;
}
.cover-title {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--font-display);
  color: var(--ink);
  font-weight: 700;
  line-height: 1.16;
  max-height: 100%;
  overflow: hidden;
}
.cover-title--xl { font-size: 38px; letter-spacing: 0.24em; }
.cover-title--lg { font-size: 30px; letter-spacing: 0.16em; }
.cover-title--md { font-size: 25px; letter-spacing: 0.1em; }
.cover-title--sm { font-size: 20px; letter-spacing: 0.06em; }
.cover-subtitle-rule {
  display: block;
  width: 0.65px;
  height: 36mm;
  background: var(--rule-soft);
  flex-shrink: 0;
}
.cover-subtitle {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--font-accent);
  color: var(--rule);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0.18em;
  line-height: 1.3;
  max-height: 90%;
  overflow: hidden;
}
.cover-meta,
.cover-colophon {
  margin: 0;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--font-body);
  color: var(--ink);
  font-size: 15px;
  font-weight: ${fontPreset.bodyWeight};
  letter-spacing: 0.18em;
  line-height: 1.4;
  max-height: 100%;
  overflow: hidden;
}
.cover-meta--rev { color: var(--rule); font-family: var(--font-display); font-weight: 700; }
.cover-meta--origin { color: var(--note); font-size: 14px; }
.cover-colophon { font-family: var(--font-display); font-size: 15.5px; font-weight: 500; letter-spacing: 0.2em; }
.cover-stamp {
  flex-shrink: 0;
  padding: 1.8mm 1.6mm;
  border: 1.8px solid var(--stamp);
  border-radius: 2px;
  color: var(--stamp);
  background: #ffffff;
}
.cover-stamp span {
  display: block;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: "STLiti", "STXinwei", "STZhongsong", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK};
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  line-height: 1.05;
}
.cover-stamp--square {
  display: block;
  width: 14.5mm;
  height: 14.5mm;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--stamp);
}
.cover-stamp--square .seal-ch {
  fill: currentColor;
  font-family: "STLiti", "STXinwei", "STZhongsong", "Noto Serif SC", ${EXT_B_SERIF_FALLBACK};
  font-size: 23.5px;
  font-weight: 700;
}

.book-leaf--single {
  display: flex;
  flex-direction: column;
}
.book-leaf--single .leaf-outer {
  flex: 1 1 auto;
  min-height: 0;
}
.leaf-inner--single {
  display: flex;
  width: 100%;
  height: 100%;
}
.half-leaf--single {
  width: 100%;
  height: 100%;
}
.single-page-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 3.2mm;
  padding: 0 1mm;
  font-family: var(--font-display);
  font-size: 9.5px;
  letter-spacing: 0.14em;
  color: var(--note);
}
.single-page-num {
  color: var(--rule);
}
@page { size: ${layout.name} ${isSingle ? 'portrait' : 'landscape'}; margin: 12mm; }
@media screen and (max-width: 1020px) { :root { --leaf-zoom: 0.84; } }
@media screen and (max-width: 820px) { :root { --leaf-zoom: 0.62; } }
@media screen and (max-width: 560px) { :root { --leaf-zoom: 0.4; } }
@media print {
  :root { --paper: #ffffff; --paper-stage: #ffffff; --leaf-zoom: 1; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .book-leaf {
    margin: 0;
    zoom: 1 !important;
    background-image: none;
    background-color: #ffffff;
    box-shadow: none;
    break-before: page;
    break-inside: avoid;
  }
  .book-leaf:first-child { break-before: auto; }
}`
}

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import AppSelect from './components/AppSelect.vue'

/* ═══════════════════════════════════════════════════════════════════
   设计系统 — 加载顺序很重要
   1. design-tokens.css   归源 Token 真源（5 套主题）
   2. shadcn.css          Tailwind CSS v4 + shadcn-vue 语义桥接层
   3. style.css           旧全局兼容变量与动效
   4. compat.css          旧变量名 → 新 Token 桥接
   5. global-base.css     基础重置（位于 @layer base）+ 兼容工具类
   ═══════════════════════════════════════════════════════════════════ */
import './styles/tokens/design-tokens.css'
import './styles/shadcn.css'
import './styles/tone-fonts.css'
import './style.css'
import './styles/tokens/compat.css'
import './styles/global-base.css'

// themes.css 已弃用 — 主题系统由 design-tokens.css 的 [data-theme="dark"] 替代

const app = createApp(App)

app.component('AppSelect', AppSelect)

app.config.errorHandler = (err, _instance, info) => {
  if (import.meta.env.DEV) console.error('[全局错误]', err, info)
}

const pinia = createPinia()

app.use(pinia)
app.use(router).mount('#app')

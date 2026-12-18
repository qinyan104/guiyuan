import { createApp, type Component } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

import App from './App.vue'
import AppSelect from '../src/components/AppSelect.vue'

/* 与应用 main.ts 完全相同的加载顺序，否则令牌会被 compat 桥接覆盖错 */
import '../src/styles/tokens/design-tokens.css'
import '../src/style.css'
import '../src/styles/tokens/compat.css'
import '../src/styles/global-base.css'
import './gallery.css'

/**
 * 路由只用于两件事：
 *   1. 让 <RouterLink> / useRoute() 不报错；
 *   2. 让页面级视图拿到一个「像真的」当前路由。
 *
 * 这里刻意不用应用自己的 router：那个 router 带 createWebHistory 与鉴权守卫，
 * 会在画廊里把用户踢去 /login。用 memory history + 同名路由表即可，
 * 视图的入参仍由画廊显式以 props 传入（应用的 router 同样是 props: true）。
 */
const blank = { render: () => null } as Component

const routeTable: Array<{ path: string; name: string }> = [
  { path: '/', name: 'landing' },
  { path: '/login', name: 'login' },
  { path: '/register', name: 'register' },
  { path: '/share/:token', name: 'share' },
  { path: '/sample/:sampleId', name: 'sample-preview' },
  { path: '/privacy', name: 'privacy' },
  { path: '/terms', name: 'terms' },
  { path: '/dashboard', name: 'dashboard' },
  { path: '/dashboard/publications', name: 'publications' },
  { path: '/dashboard/admin/users', name: 'admin-users' },
  { path: '/dashboard/admin/logs', name: 'admin-logs' },
  { path: '/dashboard/settings', name: 'settings' },
  { path: '/dashboard/profile/edit', name: 'profile-edit' },
  { path: '/dashboard/admin/publications/:pubId/accounts', name: 'admin-accounts' },
  { path: '/dashboard/admin/publications/:pubId/reviews', name: 'admin-reviews' },
  { path: '/book-editor/publication/:publicationId', name: 'book-editor-publication' },
  { path: '/publication/:id', name: 'workbench' },
  { path: '/publication/:id/stats', name: 'publication-stats' },
  { path: '/publication/:id/activity', name: 'publication-activity' },
  { path: '/publication/:id/timeline', name: 'publication-timeline' },
  { path: '/:pathMatch(.*)*', name: 'not-found' },
]

const router = createRouter({
  history: createMemoryHistory(),
  routes: routeTable.map(r => ({ path: r.path, name: r.name, component: blank })),
})

const app = createApp(App)

// 与 main.ts 一致：AppSelect 是全局注册的
app.component('AppSelect', AppSelect)

app.config.errorHandler = (err, _instance, info) => {
  console.error('[画廊 · 组件渲染异常]', err, info)
}

app.use(createPinia())
app.use(router)

void router.replace('/dashboard').then(() => {
  app.mount('#gallery-app')
})

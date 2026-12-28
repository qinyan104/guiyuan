import { createRouter, createWebHashHistory, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { getToken, isAdmin } from '../api/auth'
import { bootstrapAuthSession } from '../api/authSession'
import { isDemoMode, isDesktopMode } from '../api/desktopMode'
import AdminLayout from '../views/AdminLayout.vue'
import DashboardView from '../views/DashboardView.vue'
import PublicationListView from '../views/PublicationListView.vue'
import LandingView from '../views/LandingView.vue'

const AdminUsersView = () => import('../views/AdminUsersView.vue')
const AuditLogView = () => import('../views/AuditLogView.vue')
const SettingsView = () => import('../views/SettingsView.vue')
const SamplePreviewView = () => import('../views/SamplePreviewView.vue')
const InfoDocumentView = () => import('../views/InfoDocumentView.vue')
const NotFoundView = () => import('../views/NotFoundView.vue')

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
    meta: { public: true, layoutKey: 'auth' },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('../views/LoginView.vue'),
    meta: { public: true, layoutKey: 'auth' },
  },
  {
    path: '/share/:token',
    name: 'share',
    component: () => import('../views/ShareView.vue'),
    meta: { public: true },
  },
  {
    path: '/sample/:sampleId',
    component: () => import('../views/SampleLayout.vue'),
    children: [
      {
        path: '',
        name: 'sample-preview',
        component: SamplePreviewView,
      },
      {
        path: 'stats',
        name: 'sample-stats',
        component: () => import('../views/PublicationStatsView.vue'),
        props: { publicationId: 0 },
      },
      {
        path: 'timeline',
        name: 'sample-timeline',
        component: () => import('../views/TimelineView.vue'),
        props: { publicationId: 0 },
      },
      {
        path: 'book-editor',
        name: 'sample-book-editor',
        component: () => import('../views/BookEditorView.vue'),
      },
    ],
  },
  {
    path: '/',
    name: 'landing',
    component: LandingView,
    meta: { public: true },
  },
  {
    path: '/publications',
    redirect: { name: 'publications' },
  },
  {
    path: '/privacy',
    name: 'privacy',
    component: InfoDocumentView,
    props: { variant: 'privacy' },
    meta: { public: true },
  },
  {
    path: '/terms',
    name: 'terms',
    component: InfoDocumentView,
    props: { variant: 'terms' },
    meta: { public: true },
  },
  {
    path: '/dashboard',
    component: AdminLayout,
    children: [
      {
        path: '',
        name: 'dashboard',
        component: DashboardView,
      },
      {
        path: 'publications',
        name: 'publications',
        component: PublicationListView,
      },
      {
        path: 'admin/users',
        name: 'admin-users',
        component: AdminUsersView,
        meta: { admin: true },
      },
      {
        path: 'admin/logs',
        name: 'admin-logs',
        component: AuditLogView,
        meta: { admin: true },
      },
      {
        path: 'settings',
        name: 'settings',
        component: SettingsView,
      },
      {
        path: 'profile/edit',
        name: 'profile-edit',
        component: () => import('../views/ProfileEditView.vue'),
      },
    ],
  },
  {
    path: '/publication-workspace',
    component: () => import('../views/PublicationShellLayout.vue'),
    children: [
      {
        path: '/publication/:id',
        component: () => import('../views/PublicationLayout.vue'),
        children: [
          {
            path: '',
            name: 'workbench',
            component: () => import('../views/WorkbenchView.vue'),
            props: route => ({ publicationId: Number(route.params.id) }),
            meta: { fullBleed: true },
          },
          {
            path: 'gallery',
            name: 'publication-gallery',
            component: () => import('../views/PublicationGalleryView.vue'),
            props: route => ({ publicationId: Number(route.params.id) }),
          },
          {
            path: 'stats',
            name: 'publication-stats',
            component: () => import('../views/PublicationStatsView.vue'),
            props: route => ({ publicationId: Number(route.params.id) }),
          },
          {
            path: 'activity',
            name: 'publication-activity',
            component: () => import('../views/PublicationActivityView.vue'),
            props: route => ({ publicationId: Number(route.params.id) }),
          },
          {
            path: 'timeline',
            name: 'publication-timeline',
            component: () => import('../views/TimelineView.vue'),
            props: route => ({ publicationId: Number(route.params.id) }),
          },
        ],
      },
      {
        path: '/book-editor/publication/:publicationId',
        name: 'book-editor-publication',
        component: () => import('../views/BookEditorView.vue'),
        meta: { requiresAuth: true, fullBleed: true },
      },
      {
        path: '/dashboard/admin/publications/:pubId/accounts',
        name: 'admin-accounts',
        component: () => import('../views/AdminAccountsView.vue'),
        props: route => ({ pubId: Number(route.params.pubId) }),
        meta: { admin: true },
      },
      {
        path: '/dashboard/admin/publications/:pubId/reviews',
        name: 'admin-reviews',
        component: () => import('../views/AdminReviewView.vue'),
        props: route => ({ pubId: Number(route.params.pubId) }),
        meta: { admin: true },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundView,
    meta: { public: true },
  },
]

const router = createRouter({
  history: isDemoMode() ? createWebHashHistory(import.meta.env.BASE_URL) : createWebHistory(),
  routes,
})

router.beforeEach(async to => {
  if (isDesktopMode()) {
    if (!getToken()) {
      await bootstrapAuthSession()
    }
    if (
      to.name === 'landing' ||
      to.name === 'login' ||
      to.name === 'register' ||
      to.name === 'profile-edit' ||
      to.meta.admin
    ) {
      return { name: 'publications' }
    }
    if (to.name === 'publication-activity') {
      return { name: 'workbench', params: { id: to.params.id } }
    }
    return
  }

  let loggedIn = !!getToken()

  if (!loggedIn && (!to.meta.public || to.name === 'login')) {
    await bootstrapAuthSession()
    loggedIn = !!getToken()
  }

  if (!loggedIn && !to.meta.public) {
    return { name: 'login' }
  }

  if (loggedIn && to.name === 'login') {
    return { name: 'dashboard' }
  }

  if (to.meta.admin && !isAdmin()) {
    return { name: 'dashboard' }
  }
})

export default router

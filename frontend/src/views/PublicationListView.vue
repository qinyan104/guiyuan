<script setup lang="ts">
import { BookMarked, Loader2, Plus } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { redeemClaimInvite } from '../api/claim'
import { isDesktopMode } from '../api/desktopMode'
import { getUserErrorMessage } from '../api/http'
import {
  createPublication,
  deletePublication,
  listPublications,
  updatePublicationMetadata,
  type PublicationSummary,
} from '../api/publication'
import BaseButton from '../components/BaseButton.vue'
import BaseDialog from '../components/BaseDialog.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import CollaboratorManager from '../components/CollaboratorManager.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackStrip from '../components/FeedbackStrip.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import PublicationArchiveSection from '../components/PublicationArchiveSection.vue'
import PublicationTemplateSection from '../components/PublicationTemplateSection.vue'
import ShareLinkManager from '../components/ShareLinkManager.vue'
import { useFeedback } from '../composables/useFeedback'
import { useToast } from '../composables/useToast'
import { builtinSamples } from '../data/builtinDynastySamples'
import { blankPublication, defaultSettings } from '../data/sampleFamily'
import { usePinnedPublications } from '../features/publications/pinnedPublications'
import { usePublicationListFilters } from '../features/publications/usePublicationListFilters'
import { useActivePublicationStore } from '../stores/activePublication'
import { useLexiconStore } from '../stores/lexicon'
import type { PublicationInfo } from '../types/family'

const route = useRoute()
const router = useRouter()
const feedback = useFeedback()
const { showToast } = useToast()
const lexiconStore = useLexiconStore()
const activePublicationStore = useActivePublicationStore()
const lexicon = computed(() => lexiconStore.lexicon)

const publications = ref<PublicationSummary[]>([])
const loading = ref(true)
const showCreateDialog = ref(false)
const newTitle = ref('')
const newSubtitle = ref('')

const showEditDialog = ref(false)
const editingId = ref<number | null>(null)
const editingRevision = ref<number>(0)
const editForm = ref({
  title: '',
  subtitle: '',
  description: '',
  ancestralOrigin: '',
  hallName: '',
  familyMotto: '',
})

const deleteConfirmId = ref<number | null>(null)
const deleteTarget = computed(() => publications.value.find(p => p.id === deleteConfirmId.value) ?? null)
const deletingId = ref<number | null>(null)
const saving = ref(false)
const creating = ref(false)
const showShareDialog = ref(false)
const shareDialogPubId = ref<number | null>(null)
const showCollabDialog = ref(false)
const collabDialogPubId = ref<number | null>(null)
const showRedeemDialog = ref(false)
const redeemCode = ref('')
const redeeming = ref(false)
const dialogError = ref('')

const activeSection = ref<'archive' | 'templates'>(route.query.tab === 'templates' ? 'templates' : 'archive')
/** 从首页「导入已有家谱」进来时，先说明导入必须在族谱内进行，并给出创建入口 */
const importIntent = computed(() => route.query.intent === 'import')
const pinnedOnly = ref(false)
const { pinnedIds, togglePin, sortWithPinnedFirst } = usePinnedPublications()
const { searchQuery, sortBy, sortOptions, filteredPublications } = usePublicationListFilters(publications)

const activePinnedIds = computed(() => {
  const existing = new Set(publications.value.map(p => p.id))
  return pinnedIds.value.filter(id => existing.has(id))
})

const displayedPublications = computed(() => {
  const ordered = sortWithPinnedFirst(filteredPublications.value)
  if (!pinnedOnly.value) return ordered
  return ordered.filter(p => activePinnedIds.value.includes(p.id))
})

function handleTogglePin(pubId: number) {
  const nowPinned = togglePin(pubId)
  if (activePinnedIds.value.length === 0) {
    pinnedOnly.value = false
  }
  showToast(nowPinned ? '已置顶该族谱' : '已取消置顶', 'success')
}

watch(
  () => route.query.tab,
  tab => {
    if (tab === 'templates') activeSection.value = 'templates'
    else if (tab === 'archive') activeSection.value = 'archive'
  },
)

async function loadPublications() {
  loading.value = true
  try {
    publications.value = await listPublications()
    activePublicationStore.syncPublications(publications.value)
  } catch (err) {
    publications.value = []
    feedback.setError('加载族谱列表失败: ' + getUserErrorMessage(err, '未知错误'))
  } finally {
    loading.value = false
  }
}

onMounted(loadPublications)

const openingId = ref<number | null>(null)

async function openPublication(id: number) {
  if (openingId.value !== null) return
  openingId.value = id
  activePublicationStore.setActivePublication(id)
  try {
    await router.push({ name: 'workbench', params: { id } })
  } catch {
    openingId.value = null
  }
}

async function openBookEditor(pubId: number) {
  if (openingId.value !== null) return
  openingId.value = pubId
  activePublicationStore.setActivePublication(pubId)
  try {
    await router.push({ name: 'book-editor-publication', params: { publicationId: pubId } })
  } catch {
    openingId.value = null
  }
}

function openActivity(pubId: number) {
  activePublicationStore.setActivePublication(pubId)
  router.push({ name: 'publication-activity', params: { id: pubId } })
}

function openStats(pubId: number) {
  activePublicationStore.setActivePublication(pubId)
  router.push({ name: 'publication-stats', params: { id: pubId } })
}

function previewSample(sampleId: string) {
  router.push({ name: 'sample-preview', params: { sampleId } })
}

function openEditDialog(pub: PublicationSummary) {
  dialogError.value = ''
  editingId.value = pub.id
  editingRevision.value = pub.revision
  editForm.value = {
    title: pub.title || '',
    subtitle: pub.subtitle || '',
    description: pub.info?.description || '',
    ancestralOrigin: pub.info?.ancestralOrigin || '',
    hallName: pub.info?.hallName || '',
    familyMotto: pub.info?.familyMotto || '',
  }
  showEditDialog.value = true
}

async function handleEditSave() {
  if (!editingId.value || saving.value) return
  saving.value = true

  const title = editForm.value.title.trim() || '未命名族谱'
  const subtitle = editForm.value.subtitle.trim()
  const info: PublicationInfo = {
    description: editForm.value.description.trim(),
    ancestralOrigin: editForm.value.ancestralOrigin.trim(),
    hallName: editForm.value.hallName.trim(),
    familyMotto: editForm.value.familyMotto.trim(),
  }

  try {
    await updatePublicationMetadata(editingId.value, editingRevision.value, title, subtitle, info)
    showEditDialog.value = false
    await loadPublications()
  } catch (err: unknown) {
    dialogError.value = '保存失败: ' + getUserErrorMessage(err, '未知错误')
  } finally {
    saving.value = false
  }
}

async function handleCreate() {
  if (creating.value) return
  creating.value = true
  const title = newTitle.value.trim() || '未命名族谱'
  const subtitle = newSubtitle.value.trim()
  try {
    const id = await createPublication({ ...blankPublication, title, subtitle }, defaultSettings, title)
    activePublicationStore.setActivePublication(id)
    void activePublicationStore.loadPublications(true)
    showCreateDialog.value = false
    newTitle.value = ''
    newSubtitle.value = ''
    router.push({ name: 'workbench', params: { id } })
  } catch (err: unknown) {
    dialogError.value = '创建失败: ' + getUserErrorMessage(err, '未知错误')
  } finally {
    creating.value = false
  }
}

function openShareDialog(pubId: number) {
  shareDialogPubId.value = pubId
  showShareDialog.value = true
}

function openCollabDialog(pubId: number) {
  collabDialogPubId.value = pubId
  showCollabDialog.value = true
}

async function handleDelete(id: number) {
  if (deletingId.value) return
  deletingId.value = id
  try {
    await deletePublication(id)
    publications.value = publications.value.filter(p => p.id !== id)
    activePublicationStore.syncPublications(publications.value)
    deleteConfirmId.value = null
    showToast('族谱已删除', 'success')
  } catch (err: unknown) {
    feedback.setError('删除失败: ' + getUserErrorMessage(err, '未知错误'))
  } finally {
    deletingId.value = null
  }
}

async function handleRedeemClaimCode() {
  const code = redeemCode.value.trim()
  if (!code || redeeming.value) return
  redeeming.value = true
  try {
    const res = await redeemClaimInvite(code)
    redeemCode.value = ''
    showRedeemDialog.value = false
    publications.value = await listPublications()
    activePublicationStore.syncPublications(publications.value)
    feedback.setStatus(`已成功认领「${res.personName}」，现在可以打开族谱查看与修订。`)
  } catch (err: unknown) {
    dialogError.value = '认领码兑换失败: ' + getUserErrorMessage(err, '请检查认领码是否有效')
  } finally {
    redeeming.value = false
  }
}

const cloningSampleId = ref<string | null>(null)

async function handleViewSample(sample: (typeof builtinSamples)[0]) {
  if (cloningSampleId.value) return
  cloningSampleId.value = sample.id

  const baseTitle = sample.publication.title || sample.label
  try {
    const id = await createPublication(sample.publication, defaultSettings, baseTitle + ' (副本)')
    activePublicationStore.setActivePublication(id)
    void activePublicationStore.loadPublications(true)
    router.push({ name: 'workbench', params: { id } })
  } catch (err: unknown) {
    if (import.meta.env.DEV) console.error('[template clone] failed:', err)
    feedback.setError('创建失败: ' + getUserErrorMessage(err, '未知错误'))
  } finally {
    cloningSampleId.value = null
  }
}
</script>

<template>
  <div class="tone-pub-list relative w-full">
    <div v-if="openingId !== null" class="view-top-progress fixed inset-x-0 top-0 h-0.5 overflow-hidden" aria-hidden="true">
      <div class="view-top-progress__bar h-full w-1/2" />
    </div>

    <FeedbackStrip :statusMessage="feedback.statusMessage.value" :errorMessage="feedback.errorMessage.value" @dismiss="feedback.dismiss" />

    <PoeticHeader
      :title="lexicon.publications.headerTitle"
      :badge="!loading ? `${publications.length} 部` : undefined"
    >
      <template #extra>
        <BaseButton v-if="!isDesktopMode()" variant="ghost" size="sm" @click="dialogError = ''; showRedeemDialog = true">
          输入认领码
        </BaseButton>
        <BaseButton variant="primary" size="sm" @click="dialogError = ''; showCreateDialog = true">
          <Plus :stroke-width="1.5" class="size-3.5" />
          {{ lexicon.publications.createBtn }}
        </BaseButton>
      </template>
    </PoeticHeader>

    <div v-if="loading" class="flex items-center justify-center gap-2.5 py-24 text-sm text-[var(--tone-ink-faint)]">
      <Loader2 :stroke-width="1.5" class="size-4 animate-spin" />
      <span>{{ lexicon.publications.loadingText }}</span>
    </div>

    <div v-else class="flex flex-col gap-6">
      <!-- 我的族谱 / 官方范本（谱例馆）双标签切换 -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div class="inline-flex h-9 items-center rounded-lg bg-muted p-0.5" role="tablist" aria-label="族谱库视图">
          <button
            type="button"
            role="tab"
            :aria-selected="activeSection === 'archive'"
            class="tone-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 text-xs transition-colors"
            :class="
              activeSection === 'archive'
                ? 'bg-background font-semibold text-foreground shadow-xs'
                : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
            "
            @click="activeSection = 'archive'"
          >
            <span>我的族谱</span>
            <span class="tabular-nums opacity-70">{{ publications.length }}</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeSection === 'templates'"
            class="tone-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 text-xs transition-colors"
            :class="
              activeSection === 'templates'
                ? 'bg-background font-semibold text-foreground shadow-xs'
                : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
            "
            @click="activeSection = 'templates'"
          >
            <BookMarked :stroke-width="1.5" class="size-3.5" />
            <span>官方范本</span>
            <span class="tabular-nums opacity-70">{{ builtinSamples.length }}</span>
          </button>
        </div>
      </div>

      <template v-if="activeSection === 'archive'">
        <!-- 导入入口说明：导入发生在族谱画布内，这里给出先创建族谱的直达入口 -->
        <div
          v-if="importIntent"
          data-slot="import-hint"
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3.5 py-3"
        >
          <div class="min-w-0">
            <div class="text-sm font-medium text-foreground">
              {{ isDesktopMode() ? '导入已有家谱（JSON）' : '导入已有家谱（JSON / GEDCOM）' }}
            </div>
            <p class="mt-0.5 mb-0 text-xs leading-relaxed text-muted-foreground">
              {{
                isDesktopMode()
                  ? '导入需要在族谱画布内进行：先创建或打开一部族谱，再从画布顶部的「导入」选择 JSON 文件。'
                  : '导入需要在族谱画布内进行：先创建或打开一部族谱，再从画布顶部的「导入」选择 JSON 或 GEDCOM 文件。'
              }}
            </p>
          </div>
          <BaseButton variant="primary" size="sm" @click="dialogError = ''; showCreateDialog = true">
            <Plus :stroke-width="1.5" class="size-3.5" />
            先创建族谱
          </BaseButton>
        </div>

        <BaseEmptyState
          v-if="publications.length === 0"
          :seal="lexicon.publications.soul"
          size="lg"
          :title="lexicon.publications.emptyTitle"
          :description="lexicon.publications.emptyDesc"
        >
          <div class="flex flex-wrap items-center justify-center gap-2">
            <BaseButton variant="primary" @click="dialogError = ''; showCreateDialog = true">{{ lexicon.publications.createBtn }}</BaseButton>
            <BaseButton variant="secondary" @click="activeSection = 'templates'">浏览官方范本</BaseButton>
          </div>
        </BaseEmptyState>

        <PublicationArchiveSection
          v-else
          :title="lexicon.publications.archiveSectionTitle"
          :publications="publications"
          :filteredPublications="displayedPublications"
          :pinnedIds="activePinnedIds"
          :pinnedOnly="pinnedOnly"
          :searchQuery="searchQuery"
          :sortBy="sortBy"
          :sortOptions="sortOptions"
          :openingId="openingId"
          :deletingId="deletingId"
          @update:search-query="searchQuery = $event"
          @update:sort-by="sortBy = $event"
          @update:pinned-only="pinnedOnly = $event"
          @toggle-pin="handleTogglePin"
          @open="openPublication"
          @open-book-editor="openBookEditor"
          @open-activity="openActivity"
          @open-stats="openStats"
          @edit="openEditDialog"
          @open-collaborators="openCollabDialog"
          @open-share="openShareDialog"
          @request-delete="deleteConfirmId = $event"
        />
      </template>

      <!-- 官方范本（谱例馆）：独立平铺展示，支持预览与一键以此建谱 -->
      <PublicationTemplateSection
        v-else
        flat
        :samples="builtinSamples"
        :expanded="true"
        :cloningSampleId="cloningSampleId"
        :title="lexicon.publications.templateSectionTitle"
        @update:expanded="() => {}"
        @preview="previewSample"
        @clone="handleViewSample"
      />
    </div>

    <!-- 认领码兑换弹窗（避免内联撑开导致列表跳动） -->
    <BaseDialog :visible="showRedeemDialog" title="输入人物认领码" maxWidth="420px" @update:visible="showRedeemDialog = $event">
      <FeedbackStrip v-if="dialogError" :errorMessage="dialogError" @dismiss="dialogError = ''" />
      <div class="flex flex-col gap-3">
        <p class="m-0 text-sm text-[var(--tone-ink-muted)]">输入族谱管理者提供的 8 位认领码，关联对应人物档案并获得协同权限。</p>
        <div class="flex flex-col gap-1.5">
          <Label for="pub-redeem-code">认领码</Label>
          <Input
            id="pub-redeem-code"
            v-model="redeemCode"
            type="text"
            placeholder="请输入 8 位认领码"
            @keyup.enter="handleRedeemClaimCode"
          />
        </div>
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="showRedeemDialog = false">取消</BaseButton>
        <BaseButton variant="primary" :disabled="redeeming || !redeemCode.trim()" @click="handleRedeemClaimCode">
          {{ redeeming ? '兑换中...' : '确认认领' }}
        </BaseButton>
      </template>
    </BaseDialog>

    <!-- 新建族谱弹窗 -->
    <BaseDialog :visible="showCreateDialog" :title="lexicon.publications.createModalTitle" maxWidth="460px" @update:visible="showCreateDialog = $event">
      <FeedbackStrip v-if="dialogError" :errorMessage="dialogError" @dismiss="dialogError = ''" />
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-1.5">
          <Label for="create-pub-title">宗谱名称</Label>
          <Input id="create-pub-title" v-model="newTitle" type="text" placeholder="例: 陇西李氏世系图" @keyup.enter="handleCreate" />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="create-pub-subtitle">修谱卷号</Label>
          <Input id="create-pub-subtitle" v-model="newSubtitle" type="text" placeholder="例: 丙午年重修版" @keyup.enter="handleCreate" />
        </div>
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="showCreateDialog = false">取消</BaseButton>
        <BaseButton variant="primary" :disabled="creating" @click="handleCreate">
          {{ creating ? '创建中...' : lexicon.publications.createModalSubmit }}
        </BaseButton>
      </template>
    </BaseDialog>

    <!-- 编辑属性弹窗 -->
    <BaseDialog :visible="showEditDialog" :title="lexicon.publications.editModalTitle" maxWidth="640px" @update:visible="showEditDialog = $event">
      <FeedbackStrip v-if="dialogError" :errorMessage="dialogError" @dismiss="dialogError = ''" />
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <Label for="edit-pub-title">宗谱名称</Label>
          <Input id="edit-pub-title" v-model="editForm.title" type="text" />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="edit-pub-subtitle">修谱卷号</Label>
          <Input id="edit-pub-subtitle" v-model="editForm.subtitle" type="text" />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="edit-pub-origin">郡望 / 祖籍</Label>
          <Input id="edit-pub-origin" v-model="editForm.ancestralOrigin" type="text" placeholder="例: 陇西 / 颍川" />
        </div>
        <div class="flex flex-col gap-1.5">
          <Label for="edit-pub-hall">家族堂号</Label>
          <Input id="edit-pub-hall" v-model="editForm.hallName" type="text" placeholder="例: 三槐堂、崇本堂" />
        </div>
        <div class="flex flex-col gap-1.5 sm:col-span-2">
          <Label for="edit-pub-motto">传世家训</Label>
          <Textarea id="edit-pub-motto" v-model="editForm.familyMotto" rows="2" placeholder="例: 诗书传家，忠厚继世" />
        </div>
        <div class="flex flex-col gap-1.5 sm:col-span-2">
          <Label for="edit-pub-desc">宗谱总序</Label>
          <Textarea id="edit-pub-desc" v-model="editForm.description" rows="3" placeholder="记述家族源流与修谱历程..." />
        </div>
      </div>
      <template #footer>
        <BaseButton variant="ghost" @click="showEditDialog = false">放弃修改</BaseButton>
        <BaseButton variant="primary" :disabled="saving" @click="handleEditSave">
          {{ saving ? '保存中...' : lexicon.publications.editModalSubmit }}
        </BaseButton>
      </template>
    </BaseDialog>

    <!-- 协作者管理弹窗 -->
    <BaseDialog :visible="showCollabDialog && Boolean(collabDialogPubId)" title="协作者管理" maxWidth="640px" @update:visible="showCollabDialog = $event">
      <CollaboratorManager v-if="collabDialogPubId" :publicationId="collabDialogPubId" />
    </BaseDialog>

    <!-- 分享链接管理弹窗 -->
    <BaseDialog :visible="showShareDialog && Boolean(shareDialogPubId)" title="分享链接管理" maxWidth="540px" @update:visible="showShareDialog = $event">
      <ShareLinkManager v-if="shareDialogPubId" :publicationId="shareDialogPubId" />
    </BaseDialog>

    <!-- 删除族谱确认弹窗 -->
    <ConfirmDialog
      :modelValue="deleteTarget !== null"
      title="确认删除族谱"
      :message="deleteTarget ? `确定要删除「${deleteTarget.title}」吗？删除后该族谱及世系数据将无法恢复。` : ''"
      confirmLabel="确认删除"
      tone="danger"
      @confirm="deleteTarget && handleDelete(deleteTarget.id)"
      @cancel="deleteConfirmId = null"
      @update:model-value="(v: boolean) => { if (!v) deleteConfirmId = null }"
    />
  </div>
</template>

<style scoped>
.tone-pub-list {
  font-family: var(--tone-font-sans);
  color: var(--tone-ink);
}

.view-top-progress {
  z-index: var(--tone-z-tooltip);
  background-color: var(--tone-bg-muted);
}

.view-top-progress__bar {
  background-color: var(--tone-ink);
  animation: top-scan 1.2s infinite ease-in-out;
}

@keyframes top-scan {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(200%);
  }
}
</style>

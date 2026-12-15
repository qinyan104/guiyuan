<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'
import { Trash2, User, X } from 'lucide-vue-next'
import { useFocusTrap } from '../composables/useFocusTrap'
import { usePersonPhoto } from '../composables/usePersonPhoto'
import { useFeedback } from '../composables/useFeedback'
import FeedbackStrip from '../components/FeedbackStrip.vue'
import BranchMountManager from './BranchMountManager.vue'
import BranchSyncPanel from './BranchSyncPanel.vue'
import AppSelect from './AppSelect.vue'
import BaseButton from './BaseButton.vue'
import BaseTag from './BaseTag.vue'
import PersonBasicInfoSection from './PersonBasicInfoSection.vue'
import PersonRelativesSection, { type ChildOrderItem, type ParentFamilyItem } from './PersonRelativesSection.vue'
import type { ChildRelationType, FamilyBranchMode, Gender, Person } from '../types/family'
import { createClaimInvite } from '../api/claim'
import { uploadPhoto, getPhotoUrl } from '../api/photo'

interface PersonDetailItem {
  label: string
  value: string
}

type EditablePersonField =
  | 'name'
  | 'birth'
  | 'death'
  | 'birthYear'
  | 'deathYear'
  | 'birthCalendar'
  | 'deathCalendar'
  | 'age'
  | 'titleName'
  | 'clan'
  | 'note'
  | 'avatarUrl'

const feedback = useFeedback()

const props = defineProps<{
  open: boolean
  person: Person
  publicationId: number | null
  suggestion: string
  lineageSuggestion: string
  details: PersonDetailItem[]
  spouse: Person | null
  extraSpouses?: Person[]
  parents: Person[]
  parentFamilies?: ParentFamilyItem[]
  children: Person[]
  childItems: ChildOrderItem[]
  canAddSpouse: boolean
  hasCompleteParents: boolean
  canSwapAdults: boolean
  isSelectedBranchFocused: boolean
  canSetBranchMode: boolean
  branchMode: FamilyBranchMode | ''
  parentActionLabel: string
  branchActionLabel: string
  kinshipLabel?: string | null
  allPeople?: Person[]
}>()

const photoUrl = usePersonPhoto(
  () => props.person.avatarUrl,
  () => props.open,
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select-person', id: string): void
  (e: 'add-spouse'): void
  (e: 'add-remarriage-spouse'): void
  (e: 'link-existing-spouse', p: { spousePersonId: string; remarried?: boolean }): void
  (e: 'add-child', g: Gender): void
  (e: 'add-children-batch', rawInput: string): void
  (e: 'add-parents'): void
  (e: 'reparent-person', targetParentPersonId: string): void
  (e: 'merge-person', targetPersonId: string): void
  (e: 'remove-spouse'): void
  (e: 'remove-parents'): void
  (e: 'focus-branch'): void
  (e: 'update-branch-mode', m: FamilyBranchMode): void
  (e: 'swap-partners'): void
  (e: 'move-child', p: { childId: string; direction: -1 | 1 }): void
  (e: 'set-child-relation', p: { childId: string; relationType: ChildRelationType }): void
  (e: 'set-primary-parent-family', familyId: string): void
  (e: 'update-person-field', p: { field: EditablePersonField; value: string | number | undefined }): void
  (e: 'update-person-gender', g: Gender): void
  (e: 'apply-note-suggestion', v: string): void
  (e: 'delete-person'): void
}>()

const dialogRef = ref<HTMLElement | null>(null)
const openRef = toRef(props, 'open')
useFocusTrap(dialogRef, openRef, () => emit('close'))

const mergePickerOpen = ref(false)
const mergeTargetId = ref('')
watch(
  () => props.person.id,
  () => {
    mergePickerOpen.value = false
    mergeTargetId.value = ''
  },
)

function submitMergePerson() {
  if (!mergeTargetId.value) return
  emit('merge-person', mergeTargetId.value)
  mergePickerOpen.value = false
  mergeTargetId.value = ''
}

function updatePersonField(field: EditablePersonField, event: Event) {
  const target = event.target as HTMLInputElement
  emit('update-person-field', { field, value: target.value })
}

function handleUploadAvatarClick(e: MouseEvent) {
  const container = (e.currentTarget as HTMLElement)?.closest('.ped-avatar-container')
  const fileInput = container?.querySelector<HTMLInputElement>('.ped-avatar-file-input')
  fileInput?.click()
}

async function handleUploadAvatar(event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.files?.length) return
  const file = input.files[0]
  if (file.size > 5 * 1024 * 1024) {
    feedback.errorMessage.value = '照片过大，请上传 5MB 以内的文件'
    return
  }
  if (!file.type.startsWith('image/')) {
    feedback.errorMessage.value = '仅支持图片文件'
    return
  }
  if (!props.publicationId) {
    feedback.errorMessage.value = '请先保存族谱到服务器后再上传照片'
    return
  }
  try {
    const pid = await uploadPhoto(props.person.id, props.publicationId, file)
    emit('update-person-field', { field: 'avatarUrl', value: getPhotoUrl(pid) })
  } catch {
    feedback.errorMessage.value = '上传失败'
  }
}

const claimInviteCode = ref('')
const claimInviteLoading = ref(false)

watch(
  () => props.person.id,
  () => {
    claimInviteCode.value = ''
  },
)

async function handleCreateClaimInvite() {
  if (!props.publicationId || !props.person.dbId) return
  claimInviteLoading.value = true
  try {
    const invite = await createClaimInvite(props.publicationId, props.person.dbId)
    claimInviteCode.value = invite.code
    feedback.statusMessage.value = `已生成认领码：${invite.code}`
  } catch (err) {
    feedback.errorMessage.value = err instanceof Error ? err.message : '生成认领码失败'
  } finally {
    claimInviteLoading.value = false
  }
}

async function copyClaimInviteCode() {
  if (!claimInviteCode.value) return
  try {
    await navigator.clipboard.writeText(claimInviteCode.value)
    feedback.statusMessage.value = '认领码已复制到剪贴板'
  } catch {
    feedback.statusMessage.value = `认领码：${claimInviteCode.value}`
  }
}

async function copyClaimInviteLink() {
  if (!claimInviteCode.value) return
  const url = `${window.location.origin}/register?claimCode=${encodeURIComponent(claimInviteCode.value)}`
  try {
    await navigator.clipboard.writeText(url)
    feedback.statusMessage.value = '认领链接已复制到剪贴板'
  } catch {
    feedback.statusMessage.value = `认领链接：${url}`
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open) {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <FeedbackStrip
    :errorMessage="feedback.errorMessage.value"
    :statusMessage="feedback.statusMessage.value"
    @dismiss="feedback.dismiss"
  />
  <Teleport to="body">
    <Transition name="ped-fade">
      <div
        v-if="open"
        class="fixed inset-0 z-[1000] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs sm:p-5"
        @click.self="$emit('close')"
      >
        <article
          ref="dialogRef"
          class="flex max-h-[88vh] w-[min(860px,92vw)] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl outline-none"
          role="dialog"
          aria-modal="true"
          aria-label="编辑人物"
          tabindex="-1"
          @click.stop
        >
          <!-- Header -->
          <header class="flex shrink-0 items-center justify-between border-b border-border bg-card px-6 py-4">
            <h3 class="m-0 text-base font-semibold text-foreground">编辑人物</h3>
            <button
              type="button"
              class="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="关闭 (Esc)"
              aria-label="关闭"
              @click="$emit('close')"
            >
              <X class="size-4" />
            </button>
          </header>

          <!-- Main Body: Two Columns -->
          <div class="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
            <!-- Left Sidebar: Avatar, Name, Context Tags -->
            <div
              class="flex w-full shrink-0 flex-col items-center justify-center gap-4 border-b border-border bg-muted/30 px-5 py-6 md:w-60 md:overflow-y-auto md:border-b-0 md:border-r"
            >
              <div class="ped-avatar-container flex flex-col items-center gap-1.5">
                <label
                  class="relative inline-flex shrink-0 cursor-pointer items-center justify-center overflow-hidden transition-colors"
                  :class="
                    person.avatarUrl
                      ? 'max-h-[140px] max-w-[140px] rounded-xl'
                      : 'size-24 rounded-xl border border-dashed border-border bg-card hover:border-primary/40 hover:bg-muted/60'
                  "
                  title="点击上传/更换人物照片"
                >
                  <img
                    v-if="photoUrl"
                    :src="photoUrl"
                    class="ped-avatar-img block max-h-[140px] max-w-[140px] rounded-xl object-contain"
                    alt="人物照片"
                  />
                  <div v-else class="flex flex-col items-center gap-1 text-muted-foreground">
                    <User class="size-7" />
                    <span class="text-[11px]">{{ person.avatarUrl ? '点击更换照片' : '上传照片' }}</span>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    class="ped-avatar-file-input absolute inset-0 cursor-pointer opacity-0"
                    @change="handleUploadAvatar"
                  />
                </label>
                <button
                  v-if="person.avatarUrl"
                  type="button"
                  class="cursor-pointer rounded-full border-0 bg-transparent px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  @click="handleUploadAvatarClick"
                >
                  更换照片
                </button>
              </div>

              <div class="flex w-full flex-col items-center gap-1.5">
                <input
                  :value="person.name"
                  data-plain
                  type="text"
                  class="w-full border-0 border-b-2 border-transparent bg-transparent py-1 text-center text-2xl font-bold text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary"
                  placeholder="姓名"
                  @input="updatePersonField('name', $event)"
                />

                <div v-if="kinshipLabel || lineageSuggestion" class="mt-1 flex flex-wrap justify-center gap-1.5">
                  <BaseTag v-if="kinshipLabel" size="sm" variant="accent" pill>{{ kinshipLabel }}</BaseTag>
                  <BaseTag v-if="lineageSuggestion" size="sm" outlined pill>{{ lineageSuggestion }}</BaseTag>
                </div>
              </div>
            </div>

            <!-- Right Content: Form Sections -->
            <div class="flex min-w-0 flex-1 flex-col gap-4 p-5 sm:p-6 md:overflow-y-auto">
              <!-- Group 1: Basic Info -->
              <section class="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                <div class="border-b border-border pb-2 text-xs font-semibold text-foreground">基本信息</div>
                <PersonBasicInfoSection
                  :person="person"
                  @update-person-field="$emit('update-person-field', $event)"
                  @update-person-gender="$emit('update-person-gender', $event)"
                />
              </section>

              <!-- Group 2: Relatives -->
              <section class="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                <div class="border-b border-border pb-2 text-xs font-semibold text-foreground">亲属关系</div>
                <PersonRelativesSection
                  :spouse="spouse"
                  :extraSpouses="extraSpouses"
                  :parents="parents"
                  :parentFamilies="parentFamilies"
                  :children="children"
                  :childItems="childItems"
                  :canAddSpouse="canAddSpouse"
                  :hasCompleteParents="hasCompleteParents"
                  :parentActionLabel="parentActionLabel"
                  :allPeople="allPeople"
                  :currentPersonId="person.id"
                  @select-person="$emit('select-person', $event)"
                  @add-spouse="$emit('add-spouse')"
                  @add-remarriage-spouse="$emit('add-remarriage-spouse')"
                  @link-existing-spouse="$emit('link-existing-spouse', $event)"
                  @add-child="$emit('add-child', $event)"
                  @add-children-batch="$emit('add-children-batch', $event)"
                  @add-parents="$emit('add-parents')"
                  @reparent-person="$emit('reparent-person', $event)"
                  @remove-spouse="$emit('remove-spouse')"
                  @remove-parents="$emit('remove-parents')"
                  @move-child="$emit('move-child', $event)"
                  @set-child-relation="$emit('set-child-relation', $event)"
                  @set-primary-parent-family="$emit('set-primary-parent-family', $event)"
                />
              </section>

              <!-- Group 3: Branch Settings -->
              <section class="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                <div class="border-b border-border pb-2 text-xs font-semibold text-foreground">支系设置</div>
                <div class="flex flex-wrap gap-2">
                  <BaseButton
                    size="sm"
                    variant="secondary"
                    :disabled="isSelectedBranchFocused"
                    @click="$emit('focus-branch')"
                  >
                    {{ branchActionLabel }}
                  </BaseButton>
                  <BaseButton
                    v-if="canSetBranchMode"
                    size="sm"
                    :variant="branchMode === 'married-out' ? 'primary' : 'secondary'"
                    @click="$emit('update-branch-mode', 'married-out')"
                  >
                    外嫁
                  </BaseButton>
                  <BaseButton
                    v-if="canSetBranchMode"
                    size="sm"
                    :variant="branchMode === 'uxorilocal' ? 'primary' : 'secondary'"
                    @click="$emit('update-branch-mode', 'uxorilocal')"
                  >
                    招婿
                  </BaseButton>
                  <BaseButton
                    v-if="allPeople && allPeople.length > 1"
                    size="sm"
                    :variant="mergePickerOpen ? 'primary' : 'secondary'"
                    @click="mergePickerOpen = !mergePickerOpen"
                  >
                    合并重复
                  </BaseButton>
                </div>

                <div v-if="mergePickerOpen && allPeople" class="flex flex-wrap items-center gap-2 pt-1">
                  <AppSelect
                    v-model="mergeTargetId"
                    class="min-w-0 flex-1"
                    aria-label="合并目标人物"
                    placeholder="将当前人物合并到目标人物..."
                    :options="[
                      { value: '', label: '将当前人物合并到目标人物...' },
                      ...allPeople
                        .filter(p => p.id !== person.id)
                        .map(cand => ({
                          value: cand.id,
                          label: `${cand.name}${cand.birth ? `（${cand.birth}）` : ''}`,
                        })),
                    ]"
                  />
                  <BaseButton size="sm" variant="primary" :disabled="!mergeTargetId" @click="submitMergePerson">
                    确认合并
                  </BaseButton>
                </div>
              </section>

              <!-- Group 4: Notes & Branch Mount -->
              <section class="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                <div class="border-b border-border pb-2 text-xs font-semibold text-foreground">生平与注记</div>
                <label class="flex flex-col gap-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-medium text-muted-foreground">排行 / 注记</span>
                    <button
                      v-if="lineageSuggestion && person.note !== lineageSuggestion"
                      type="button"
                      class="cursor-pointer rounded-full border-0 bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted/80"
                      @click="$emit('apply-note-suggestion', lineageSuggestion)"
                    >
                      采纳「{{ lineageSuggestion }}」
                    </button>
                  </div>
                  <textarea
                    :value="person.note"
                    data-plain
                    rows="3"
                    class="w-full resize-y rounded-xl border border-transparent bg-muted px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
                    placeholder="例：长房长子、贡生、任职略历、墓葬所处等"
                    @input="updatePersonField('note', $event)"
                  />
                </label>

                <div class="my-1 h-px bg-border" />
                <BranchMountManager :person="person" :publicationId="publicationId" />
                <BranchSyncPanel :publicationId="publicationId" />

                <template v-if="publicationId && person.dbId && !person.deceased">
                  <div class="my-1 h-px bg-border" />
                  <div class="flex flex-wrap items-center gap-2">
                    <BaseButton
                      size="sm"
                      variant="secondary"
                      :disabled="claimInviteLoading"
                      @click="handleCreateClaimInvite"
                    >
                      {{ claimInviteLoading ? '生成中...' : '生成人物认领码' }}
                    </BaseButton>
                    <BaseButton
                      v-if="claimInviteCode"
                      size="sm"
                      variant="ghost"
                      title="点击复制认领码"
                      @click="copyClaimInviteCode"
                    >
                      认领码：<strong class="font-mono font-semibold">{{ claimInviteCode }}</strong>（点击复制）
                    </BaseButton>
                    <BaseButton
                      v-if="claimInviteCode"
                      size="sm"
                      variant="ghost"
                      title="点击复制免输码认领链接"
                      @click="copyClaimInviteLink"
                    >
                      复制认领链接
                    </BaseButton>
                  </div>
                </template>
              </section>

              <!-- Danger Zone -->
              <div class="flex justify-start pt-1">
                <BaseButton size="sm" variant="danger" @click="$emit('delete-person')">
                  <Trash2 class="size-3.5" />
                  <span>删除人物</span>
                </BaseButton>
              </div>
            </div>
          </div>

          <!-- Footer -->
          <footer class="flex shrink-0 items-center justify-end border-t border-border bg-card px-6 py-3.5">
            <BaseButton variant="primary" @click="$emit('close')">完成</BaseButton>
          </footer>
        </article>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ped-fade-enter-active,
.ped-fade-leave-active {
  transition: opacity var(--duration-fast) ease;
}

.ped-fade-enter-from,
.ped-fade-leave-to {
  opacity: 0;
}
</style>

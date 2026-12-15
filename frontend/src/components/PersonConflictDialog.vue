<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { PersonConflictState } from '../composables/usePublicationPersistence'
import { buildPersonConflictDiffRows } from '../features/conflict/personConflictDiff'
import BaseButton from './BaseButton.vue'
import BaseDialog from './BaseDialog.vue'

const props = withDefaults(
  defineProps<{
    visible: boolean
    conflict: PersonConflictState | null
    isReadOnly?: boolean
  }>(),
  { isReadOnly: false },
)

const emit = defineEmits<{
  'update:visible': [visible: boolean]
  acceptServer: []
  overwriteLocal: []
}>()

const rows = computed(() =>
  props.conflict ? buildPersonConflictDiffRows(props.conflict.localPersonSnapshot, props.conflict.serverPerson) : [],
)
</script>

<template>
  <BaseDialog
    :visible="visible && Boolean(conflict)"
    title="解决人物资料冲突"
    maxWidth="760px"
    @update:visible="emit('update:visible', $event)"
  >
    <template v-if="conflict">
      <p class="m-0 mb-2 text-sm leading-relaxed text-foreground break-words">
        <strong>{{ conflict.localPersonSnapshot.name || '未命名人物' }}</strong>的资料已被其他人修改，自动保存已暂停。
      </p>
      <p class="m-0 text-sm leading-relaxed text-muted-foreground">
        下方仅列出不同的资料字段。选择后只处理此人的资料，无需重新加载整谱。
      </p>
      <div
        v-if="rows.length"
        class="mt-5 max-h-[40vh] overflow-auto rounded-lg border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        role="region"
        aria-label="人物资料差异"
        tabindex="0"
      >
        <Table class="table-fixed">
          <caption class="caption-top px-3 py-2 text-left text-xs text-muted-foreground">
            人物资料差异（服务端版本 {{ conflict.personVersion }}）
          </caption>
          <TableHeader class="bg-secondary">
            <TableRow>
              <TableHead scope="col" class="w-[24%]">字段</TableHead>
              <TableHead scope="col">我的修改</TableHead>
              <TableHead scope="col">服务端最新</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="row in rows" :key="row.field">
              <th scope="row" class="bg-secondary/60 p-3 text-left align-top font-medium text-foreground whitespace-pre-wrap break-words">
                {{ row.label }}
              </th>
              <TableCell class="align-top whitespace-pre-wrap break-words">{{ row.localValue }}</TableCell>
              <TableCell class="align-top whitespace-pre-wrap break-words">{{ row.serverValue }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
      <p v-else class="mt-3 text-sm leading-relaxed text-muted-foreground">
        双方资料内容相同，可采用服务端最新版本继续编辑。
      </p>
      <p class="mt-4 mb-0 text-sm leading-relaxed text-muted-foreground">
        采用服务端最新会替换此人的本地资料；保留我的修改并覆盖会将此人的当前全部资料保存到最新版本上。
      </p>
      <p v-if="isReadOnly" class="mt-2 mb-0 text-sm text-muted-foreground">
        当前为只读模式，无法处理资料冲突。
      </p>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2 sm:w-auto">
        <Button type="button" variant="outline" @click="emit('update:visible', false)">
          稍后处理
        </Button>
        <BaseButton data-testid="accept-server-person" :disabled="isReadOnly" @click="emit('acceptServer')">
          采用服务端最新
        </BaseButton>
        <BaseButton variant="primary" data-testid="overwrite-local-person" :disabled="isReadOnly" @click="emit('overwriteLocal')">
          保留我的修改并覆盖
        </BaseButton>
      </div>
    </template>
  </BaseDialog>
</template>

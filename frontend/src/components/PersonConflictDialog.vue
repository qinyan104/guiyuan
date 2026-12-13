<script setup lang="ts">
import { computed } from 'vue'
import type { PersonConflictState } from '../composables/usePublicationPersistence'
import { buildPersonConflictDiffRows } from '../features/conflict/personConflictDiff'
import BaseDialog from './BaseDialog.vue'
import BaseButton from './BaseButton.vue'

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
      <p class="person-conflict__intro">
        <strong>{{ conflict.localPersonSnapshot.name || '未命名人物' }}</strong>的资料已被其他人修改，自动保存已暂停。
      </p>
      <p class="person-conflict__hint">下方仅列出不同的资料字段。选择后只处理此人的资料，无需重新加载整谱。</p>
      <div
        v-if="rows.length"
        class="person-conflict__comparison"
        role="region"
        aria-label="人物资料差异"
        tabindex="0"
      >
        <table class="person-conflict__table">
          <caption>人物资料差异（服务端版本 {{ conflict.personVersion }}）</caption>
          <thead>
            <tr>
              <th scope="col">字段</th>
              <th scope="col">我的修改</th>
              <th scope="col">服务端最新</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.field">
              <th scope="row">{{ row.label }}</th>
              <td>{{ row.localValue }}</td>
              <td>{{ row.serverValue }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="person-conflict__hint">双方资料内容相同，可采用服务端最新版本继续编辑。</p>
      <p class="person-conflict__hint person-conflict__consequence">
        采用服务端最新会替换此人的本地资料；保留我的修改并覆盖会将此人的当前全部资料保存到最新版本上。
      </p>
      <p v-if="isReadOnly" class="person-conflict__hint">当前为只读模式，无法处理资料冲突。</p>
    </template>
    <template #footer>
      <div class="person-conflict__actions">
        <BaseButton
          variant="ghost"
          @click="emit('update:visible', false)"
        >
          稍后处理
        </BaseButton>
        <BaseButton
          data-testid="accept-server-person"
          :disabled="isReadOnly"
          @click="emit('acceptServer')"
        >
          采用服务端最新
        </BaseButton>
        <BaseButton
          variant="primary"
          data-testid="overwrite-local-person"
          :disabled="isReadOnly"
          @click="emit('overwriteLocal')"
        >
          保留我的修改并覆盖
        </BaseButton>
      </div>
    </template>
  </BaseDialog>
</template>

<style scoped>
.person-conflict__intro {
  margin: 0 0 8px;
  color: var(--color-neutral-9);
  font-size: var(--text-copy-14);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.person-conflict__hint {
  margin: 0;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-14);
  line-height: 1.6;
}

.person-conflict__comparison {
  max-height: 40vh;
  margin-top: 20px;
  overflow: auto;
}

.person-conflict__comparison:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.person-conflict__table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  color: var(--color-neutral-9);
  font-size: var(--text-copy-14);
  line-height: 1.6;
}

.person-conflict__table caption {
  padding-bottom: 8px;
  text-align: left;
  color: var(--color-neutral-7);
}

.person-conflict__table th,
.person-conflict__table td {
  padding: 12px;
  border: 1px solid var(--color-card-stroke);
  text-align: left;
  vertical-align: top;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.person-conflict__table thead,
.person-conflict__table tbody th {
  background: var(--color-neutral-2);
}

.person-conflict__table th:first-child {
  width: 24%;
}

.person-conflict__consequence {
  margin-top: 16px;
}

.person-conflict__actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 600px) {
  .person-conflict__comparison {
    max-height: 30vh;
  }

  .person-conflict__table th,
  .person-conflict__table td {
    padding: 8px;
  }

  .person-conflict__actions,
  .person-conflict__actions :deep(.base-btn) {
    width: 100%;
  }
}
</style>

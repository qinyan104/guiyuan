<script setup lang="ts">
import AccountSettingsPanel from './AccountSettingsPanel.vue'
import BaseDialog from './BaseDialog.vue'

defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (event: 'update:visible', value: boolean): void
}>()

function close() {
  emit('update:visible', false)
}
</script>

<template>
  <BaseDialog :visible="visible" title="账户设置" maxWidth="500px" @update:visible="emit('update:visible', $event)">
    <AccountSettingsPanel @navigate="close" />
  </BaseDialog>
</template>

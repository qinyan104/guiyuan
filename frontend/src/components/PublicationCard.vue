<script setup lang="ts">
import {
  BarChart3,
  BookOpen,
  Clock,
  Landmark,
  Link2,
  Loader2,
  MapPin,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Star,
  Trash2,
  Users,
} from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { PublicationSummary } from '../api/publication'
import { isDesktopMode } from '../api/desktopMode'
import BaseTag from './BaseTag.vue'

defineProps<{
  publication: PublicationSummary
  openingId: number | null
  deletingId: number | null
  pinned?: boolean
}>()

defineEmits<{
  (event: 'open', id: number): void
  (event: 'open-book-editor', id: number): void
  (event: 'open-activity', id: number): void
  (event: 'open-stats', id: number): void
  (event: 'edit', publication: PublicationSummary): void
  (event: 'open-collaborators', id: number): void
  (event: 'open-share', id: number): void
  (event: 'request-delete', id: number): void
  (event: 'toggle-pin', id: number): void
}>()

function getSurnameSeal(title: string): string {
  if (!title) return '谱'
  const clean = title.trim()
  const shiIndex = clean.indexOf('氏')
  if (shiIndex > 0) return clean.charAt(shiIndex - 1)
  const match = clean.match(/[\u4e00-\u9fa5]/)
  return match ? match[0] : clean.charAt(0) || '谱'
}

function getRoleBadge(role: string): { label: string; variant: 'accent' | 'info' | 'neutral' } {
  const r = (role || '').toUpperCase()
  if (r === 'OWNER') return { label: '所有者', variant: 'neutral' }
  if (r === 'EDITOR') return { label: '编辑者', variant: 'info' }
  if (r === 'VIEWER') return { label: '查阅', variant: 'neutral' }
  return { label: role || '成员', variant: 'neutral' }
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr)
  return d.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatRelativeTime(dateStr: string) {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  const diff = Date.now() - date.getTime()
  if (diff < 0) return '刚刚'
  const seconds = Math.floor(diff / 1000)
  if (seconds < 60) return '刚刚'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} 天前`
  return formatDate(dateStr)
}
</script>

<template>
  <article
    data-slot="card"
    :class="cn(
      'archive-card group relative flex min-h-[188px] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-4 text-card-foreground shadow-none transition-colors outline-none hover:border-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/30',
      openingId === publication.id && 'archive-card--opening border-primary ring-2 ring-primary/15 cursor-wait',
      openingId !== null && openingId !== publication.id && 'archive-card--disabled pointer-events-none opacity-65',
    )"
    tabindex="0"
    role="button"
    :aria-busy="openingId === publication.id"
    :aria-label="'宗谱：' + (publication.title || '未命名宗谱')"
    @click="$emit('open', publication.id)"
    @keydown.enter.self="$emit('open', publication.id)"
    @keydown.space.self.prevent="$emit('open', publication.id)"
  >
    <div
      v-if="openingId === publication.id"
      class="card-loading-bar absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden bg-primary/15"
      aria-label="正在载入族谱..."
    >
      <div class="card-loading-bar__inner h-full w-1/2 bg-primary" />
    </div>

    <div>
      <!-- 顶部：印鉴 + 徽章 -->
      <div class="mb-3 flex items-center justify-between gap-2">
        <div
          class="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/60 text-sm font-semibold text-foreground"
          :title="'姓氏印鉴：' + getSurnameSeal(publication.title)"
        >
          {{ getSurnameSeal(publication.title) }}
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            class="tone-focus inline-flex size-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent transition-opacity"
            :class="
              pinned
                ? 'text-foreground opacity-100'
                : 'text-muted-foreground opacity-100 hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
            "
            :title="pinned ? '取消置顶' : '星标置顶'"
            :aria-label="pinned ? '取消置顶' : '星标置顶'"
            :aria-pressed="Boolean(pinned)"
            @click.stop="$emit('toggle-pin', publication.id)"
          >
            <Star :stroke-width="1.6" :class="cn('size-3.5', pinned && 'fill-current')" />
          </button>
          <BaseTag size="sm" :variant="getRoleBadge(publication.accessRole).variant">
            {{ getRoleBadge(publication.accessRole).label }}
          </BaseTag>
          <span
            class="font-mono text-xs tabular-nums text-muted-foreground"
            :title="'修缮版本 v' + publication.revision"
          >
            v{{ publication.revision }}
          </span>
        </div>
      </div>

      <!-- 完整标题行（不被右侧标签挤压） -->
      <h3
        class="archive-title m-0 truncate text-base font-semibold text-foreground"
        :title="publication.title || '未命名宗谱'"
      >
        {{ publication.title || '未命名宗谱' }}
      </h3>

      <div class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        <span v-if="publication.subtitle" class="max-w-[55%] truncate" :title="publication.subtitle">
          {{ publication.subtitle }}
        </span>
        <span v-if="publication.subtitle">&middot;</span>
        <span class="inline-flex shrink-0 items-center gap-1" :title="formatDate(publication.updatedAt)">
          <Clock class="size-3" />
          <span>{{ formatRelativeTime(publication.updatedAt) }}</span>
        </span>
      </div>

      <!-- 郡望 / 堂号标签 -->
      <div v-if="publication.info?.ancestralOrigin || publication.info?.hallName" class="mt-2.5 flex flex-wrap gap-1.5">
        <Badge v-if="publication.info?.ancestralOrigin" variant="outline" size="sm" class="max-w-[140px] truncate">
          <MapPin class="size-3 shrink-0 text-muted-foreground" />
          <span class="truncate">{{ publication.info.ancestralOrigin }}</span>
        </Badge>
        <Badge v-if="publication.info?.hallName" variant="outline" size="sm" class="max-w-[140px] truncate">
          <Landmark class="size-3 shrink-0 text-muted-foreground" />
          <span class="truncate">{{ publication.info.hallName }}</span>
        </Badge>
      </div>

      <!-- 简介 / 家训 -->
      <p
        v-if="publication.info?.description"
        class="mt-2.5 mb-0 line-clamp-2 text-xs leading-relaxed text-muted-foreground"
      >
        {{ publication.info.description }}
      </p>
      <p
        v-else-if="publication.info?.familyMotto"
        class="mt-2.5 mb-0 line-clamp-2 text-xs leading-relaxed text-muted-foreground italic"
      >
        「{{ publication.info.familyMotto }}」
      </p>
    </div>

    <!-- 底部操作行：主操作 + 分享 + 更多菜单 -->
    <div class="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
      <Button
        size="sm"
        variant="outline"
        :disabled="openingId !== null"
        :title="openingId === publication.id ? '正在载入...' : '进入编撰工作台'"
        class="action-btn action-btn--primary h-8 px-2.5 text-xs font-medium group-hover:border-foreground/35 group-hover:bg-accent/60"
        @click.stop="$emit('open', publication.id)"
      >
        <Loader2 v-if="openingId === publication.id" class="size-3.5 animate-spin" />
        <PanelLeft v-else class="size-3.5" />
        <span>{{ openingId === publication.id ? '载入中...' : '进入编撰' }}</span>
      </Button>

      <div class="flex shrink-0 items-center gap-1" @click.stop>
        <Button
          v-if="!isDesktopMode()"
          variant="ghost"
          size="icon-sm"
          class="action-btn size-7"
          title="分享链接"
          aria-label="分享链接"
          @click.stop="$emit('open-share', publication.id)"
        >
          <Link2 class="size-3.5" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              class="action-btn size-7"
              title="更多操作"
              aria-label="更多操作"
              data-slot="card-more-trigger"
            >
              <MoreHorizontal class="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent class="tone-popover-surface min-w-44" align="end" :sideOffset="6">
            <DropdownMenuItem class="cursor-pointer" @select="$emit('open-book-editor', publication.id)">
              <BookOpen class="mr-2 size-3.5 text-muted-foreground" />
              导出出版数据
            </DropdownMenuItem>
            <DropdownMenuItem class="cursor-pointer" @select="$emit('open-stats', publication.id)">
              <BarChart3 class="mr-2 size-3.5 text-muted-foreground" />
              世系统计
            </DropdownMenuItem>
            <DropdownMenuItem v-if="!isDesktopMode()" class="cursor-pointer" @select="$emit('open-activity', publication.id)">
              <Clock class="mr-2 size-3.5 text-muted-foreground" />
              编修历程
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem class="cursor-pointer" @select="$emit('edit', publication)">
              <Pencil class="mr-2 size-3.5 text-muted-foreground" />
              编辑属性
            </DropdownMenuItem>
            <DropdownMenuItem v-if="!isDesktopMode()" class="cursor-pointer" @select="$emit('open-collaborators', publication.id)">
              <Users class="mr-2 size-3.5 text-muted-foreground" />
              协作者管理
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              class="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
              :disabled="deletingId === publication.id"
              @select="$emit('request-delete', publication.id)"
            >
              <Loader2 v-if="deletingId === publication.id" class="mr-2 size-3.5 animate-spin" />
              <Trash2 v-else class="mr-2 size-3.5" />
              删除族谱
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  </article>
</template>

<style scoped>
.card-loading-bar__inner {
  animation: card-scan 1.2s infinite ease-in-out;
}
@keyframes card-scan {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(200%);
  }
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import { ArrowLeft } from 'lucide-vue-next'
import DarkModeToggle from '../components/DarkModeToggle.vue'

const props = defineProps<{
  variant: 'privacy' | 'terms'
}>()

const content = computed(() => {
  if (props.variant === 'privacy') {
    return {
      eyebrow: 'Privacy',
      title: '隐私说明',
      intro:
        '归源用于整理、浏览和共享家族谱系信息。以下说明帮助用户了解系统会保存什么、为什么保存，以及你可以怎样控制这些内容。',
      sections: [
        {
          title: '我们会保存哪些资料',
          body: [
            '账号资料：登录邮箱、用户名、权限角色和必要的认证信息。',
            '谱系资料：人物姓名、称谓、生卒、关系、备注、照片以及用户主动录入的谱系结构。',
            '协作记录：为了支持共享、审阅与问题追溯，系统可能保留发布时间、编辑记录和访问相关日志。',
          ],
        },
        {
          title: '这些资料的用途',
          body: [
            '用于展示家族结构、支持编辑协作、生成共享视图，以及帮助管理员处理权限和数据问题。',
            '我们不会把你的谱系内容用于公开展示，除非你主动创建共享链接或授予他人访问权限。',
          ],
        },
        {
          title: '你可以怎样控制数据',
          body: [
            '你可以按角色区分查看者和编辑者，降低误改风险。',
            '涉及共享时，请只向需要的人发送链接，并定期检查是否仍需保留该共享入口。',
            '如果你的团队对留存期限、导出方式或删除流程有额外要求，建议在正式部署前补充内部规范。',
          ],
        },
      ],
    }
  }

  return {
    eyebrow: 'Terms',
    title: '使用说明',
    intro: '归源适合用来整理、校对与共享家族谱系。为了让协作过程更稳定，建议在使用前确认以下约定。',
    sections: [
      {
        title: '适合的使用方式',
        body: [
          '先录入主干人物，再逐步补旁支、迁徙与故事内容。',
          '多人协作时，优先明确谁负责录入、谁负责校对、谁负责最终发布。',
          '共享给亲友前，建议先完成一轮内部核对，避免未确认的数据被过早传播。',
        ],
      },
      {
        title: '发布与共享',
        body: [
          '共享链接更适合浏览、核对和收集反馈，不等于永久公开页面。',
          '如果内容涉及在世亲属、联系方式或其他敏感信息，请先确认访问范围与展示字段。',
        ],
      },
      {
        title: '内容责任',
        body: [
          '录入者应尽量保证人物关系、时间和备注信息来源清楚。',
          '若需要用于正式出版、宗亲会档案或公共传播，建议在系统外再做一次人工复核。',
        ],
      },
    ],
  }
})
</script>

<template>
  <div class="min-h-dvh bg-background px-4 py-8 text-foreground sm:px-6 sm:py-12">
    <main class="mx-auto w-full max-w-[740px] rounded-xl border border-border bg-card p-6 sm:p-8">
      <div class="mb-6 flex items-center justify-between gap-4">
        <router-link
          to="/"
          class="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-muted-foreground no-underline transition-colors hover:bg-accent hover:text-foreground"
        >
          <ArrowLeft class="size-3.5" />
          <span>返回首页</span>
        </router-link>
        <DarkModeToggle />
      </div>

      <p class="m-0 mb-1.5 text-xs font-medium tracking-widest uppercase text-muted-foreground">
        {{ content.eyebrow }}
      </p>
      <h1 class="m-0 mb-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        {{ content.title }}
      </h1>
      <p class="m-0 max-w-[60ch] text-sm leading-relaxed text-muted-foreground">
        {{ content.intro }}
      </p>

      <section
        v-for="section in content.sections"
        :key="section.title"
        class="mt-6 border-t border-border pt-6"
      >
        <h2 class="m-0 mb-2.5 text-base font-semibold tracking-tight text-foreground">{{ section.title }}</h2>
        <p
          v-for="item in section.body"
          :key="item"
          class="m-0 mb-2 max-w-[60ch] text-sm leading-relaxed text-muted-foreground last:mb-0"
        >
          {{ item }}
        </p>
      </section>

      <div class="mt-8 flex flex-wrap gap-2.5 border-t border-border pt-6">
        <router-link
          to="/dashboard"
          class="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground no-underline transition-colors hover:bg-primary/90"
        >
          进入系统
        </router-link>
        <router-link
          to="/"
          class="inline-flex h-9 items-center justify-center rounded-md border border-input bg-card px-4 text-sm font-medium text-foreground no-underline transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          查看首页
        </router-link>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ArrowRight, BookOpen, GitBranch, Infinity as InfinityIcon, Users } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import DarkModeToggle from '../components/DarkModeToggle.vue'

const features = [
  {
    num: '01',
    icon: InfinityIcon,
    title: '无限画布',
    desc: '拖拽缩放，自由布局。多种视觉风格随心切换，画布无限延展，再庞大的世系脉络也从容安放。',
  },
  {
    num: '02',
    icon: BookOpen,
    title: '称谓推算',
    desc: '选择任意两人即刻推算准确血亲与姻亲称谓，覆盖 30+ 种关系路径，界面清晰直观。',
  },
  {
    num: '03',
    icon: GitBranch,
    title: '枝脉相连',
    desc: '多份族谱无缝挂载拼接，不同支系灵活贯通，从单支到总谱一目了然。',
  },
  {
    num: '04',
    icon: Users,
    title: '代代相传',
    desc: '邀请亲友共同修撰，编辑与查阅权限分明，支持字段级隐私脱敏与多格式出版导出。',
  },
]
</script>

<template>
  <div class="min-h-screen bg-background text-foreground selection:bg-primary/12">
    <!-- 居中悬浮胶囊导航栏 -->
    <header class="fixed top-4 right-0 left-0 z-[1000] flex justify-center px-4">
      <nav
        class="flex h-12 w-full max-w-[760px] items-center justify-between gap-4 rounded-xl border border-border bg-card/95 px-4 shadow-xs backdrop-blur-md"
        aria-label="主导航"
      >
        <a href="#" class="flex items-center gap-2.5 text-foreground no-underline hover:opacity-90">
          <span class="flex size-7 items-center justify-center rounded-md bg-primary font-serif text-sm font-medium text-primary-foreground">
            归
          </span>
          <span class="font-serif text-[15px] font-medium tracking-wide text-foreground">
            归源<span class="ml-0.5 inline-block size-1.5 rounded-full bg-primary align-super" aria-hidden="true" />
          </span>
        </a>

        <div class="hidden items-center gap-6 text-[13px] text-muted-foreground sm:flex">
          <a href="#preview" class="text-muted-foreground transition-colors hover:text-foreground">预览</a>
          <a href="#features" class="text-muted-foreground transition-colors hover:text-foreground">特性</a>
          <a href="#start" class="text-muted-foreground transition-colors hover:text-foreground">开始</a>
        </div>

        <div class="flex items-center gap-2">
          <DarkModeToggle />
          <Button asChild size="sm" class="h-8 px-4 text-xs">
            <router-link to="/dashboard">进入系统</router-link>
          </Button>
        </div>
      </nav>
    </header>

    <main class="mx-auto max-w-[1000px] px-6 pt-32 pb-20 sm:pt-36">
      <!-- 书卷英雄区 -->
      <section class="mx-auto flex max-w-[680px] flex-col items-center text-center">
        <p class="m-0 mb-5 text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">
          GUIYUAN &middot; 溯其源 &middot; 归其本
        </p>

        <h1 class="m-0 font-serif text-4xl leading-[1.2] font-medium tracking-tight text-foreground sm:text-5xl">
          万物逆旅，百代过客
          <span class="ml-1 inline-block size-2 rounded-full bg-primary align-baseline" aria-hidden="true" />
        </h1>

        <p class="mt-5 mb-0 max-w-[540px] font-serif text-base leading-8 text-muted-foreground sm:text-[17px]">
          我们在时间的缝隙中寻找来处，在浩瀚的人海里标记归途。把散落的家族记忆，安静地安放在一张可生长的数字宣纸上。
        </p>

        <p class="mt-5 mb-0 text-xs tracking-wide text-muted-foreground/90">
          无限画布 &middot; 称谓推算 &middot; 枝脉挂载 &middot; 协作修订 &middot; 多格式谱书导出
        </p>

        <div class="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg" class="px-7">
            <router-link to="/dashboard">
              开始溯源
              <ArrowRight class="size-4" />
            </router-link>
          </Button>
          <Button asChild variant="outline" size="lg" class="px-6">
            <a href="#preview">浏览工作台</a>
          </Button>
        </div>
      </section>

      <!-- 画布主舞台预览 -->
      <section id="preview" class="mt-16 sm:mt-20">
        <div class="rounded-xl border border-border bg-muted/60 p-3 sm:p-5">
          <div class="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
            <img
              src="/workbench-preview.png"
              alt="归源工作台画布预览"
              class="block w-full"
              loading="lazy"
            />
          </div>
        </div>
        <p class="mt-4 mb-0 text-center font-serif text-xs text-muted-foreground">
          一幅画布，联结血脉与温情 &middot; 念念不忘，必有回响
        </p>
      </section>

      <Separator class="my-20" />

      <!-- 核心特性 -->
      <section id="features">
        <div class="mx-auto max-w-[560px] text-center">
          <p class="m-0 mb-3 text-xs font-medium tracking-[0.18em] text-primary uppercase">WHY GUIYUAN</p>
          <h2 class="m-0 font-serif text-3xl font-medium text-foreground">在时间里留下印记</h2>
          <p class="mt-3 mb-0 text-sm leading-7 text-muted-foreground">
            纸页泛黄，墨迹褪色，口耳相传的故事终将模糊。把它搬进一块安静、克制、可延展的画布里，让每一个名字都成为鲜活的节点。
          </p>
        </div>

        <div class="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Card
            v-for="item in features"
            :key="item.num"
            class="transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_6px_24px_rgba(54,52,51,0.06)]"
          >
            <CardContent class="flex flex-col gap-3.5 py-2">
              <div class="flex items-center justify-between">
                <div class="flex size-10 items-center justify-center rounded-full border border-border bg-background text-primary">
                  <component :is="item.icon" class="size-[18px]" />
                </div>
                <span class="font-mono text-xs text-muted-foreground/70">{{ item.num }}</span>
              </div>
              <h3 class="m-0 font-serif text-xl font-medium text-foreground">{{ item.title }}</h3>
              <p class="m-0 text-sm leading-7 text-muted-foreground">{{ item.desc }}</p>
            </CardContent>
          </Card>
        </div>
      </section>

      <Separator class="my-20" />

      <!-- 底部行动区 -->
      <section id="start" class="mx-auto flex max-w-[520px] flex-col items-center text-center">
        <div class="mb-5 flex size-12 items-center justify-center rounded-xl border border-border bg-card font-serif text-xl font-medium text-primary shadow-2xs">
          序
        </div>
        <h2 class="m-0 font-serif text-3xl font-medium text-foreground">开始书写你们的故事</h2>
        <p class="mt-3 mb-0 font-serif text-sm leading-7 text-muted-foreground">
          从第一个名字开始，画出一棵属于你们的大树。岂曰无谱，与子同抄。
        </p>
        <div class="mt-7">
          <Button asChild size="lg" class="px-8">
            <router-link to="/dashboard">
              进入归源
              <ArrowRight class="size-4" />
            </router-link>
          </Button>
        </div>
      </section>

      <!-- 极简页脚 -->
      <footer class="mt-24 border-t border-border pt-10">
        <div class="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <div class="font-serif text-base font-medium text-foreground">归源 GUIYUAN</div>
            <p class="mt-1 mb-0 text-xs text-muted-foreground">数字记忆 &middot; 无限画布 &middot; 溯其源，归其本</p>
          </div>
          <div class="flex items-center gap-5 text-xs text-muted-foreground">
            <router-link to="/terms" class="text-muted-foreground hover:text-foreground">服务条款</router-link>
            <router-link to="/privacy" class="text-muted-foreground hover:text-foreground">隐私政策</router-link>
            <a href="https://github.com" target="_blank" rel="noopener" class="text-muted-foreground hover:text-foreground">GitHub</a>
          </div>
        </div>
        <p class="mt-6 mb-0 text-xs text-muted-foreground/75">
          &copy; 2026 归源团队 &middot; 传承华夏血脉记忆
        </p>
      </footer>
    </main>
  </div>
</template>

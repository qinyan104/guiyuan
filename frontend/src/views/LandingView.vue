<script setup lang="ts">
import {
  ArrowRight,
  BookOpen,
  Check,
  FileSpreadsheet,
  GitBranch,
  Layers,
  Lock,
  Network,
  ShieldCheck,
  Users,
} from 'lucide-vue-next'
import authHeroImg from '../assets/auth-hero.jpg'
import landingXuanImg from '../assets/landing-xuan.jpg'
import BrandMark from '../components/BrandMark.vue'

const heroMetrics = [
  { value: '九代血亲与姻亲', label: '完整称谓路径推算' },
  { value: '10 项逻辑校验', label: '自动定位世系冲突' },
  { value: '6 种导出形态', label: '画布 · 离线页 · 古籍谱书' },
  { value: '字段级脱敏', label: '在世信息按需保护' },
]

const canvasPoints = [
  '卡片模式与纯文字竖排（欧式垂丝）双版式实时切换，支持 4 套预设风格及间距、字号、配色素色微调',
  'Web Worker 异步布局计算，数千至万人级大谱依然流畅拖拽缩放，自动识别未接入的孤立人物',
  '支持公历、农历干支与历史朝代年号混合录入，完整记录撤销与重做操作快照',
  '同一份谱系一键切换「大事年表」「族谱统计」「协作动态」三大衍生视图',
]

const kinshipGroups = [
  {
    category: '九代直系血亲',
    detail:
      '向上涵盖父母、祖父母、曾祖、高祖、天祖、烈祖、太祖、远祖至鼻祖；向下涵盖子女、孙辈至远孙，严格区分父系与母系（外祖父母至外鼻祖）。',
  },
  {
    category: '旁系血亲辨长幼',
    detail: '覆盖伯叔姑舅姨、堂兄弟姐妹、表兄弟姐妹及再从/族亲；结合出生年份自动分辨伯父与叔叔、兄姐与弟妹。',
  },
  {
    category: '姻亲与路径溯源',
    detail:
      '打通配偶双方亲属——公婆、岳父母、妯娌、连襟、亲家公母、姑父姨父舅妈婶娘等，可视化展示关系路径、共同祖先、辈分代差与年龄差。',
  },
]

const validationRules = [
  {
    group: '生卒与时间逻辑',
    items: ['亲子年龄差异常', '同胞出生顺序倒置', '配偶年龄差异常', '未来生卒日期', '极端寿命预警'],
  },
  {
    group: '结构与数据规范',
    items: ['辈分代际一致性', '孤立游离分支排查', '疑似重复人物识别', '性别逻辑校验', '姓名格式规范检查'],
  },
]

const interoperabilityPoints = [
  {
    title: '一键分房独立维护',
    desc: '从画布中任意人物起提取完整子树，生成独立支谱并自动建立挂载点，可指定房头分别修纂。',
  },
  {
    title: '预览后安全物理合并',
    desc: '合并前在独立预览画布中完整呈现结果，预先检查阻断项、冲突提示与新增人数，确认后再写入。',
  },
  {
    title: 'GEDCOM 5.5 标准导入',
    desc: '兼容主流族谱软件导出的 .ged 文件，支持创建新族谱或直接合并到当前族谱，并输出解析提醒。',
  },
]

const collaborationColumns = [
  {
    icon: Users,
    title: '分级协作与并发冲突解决',
    points: [
      '所有者、编辑者、浏览者三类角色边界清晰',
      '多人同时编辑同一人物时，按字段弹出差异对比，支持采用服务端最新或覆盖保存，无需重载整谱',
      '全站操作审计日志，完整记录成员变更、谱系修订与导出行为',
    ],
  },
  {
    icon: Lock,
    title: '亲友认领审核与隐私脱敏',
    points: [
      '为族谱人物生成 8 位认领码，亲友注册登录后自动关联本人，可自助提交资料修订',
      '管理员在审核中心逐字段比对修改前后差异，支持单条或批量通过与驳回',
      '浏览者与公开分享链接支持按「公开 / 隐藏在世 / 全部隐藏」独立脱敏生卒、简介与照片',
    ],
  },
  {
    icon: BookOpen,
    title: '多格式分享与古籍出版',
    points: [
      '画布导出支持 1×/2×/3× 高清 PNG、无损矢量 SVG、矢量 PDF 与加密在线分享链接',
      '支持导出单文件离线交互 HTML，自带缩放、主题切换与版式调节，发给长辈离线双击即可浏览',
      '一键生成结构化 Markdown 书稿、Typst 源码与带版心鱼尾、朱丝栏格、双行夹注的古籍谱书版式',
    ],
  },
]
</script>

<template>
  <div class="min-h-dvh bg-zinc-950 text-zinc-100 selection:bg-zinc-50/20">
    <!-- 全幅沉浸首屏：线装宣纸光影无缝融入深墨底 -->
    <section class="relative flex min-h-[90dvh] flex-col justify-between overflow-hidden bg-zinc-950 text-zinc-50">
      <img
        :src="landingXuanImg"
        alt=""
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 size-full object-cover object-center select-none"
      />
      <div
        class="pointer-events-none absolute inset-0 bg-gradient-to-r from-zinc-950/92 via-zinc-950/65 to-zinc-950/20"
        aria-hidden="true"
      />
      <div
        class="pointer-events-none absolute inset-0 bg-gradient-to-b from-zinc-950/50 via-transparent to-zinc-950"
        aria-hidden="true"
      />

      <!-- 顶部极简导航 -->
      <header class="relative z-20 h-16">
        <div class="mx-auto flex h-full max-w-[1120px] items-center justify-between gap-4 px-5 sm:px-8">
          <router-link
            to="/"
            class="inline-flex items-center gap-2.5 text-zinc-50 no-underline transition-opacity hover:opacity-85"
          >
            <BrandMark size="sm" :framed="false" class="size-5 text-zinc-50" />
            <span class="text-sm font-medium tracking-[0.08em]">归源</span>
          </router-link>

          <nav class="hidden items-center gap-7 text-xs text-zinc-300/85 md:flex" aria-label="主导航">
            <a href="#canvas-kinship" class="text-zinc-300/85 no-underline transition-colors hover:text-zinc-50">
              画布与称谓
            </a>
            <a href="#validation-branch" class="text-zinc-300/85 no-underline transition-colors hover:text-zinc-50">
              校验与支脉
            </a>
            <a href="#collab-export" class="text-zinc-300/85 no-underline transition-colors hover:text-zinc-50">
              协作与出版
            </a>
          </nav>

          <div class="flex items-center gap-2">
            <router-link
              to="/login"
              class="inline-flex h-8 items-center justify-center rounded-md px-3 text-xs font-medium text-zinc-200 no-underline transition-colors hover:bg-white/10 hover:text-zinc-50"
            >
              登录
            </router-link>
            <router-link
              to="/dashboard"
              class="inline-flex h-8 items-center justify-center rounded-md bg-zinc-50 px-3.5 text-xs font-medium text-zinc-950 no-underline transition-colors hover:bg-zinc-200"
            >
              进入系统
            </router-link>
          </div>
        </div>
      </header>

      <!-- 首屏核心内容 -->
      <div class="relative z-10 mx-auto my-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-24">
        <div class="max-w-[560px]">
          <p class="m-0 mb-5 text-xs tracking-[0.16em] text-zinc-300/85">
            数字化家族世系工作台
          </p>

          <h1 class="m-0 font-serif text-4xl font-normal leading-[1.24] tracking-[0.08em] text-zinc-50 sm:text-5xl lg:text-6xl">
            所来有迹，<br />
            所归有源。
          </h1>

          <p class="mt-6 mb-0 max-w-[480px] text-sm leading-relaxed text-zinc-300 sm:text-base">
            把散落的家族世系、生平纪事与支脉关系，整理为清晰有序的长期数字档案——集无限画布、亲属称谓推算、数据校验、多人协作审校与古籍出版导出于一体。
          </p>

          <div class="mt-9 flex flex-wrap items-center gap-3">
            <router-link
              to="/dashboard"
              class="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-zinc-50 px-5 text-sm font-medium text-zinc-950 no-underline transition-colors hover:bg-zinc-200"
            >
              <span>进入归源</span>
              <ArrowRight class="size-4" />
            </router-link>
            <a
              href="#canvas-kinship"
              class="inline-flex h-10 items-center justify-center rounded-md border border-zinc-700 bg-zinc-950/40 px-5 text-sm font-medium text-zinc-100 no-underline backdrop-blur-xs transition-colors hover:border-zinc-500 hover:bg-zinc-900/60"
            >
              浏览全部功能
            </a>
          </div>
        </div>
      </div>

      <!-- 首屏底部指标横带（无缝过渡到深墨正文） -->
      <div class="relative z-10 border-y border-zinc-800/80 bg-zinc-950/70 backdrop-blur-xs">
        <div class="mx-auto grid max-w-[1120px] grid-cols-2 divide-x divide-y divide-zinc-800/80 sm:grid-cols-4 sm:divide-y-0">
          <div v-for="item in heroMetrics" :key="item.value" class="px-5 py-4 sm:px-8 sm:py-5">
            <div class="text-sm font-medium text-zinc-100">{{ item.value }}</div>
            <div class="mt-0.5 text-xs text-zinc-400">{{ item.label }}</div>
          </div>
        </div>
      </div>
    </section>

    <main class="mx-auto max-w-[1120px] px-5 sm:px-8">
      <!-- 章节一：无限画布 & 亲属称谓推算 -->
      <section id="canvas-kinship" class="py-16 sm:py-24">
        <div class="max-w-[580px]">
          <h2 class="m-0 font-serif text-2xl font-normal tracking-[0.04em] text-zinc-50 sm:text-3xl">
            专为中国家族世系打造的编排与推算引擎
          </h2>
          <p class="mt-3 mb-0 text-sm leading-relaxed text-zinc-400 sm:text-[15px]">
            不止是画流程图——从欧式竖排垂丝、农历年号到九代直系与复杂姻亲称谓，每一处细节都围绕真实修谱场景构建。
          </p>
        </div>

        <div class="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-800/80 lg:grid-cols-2">
          <!-- 左栏：无限画布与多维视图 -->
          <div class="flex flex-col gap-5 bg-zinc-900/55 p-6 sm:p-9">
            <div class="flex items-center gap-2.5">
              <Layers class="size-4 shrink-0 text-zinc-200" />
              <h3 class="m-0 text-lg font-medium tracking-tight text-zinc-100">无限画布与多维视图</h3>
            </div>
            <p class="m-0 text-sm leading-relaxed text-zinc-400">
              面向百人至万人级谱系设计的高性能矢量画布，支持现代人物卡片与传统纯文字竖排自由切换。
            </p>
            <ul class="m-0 flex list-none flex-col gap-3 border-t border-zinc-800/80 pt-5 p-0">
              <li
                v-for="point in canvasPoints"
                :key="point"
                class="flex items-start gap-2.5 text-sm leading-relaxed text-zinc-300"
              >
                <Check class="mt-1 size-3.5 shrink-0 text-zinc-500" />
                <span>{{ point }}</span>
              </li>
            </ul>
          </div>

          <!-- 右栏：全链路亲属称谓推算 -->
          <div class="flex flex-col gap-5 bg-zinc-900/55 p-6 sm:p-9">
            <div class="flex items-center gap-2.5">
              <Network class="size-4 shrink-0 text-zinc-200" />
              <h3 class="m-0 text-lg font-medium tracking-tight text-zinc-100">全链路亲属称谓推算</h3>
            </div>
            <p class="m-0 text-sm leading-relaxed text-zinc-400">
              在画布中任选两位族人，自动沿血缘与配偶图谱计算准确称谓，支持一键互换称呼方向。
            </p>
            <div class="flex flex-col divide-y divide-zinc-800/80 border-t border-zinc-800/80">
              <div v-for="group in kinshipGroups" :key="group.category" class="py-3.5 first:pt-4 last:pb-0">
                <div class="text-xs font-medium text-zinc-100">{{ group.category }}</div>
                <p class="mt-1 mb-0 text-xs leading-relaxed text-zinc-400">
                  {{ group.detail }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 章节二：10 项数据校验 & 支脉分合与 GEDCOM -->
      <section id="validation-branch" class="border-t border-zinc-800/80 py-16 sm:py-24">
        <div class="max-w-[580px]">
          <h2 class="m-0 font-serif text-2xl font-normal tracking-[0.04em] text-zinc-50 sm:text-3xl">
            严谨的数据核查与灵活的支脉组织
          </h2>
          <p class="mt-3 mb-0 text-sm leading-relaxed text-zinc-400 sm:text-[15px]">
            修谱最怕代际错乱、支系断链或重复录入。内置 10 条自动校验规则与多谱分合机制，让长期维护始终有据可查。
          </p>
        </div>

        <div class="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-800/80 lg:grid-cols-2">
          <!-- 左栏：10 项谱系校验规则 -->
          <div class="flex flex-col gap-5 bg-zinc-900/55 p-6 sm:p-9">
            <div class="flex items-center gap-2.5">
              <ShieldCheck class="size-4 shrink-0 text-zinc-200" />
              <h3 class="m-0 text-lg font-medium tracking-tight text-zinc-100">10 项谱系质量自动校验</h3>
            </div>
            <p class="m-0 text-sm leading-relaxed text-zinc-400">
              一键扫描整部族谱，按「错误 / 警告 / 建议」三级归类呈现，点击任意异常即可在画布中直接定位对应人物。
            </p>

            <div class="grid grid-cols-1 gap-5 border-t border-zinc-800/80 pt-5 sm:grid-cols-2">
              <div v-for="block in validationRules" :key="block.group" class="flex flex-col gap-2.5">
                <div class="text-xs font-medium text-zinc-200">{{ block.group }}</div>
                <ul class="m-0 flex list-none flex-col gap-2 p-0">
                  <li
                    v-for="rule in block.items"
                    :key="rule"
                    class="flex items-center gap-2 text-xs text-zinc-400"
                  >
                    <span class="size-1 shrink-0 rounded-full bg-zinc-500" aria-hidden="true" />
                    <span>{{ rule }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <!-- 右栏：支脉挂载、分房与 GEDCOM 互通 -->
          <div class="flex flex-col gap-5 bg-zinc-900/55 p-6 sm:p-9">
            <div class="flex items-center gap-2.5">
              <GitBranch class="size-4 shrink-0 text-zinc-200" />
              <h3 class="m-0 text-lg font-medium tracking-tight text-zinc-100">支脉分合与 GEDCOM 标准互通</h3>
            </div>
            <p class="m-0 text-sm leading-relaxed text-zinc-400">
              适应大家族「总谱统领、各房分修」的真实协作模式，同时兼容国际通用家谱数据格式。
            </p>

            <div class="flex flex-col divide-y divide-zinc-800/80 border-t border-zinc-800/80">
              <div v-for="item in interoperabilityPoints" :key="item.title" class="py-3.5 first:pt-4 last:pb-0">
                <div class="flex items-center gap-2 text-xs font-medium text-zinc-100">
                  <FileSpreadsheet v-if="item.title.includes('GEDCOM')" class="size-3.5 text-zinc-400" />
                  <span>{{ item.title }}</span>
                </div>
                <p class="mt-1 mb-0 text-xs leading-relaxed text-zinc-400">
                  {{ item.desc }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 章节三：协作审校、隐私保护与全场景出版 -->
      <section id="collab-export" class="border-t border-zinc-800/80 py-16 sm:py-24">
        <div class="max-w-[580px]">
          <h2 class="m-0 font-serif text-2xl font-normal tracking-[0.04em] text-zinc-50 sm:text-3xl">
            多人共修、按需脱敏、成册出版
          </h2>
          <p class="mt-3 mb-0 text-sm leading-relaxed text-zinc-400 sm:text-[15px]">
            从日常亲友协同校对，到最终交付高清大图、离线分享包或传统线装古籍谱书，全流程在一个工作台内闭环完成。
          </p>
        </div>

        <div class="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-800/80 lg:grid-cols-3">
          <div
            v-for="col in collaborationColumns"
            :key="col.title"
            class="flex flex-col gap-4 bg-zinc-900/55 p-6 sm:p-8"
          >
            <div class="flex items-center gap-2.5">
              <component :is="col.icon" class="size-4 shrink-0 text-zinc-200" />
              <h3 class="m-0 text-base font-medium tracking-tight text-zinc-100">
                {{ col.title }}
              </h3>
            </div>
            <ul class="m-0 flex list-none flex-col gap-3 border-t border-zinc-800/80 pt-4 p-0">
              <li
                v-for="pt in col.points"
                :key="pt"
                class="flex items-start gap-2 text-xs leading-relaxed text-zinc-400"
              >
                <Check class="mt-0.5 size-3.5 shrink-0 text-zinc-500" />
                <span>{{ pt }}</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <!-- 底部行动区：建筑水波暗调画幅（与登录页首尾呼应） -->
      <section id="start" class="pb-16 sm:pb-24">
        <div class="relative overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-950 px-7 py-12 text-zinc-50 sm:px-12 sm:py-16">
          <img
            :src="authHeroImg"
            alt=""
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 size-full object-cover object-center opacity-65 select-none"
          />
          <div
            class="pointer-events-none absolute inset-0 bg-gradient-to-r from-zinc-950/95 via-zinc-950/75 to-zinc-950/30"
            aria-hidden="true"
          />

          <div class="relative z-10 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
            <div class="space-y-2.5">
              <h2 class="m-0 font-serif text-2xl font-normal tracking-[0.08em] text-zinc-50 sm:text-3xl">
                把家族脉络，安放于时间之中
              </h2>
              <p class="m-0 max-w-md text-sm leading-relaxed text-zinc-400">
                内置普通家庭示例及唐、宋、明、清四朝世系范本，登录后可预览画布、族谱统计、大事年表与谱书排版，并体验编排与出版导出。
              </p>
            </div>

            <router-link
              to="/dashboard"
              class="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-md bg-zinc-50 px-5 text-sm font-medium text-zinc-950 no-underline transition-colors hover:bg-zinc-200"
            >
              <span>立即开始</span>
              <ArrowRight class="size-4" />
            </router-link>
          </div>
        </div>
      </section>
    </main>

    <!-- 极简深墨页脚 -->
    <footer class="border-t border-zinc-800/80">
      <div class="mx-auto flex max-w-[1120px] flex-col items-start justify-between gap-4 px-5 py-8 text-xs text-zinc-500 sm:flex-row sm:items-center sm:px-8">
        <div class="inline-flex items-center gap-2 text-zinc-200">
          <BrandMark size="sm" :framed="false" class="size-4 text-zinc-200" />
          <span class="font-medium tracking-[0.06em]">归源</span>
          <span class="text-zinc-600" aria-hidden="true">·</span>
          <span class="text-zinc-500">&copy; 2026</span>
        </div>

        <div class="flex items-center gap-5">
          <router-link to="/terms" class="text-zinc-400 no-underline transition-colors hover:text-zinc-100">
            使用说明
          </router-link>
          <router-link to="/privacy" class="text-zinc-400 no-underline transition-colors hover:text-zinc-100">
            隐私说明
          </router-link>
        </div>
      </div>
    </footer>
  </div>
</template>

import { ref } from 'vue'

/**
 * 画廊的全局视图状态（跨卡片共享）。
 *
 * 为什么单独放一个模块：72 张卡要听同一个开关，用 provide/inject 会多一层；
 * 用模块级 ref 最直接，且不牵扯任何组件内部状态。
 */

/** 展开全部卡片的矩阵（默认关：矩阵是「要看的时候才展开」的东西，不是首屏负担） */
export const expandAllMatrices = ref(false)

/** 离开视口太远就卸载探针（默认开：把 DOM 和内存钉在可控范围内） */
export const recycleOffscreen = ref(true)

/** 全局主题（由 App 的主题按钮驱动，仅用于显示） */
export const currentTheme = ref(document.documentElement.dataset.theme ?? 'paper')

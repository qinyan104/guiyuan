<template>
  <div class="grid min-h-dvh place-items-center bg-background p-5 text-foreground">
    <main class="w-full max-w-[560px] rounded-xl border border-border bg-card p-8 sm:p-10">
      <p class="m-0 mb-3 font-mono text-xs font-semibold tracking-widest text-muted-foreground">404</p>
      <h1 class="m-0 mb-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
        这页没有找到。
      </h1>
      <p class="m-0 max-w-[40ch] text-sm leading-relaxed text-muted-foreground">
        链接可能已经变更，或者这条路径本来就不属于归源。
        你可以回到首页重新进入，也可以直接去登录页继续工作。
      </p>
      <div class="mt-7 flex flex-wrap gap-3">
        <router-link
          to="/"
          class="inline-flex h-10 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground no-underline transition-opacity hover:opacity-90"
        >
          返回首页
        </router-link>
        <router-link
          to="/login"
          class="inline-flex h-10 items-center justify-center rounded-full border border-border bg-card px-6 text-sm font-medium text-foreground no-underline transition-colors hover:bg-muted"
        >
          前往登录
        </router-link>
      </div>
    </main>
  </div>
</template>

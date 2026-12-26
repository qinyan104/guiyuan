import type { Page } from '@playwright/test'

export function settingsSelectors(page: Page) {
  const nameInput = page.locator('#settings-profile-name')
  const nameBlock = nameInput.locator('xpath=ancestor::div[contains(@class,"flex-col")][1]')
  return {
    // 页面里同时存在 h1 标题与卡片标题「账户设置」，用 h1 避免严格模式冲突。
    title: page.getByRole('heading', { name: '账户设置', level: 1 }),
    description: page.getByText('管理个人资料、登录密码与系统数据维护。'),
    profileTab: page.getByRole('tab', { name: '个人资料' }),
    securityTab: page.getByRole('tab', { name: '登录密码' }),
    nameInput,
    nameBlock,
    saveNameButton: nameBlock.getByRole('button', { name: /保存(昵称|姓名)/ }),
    nameSavedText: nameBlock.getByText('已保存'),
    oldPasswordInput: page.locator('#settings-old-pwd'),
    newPasswordInput: page.locator('#settings-new-pwd'),
    confirmPasswordInput: page.locator('#settings-confirm-pwd'),
    updatePasswordButton: page.getByRole('button', { name: '更新密码' }),
    passwordUpdatedText: page.getByText('密码已更新'),
    passwordMismatchText: page.getByText('两次输入不一致'),
  }
}

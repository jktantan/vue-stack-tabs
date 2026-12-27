/**
 * 国际化模块。
 *
 * 自动加载 lang/ 目录下的语言文件，支持用户通过 plugin options
 * 传入自定义语言包并与内置语言深度合并。
 */
/**
 * 国际化模块。
 *
 * 自动加载 lang/ 目录下的语言文件，支持用户通过 plugin options
 * 传入自定义语言包并与内置语言深度合并。
 */
import { createI18n } from 'vue-i18n-lite'
import { isRecord } from '../utils/typeGuards'

export interface LocaleMessageOption {
  locale: string
  messages?: Record<string, unknown>
}

/** 合法的 i18n 语言包只包含字符串叶子或嵌套的同类对象。 */
export interface LocaleMessageDictionary {
  [key: string]: string | LocaleMessageDictionary
}

const DANGEROUS_MESSAGE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const normalizeMessageRecord = (messages: Record<string, unknown>): LocaleMessageDictionary => {
  const normalized: LocaleMessageDictionary = {}
  for (const [key, value] of Object.entries(messages)) {
    if (DANGEROUS_MESSAGE_KEYS.has(key)) continue
    if (typeof value === 'string') {
      normalized[key] = value
    } else if (isRecord(value)) {
      normalized[key] = normalizeMessageRecord(value)
    }
  }
  return normalized
}

const mergeMessageRecord = (
  baseMessage: LocaleMessageDictionary,
  overrideMessage: Record<string, unknown>
): LocaleMessageDictionary => {
  const mergedMessage: LocaleMessageDictionary = { ...baseMessage }
  for (const [key, value] of Object.entries(overrideMessage)) {
    if (DANGEROUS_MESSAGE_KEYS.has(key)) continue
    const existing = mergedMessage[key]
    if (typeof value === 'string') {
      mergedMessage[key] = value
    } else if (isRecord(value)) {
      mergedMessage[key] = mergeMessageRecord(typeof existing === 'object' ? existing : {}, value)
    }
  }
  return mergedMessage
}

export const mergeLocaleMessages = (
  baseMessages: Readonly<Record<string, LocaleMessageDictionary>>,
  localeI18n?: LocaleMessageOption[]
): Record<string, LocaleMessageDictionary> => {
  const combinedMessages: Record<string, LocaleMessageDictionary> = { ...baseMessages }
  if (!localeI18n) return combinedMessages

  for (const item of localeI18n) {
    if (!item.messages || DANGEROUS_MESSAGE_KEYS.has(item.locale)) continue
    combinedMessages[item.locale] = mergeMessageRecord(
      combinedMessages[item.locale] ?? {},
      item.messages
    )
  }

  return combinedMessages
}

/** 从 Vite glob 导入结果中提取内置语言文件；只计算一次，供每个 i18n 实例复用。 */
const getLangFiles = (
  modules: Record<string, { default?: Record<string, unknown> }>
): Record<string, LocaleMessageDictionary> => {
  const messages: Record<string, LocaleMessageDictionary> = {}
  for (const [path, mod] of Object.entries(modules)) {
    if (!isRecord(mod.default)) continue
    const pathName = path.substring(path.lastIndexOf('/') + 1, path.lastIndexOf('.'))
    messages[pathName] = { ...messages[pathName], ...normalizeMessageRecord(mod.default) }
  }
  return messages
}

// 非 Vite 构建环境可改用 require.context 替换；当前使用 Vite 原生 glob 即可。
const languageModules = import.meta.glob<{ default?: Record<string, unknown> }>('./lang/*', {
  eager: true
})
const builtinMessages = getLangFiles(languageModules)

/** 创建 i18n 实例，合并内置语言与用户自定义语言包 */
export default () => {
  const getI18n = (localeI18n?: LocaleMessageOption[]) =>
    createI18n({
      locale: localeI18n?.[0]?.locale ?? 'zh-CN',
      fallbackLocale: 'en',
      messages: mergeLocaleMessages(builtinMessages, localeI18n)
    })
  return { getI18n }
}

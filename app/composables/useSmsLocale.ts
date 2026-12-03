import { smsTranslate } from '../utils/smsLocale'

export function useSmsLocale() {
  const { locale } = useI18n()
  const dateLocale = computed(() => locale.value === 'zh-CN' ? 'zh-CN' : 'en-GB')
  const s = (message: string, params?: Record<string, unknown>) => smsTranslate(locale.value, message, params)
  return { s, dateLocale }
}

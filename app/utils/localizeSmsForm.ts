import type { SmsFormDescriptor } from '../composables/useSmsChat'

// These select fields contain fixed domain enums. Relationship options contain
// record names and must remain untouched, even if a name matches a UI phrase.
const ENUM_FIELDS = new Set(['type', 'session', 'status', 'decision', 'settlement', 'weekday', 'method', 'category', 'audience', 'action'])

export function localizeSmsForm(form: SmsFormDescriptor, translate: (message: string) => string): SmsFormDescriptor {
  return {
    ...form,
    submitLabel: form.submitLabel ? translate(form.submitLabel) : undefined,
    cancelLabel: form.cancelLabel ? translate(form.cancelLabel) : undefined,
    fields: form.fields.map(field => ({
      ...field,
      label: translate(field.label),
      placeholder: field.placeholder ? translate(field.placeholder) : undefined,
      help: field.help ? translate(field.help) : undefined,
      validation: field.validation && {
        ...field.validation,
        message: field.validation.message ? translate(field.validation.message) : undefined
      },
      options: ENUM_FIELDS.has(field.key)
        ? field.options?.map(option => ({ ...option, label: translate(option.label) }))
        : field.options
    }))
  }
}

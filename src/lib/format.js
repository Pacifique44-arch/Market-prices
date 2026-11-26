const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const integerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
})

/**
 * Formats a numeric RWF price with thousands separators and no decimals.
 */
export function formatPrice(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—'
  }
  return integerFormatter.format(Math.round(Number(value)))
}

/**
 * Formats an ISO date string ("YYYY-MM-DD") as "23 Nov 2026" without timezone drift.
 */
export function formatDate(dateString) {
  if (!dateString) return '—'
  const match = String(dateString).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return String(dateString)

  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  const day = Number(match[3])

  if (monthIndex < 0 || monthIndex > 11 || Number.isNaN(day)) {
    return String(dateString)
  }

  return `${day} ${SHORT_MONTHS[monthIndex]} ${year}`
}

/**
 * Formats an ISO date string ("YYYY-MM-DD") as "9 Nov" for compact chart axes.
 */
export function formatShortDate(dateString) {
  if (!dateString) return ''
  const match = String(dateString).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return String(dateString)

  const monthIndex = Number(match[2]) - 1
  const day = Number(match[3])

  if (monthIndex < 0 || monthIndex > 11 || Number.isNaN(day)) {
    return String(dateString)
  }

  return `${day} ${SHORT_MONTHS[monthIndex]}`
}

/**
 * Formats a percentage rounded to at most 1 decimal place (strips trailing ".0").
 */
export function formatCompactPercent(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—'
  }
  const rounded = Math.round(Number(value) * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}


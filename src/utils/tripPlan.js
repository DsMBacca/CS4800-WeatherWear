import { getRecommendations } from './recommendations.js'

export const MAX_TRIP_DAYS = 21
export const FORECAST_DAYS = 16
export const DEFAULT_DAY_VIEW = 3
export const FORECAST_UNAVAILABLE = 'Forecast unavailable this far ahead.'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export const TRIP_PACKING_CATEGORIES = [
  { id: 'top', label: 'Tops' },
  { id: 'bottom', label: 'Bottoms' },
  { id: 'outerwear', label: 'Outerwear' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'accessory', label: 'Accessories' },
  { id: 'weatherProtection', label: 'Weather protection' },
  { id: 'essentials', label: 'Essentials' },
  { id: 'optional', label: 'Optional' },
]

const GENERIC_RULES = [
  {
    id: 'generic-heavy-outerwear',
    category: 'outerwear',
    label: 'Heavy coat, warm layers, and gloves',
    repeat: 'once',
    test: (line) => line.startsWith('Wear a heavy coat'),
  },
  {
    id: 'generic-jacket',
    category: 'outerwear',
    label: 'Jacket or sweater',
    repeat: 'once',
    test: (line) => line.startsWith('Wear a jacket or sweater'),
  },
  {
    id: 'generic-light-jacket',
    category: 'outerwear',
    label: 'Light jacket or long sleeves',
    repeat: 'once',
    test: (line) => line.startsWith('Wear a light jacket'),
  },
  {
    id: 'generic-light-clothing',
    category: 'top',
    label: 'Light, breathable clothing',
    repeat: 'daily',
    test: (line) => line.startsWith('Wear light, breathable clothing'),
  },
  {
    id: 'generic-very-light',
    category: 'top',
    label: 'Very light clothing',
    repeat: 'daily',
    test: (line) => line.startsWith('Wear very light clothing'),
  },
  {
    id: 'generic-water',
    category: 'essentials',
    label: 'Extra water',
    repeat: 'once',
    test: (line) => line.includes('extra water'),
  },
  {
    id: 'generic-rain',
    category: 'weatherProtection',
    label: 'Umbrella or rain jacket',
    repeat: 'once',
    test: (line) => line.startsWith('Bring an umbrella'),
  },
  {
    id: 'generic-sun',
    category: 'weatherProtection',
    label: 'Sunscreen and sunglasses',
    repeat: 'once',
    test: (line) => line.startsWith('Bring sunscreen'),
  },
  {
    id: 'generic-wind',
    category: 'outerwear',
    label: 'Windbreaker',
    repeat: 'once',
    test: (line) => line.startsWith('Bring a windbreaker'),
  },
  {
    id: 'generic-casual',
    category: 'optional',
    label: 'Casual pieces',
    repeat: 'once',
    test: (line) => line.startsWith('Choose casual pieces'),
  },
  {
    id: 'generic-formal',
    category: 'optional',
    label: 'Formal pieces',
    repeat: 'once',
    test: (line) => line.startsWith('Choose formal pieces'),
  },
  {
    id: 'generic-athletic',
    category: 'optional',
    label: 'Athletic pieces',
    repeat: 'once',
    test: (line) => line.startsWith('Choose athletic pieces'),
  },
]

function parseIsoDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day))
  if (
    utc.getUTCFullYear() !== year
    || utc.getUTCMonth() !== month - 1
    || utc.getUTCDate() !== day
  ) {
    return null
  }
  return utc
}

export function addIsoDays(isoDate, days) {
  const parsed = parseIsoDate(isoDate)
  if (!parsed) return null
  parsed.setUTCDate(parsed.getUTCDate() + days)
  return parsed.toISOString().slice(0, 10)
}

export function inclusiveTripDays(startDate, endDate) {
  const start = parseIsoDate(startDate)
  const end = parseIsoDate(endDate)
  if (!start || !end) return null
  return Math.round((end - start) / 86400000) + 1
}

export function validateTripDates(startDate, endDate, today) {
  if (!parseIsoDate(today)) {
    return { ok: false, error: 'Start date must be a real date in YYYY-MM-DD format.' }
  }
  if (!parseIsoDate(startDate)) {
    return { ok: false, error: 'Start date must be a real date in YYYY-MM-DD format.' }
  }
  if (!parseIsoDate(endDate)) {
    return { ok: false, error: 'End date must be a real date in YYYY-MM-DD format.' }
  }
  if (startDate < today) {
    return { ok: false, error: 'Start date must be today or later.' }
  }
  if (endDate < startDate) {
    return { ok: false, error: 'End date must be on or after the start date.' }
  }

  const days = inclusiveTripDays(startDate, endDate)
  if (days > MAX_TRIP_DAYS) {
    return { ok: false, error: 'Trips can cover up to 21 days.' }
  }

  return { ok: true, days }
}

export function forecastWindow(startDate, endDate, today) {
  const horizon = addIsoDays(today, FORECAST_DAYS - 1)
  if (!horizon || !parseIsoDate(startDate) || !parseIsoDate(endDate)) return null
  const availableStart = startDate > today ? startDate : today
  const availableEnd = endDate < horizon ? endDate : horizon
  if (availableStart > availableEnd) return null
  return { startDate: availableStart, endDate: availableEnd }
}

export function assembleTripDays(startDate, endDate, forecastDays) {
  const byDate = new Map()
  for (const day of Array.isArray(forecastDays) ? forecastDays : []) {
    if (day?.date && !byDate.has(day.date)) byDate.set(day.date, day)
  }

  const count = inclusiveTripDays(startDate, endDate) ?? 0
  const dates = []
  for (let index = 0; index < count; index += 1) {
    dates.push(addIsoDays(startDate, index))
  }

  return dates.map((date) => {
    const forecast = byDate.get(date)
    const high = Number(forecast?.high)
    const low = Number(forecast?.low)
    const apparent = Number(forecast?.apparentTemperature)
    const precipitationProbability = Number(forecast?.precipitationProbability)
    const precipitation = Number(forecast?.precipitation)
    if (
      !forecast
      || !Number.isFinite(high)
      || !Number.isFinite(low)
      || !Number.isFinite(apparent)
      || !Number.isFinite(precipitationProbability)
      || !Number.isFinite(precipitation)
    ) {
      return { date, forecastAvailable: false }
    }

    return {
      date,
      forecastAvailable: true,
      high,
      low,
      apparentTemperature: apparent,
      precipitationProbability,
      precipitation,
      uvIndex: Number.isFinite(Number(forecast.uvIndex)) ? Number(forecast.uvIndex) : 0,
      windSpeed: Number.isFinite(Number(forecast.windSpeed)) ? Number(forecast.windSpeed) : 0,
    }
  })
}

export function pageTripDays(days, { view = DEFAULT_DAY_VIEW, offset = 0 } = {}) {
  const ordered = [...(Array.isArray(days) ? days : [])].sort((left, right) => (
    String(left?.date).localeCompare(String(right?.date))
  ))
  const selectedView = view === 'all' || view === 7 || view === 3 ? view : DEFAULT_DAY_VIEW
  if (selectedView === 'all') {
    return {
      days: ordered,
      offset: 0,
      view: selectedView,
      total: ordered.length,
      canPrevious: false,
      canNext: false,
    }
  }

  const size = selectedView
  const start = Math.min(
    Math.max(0, Number.isFinite(offset) ? offset : 0),
    Math.max(0, ordered.length - 1),
  )
  const visible = ordered.slice(start, start + size)
  return {
    days: visible,
    offset: ordered.length === 0 ? 0 : start,
    view: selectedView,
    total: ordered.length,
    canPrevious: start > 0,
    canNext: start + visible.length < ordered.length,
  }
}

function wardrobeName(line) {
  const match = line.match(
    /^From your wardrobe, (?:wear|bring) your (.+?)(?: as a layer| for rain)?\.$/,
  )
  return match ? match[1] : null
}

function piecesFromLine(line, wardrobe) {
  const name = wardrobeName(line)
  if (name) {
    const owned = wardrobe.find((item) => item.name?.trim() === name)
    const category = owned?.category || 'top'
    const key = owned?.id != null && owned.id !== ''
      ? String(owned.id)
      : name.toLowerCase()
    return [{
      id: `wardrobe-${key}`,
      category,
      label: name,
      fromWardrobe: true,
      repeat: 'once',
    }]
  }

  return GENERIC_RULES.filter((rule) => rule.test(line)).map((rule) => ({
    id: rule.id,
    category: rule.category,
    label: rule.label,
    fromWardrobe: false,
    repeat: rule.repeat,
  }))
}

function packingQuantity(piece) {
  if (piece.fromWardrobe || piece.repeat !== 'daily') return 1
  return piece.dayCount
}

export function buildTripPlan({ days, preferences = null, wardrobe = [] }) {
  if (!Array.isArray(days) || days.length === 0) {
    return {
      days: [],
      packingList: [],
      usesWardrobe: false,
      wardrobeCount: Array.isArray(wardrobe) ? wardrobe.length : 0,
    }
  }

  const owned = Array.isArray(wardrobe) ? wardrobe : []
  const source = [...days].sort((left, right) => String(left.date).localeCompare(String(right.date)))
  const daily = source.map((day) => {
    if (day.forecastAvailable === false) {
      return { date: day.date, forecastAvailable: false, items: [] }
    }

    const weather = {
      apparentTemperature: day.apparentTemperature,
      precipitationProbabilityMax: day.precipitationProbability,
      uvIndexMax: day.uvIndex ?? 0,
      windSpeed: day.windSpeed ?? 0,
    }
    const recommendation = getRecommendations(
      { weather },
      { weather },
      preferences,
      owned,
    )
    return {
      date: day.date,
      forecastAvailable: true,
      high: day.high,
      low: day.low,
      precipitationProbability: day.precipitationProbability,
      precipitation: day.precipitation,
      items: recommendation.items,
      usesWardrobe: recommendation.usesWardrobe,
    }
  })

  const buckets = new Map()
  for (const day of daily) {
    for (const line of day.items) {
      for (const piece of piecesFromLine(line, owned)) {
        const current = buckets.get(piece.id) ?? { ...piece, dayCount: 0 }
        current.dayCount += 1
        buckets.set(piece.id, current)
      }
    }
  }

  buckets.set('essentials-underwear', {
    id: 'essentials-underwear',
    category: 'essentials',
    label: 'Underwear',
    fromWardrobe: false,
    repeat: 'daily',
    dayCount: daily.length,
  })
  buckets.set('essentials-socks', {
    id: 'essentials-socks',
    category: 'essentials',
    label: 'Socks',
    fromWardrobe: false,
    repeat: 'daily',
    dayCount: daily.length,
  })

  const packingList = [...buckets.values()].map((piece) => ({
    id: piece.id,
    category: piece.category,
    label: piece.label,
    quantity: packingQuantity(piece),
    dayCount: piece.dayCount,
    fromWardrobe: piece.fromWardrobe,
    packed: false,
  }))

  return {
    days: daily,
    packingList,
    usesWardrobe: daily.some((day) => day.usesWardrobe),
    wardrobeCount: owned.length,
  }
}

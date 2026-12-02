import { getRecommendations } from './recommendations.js'

export const MAX_TRIP_DAYS = 14
export const FORECAST_DAYS = 16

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
    return { ok: false, error: 'Trips can cover up to 14 days.' }
  }

  const horizon = addIsoDays(today, FORECAST_DAYS - 1)
  if (endDate > horizon) {
    return {
      ok: false,
      error: 'End date must be within the next 16 days so a daily forecast is available.',
    }
  }

  return { ok: true, days }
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
  const daily = days.map((day) => {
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

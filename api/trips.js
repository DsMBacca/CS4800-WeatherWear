import { safeErrorLog } from '../lib/accountErrors.js'
import { requireUser } from '../lib/auth.js'
import { getPool } from '../lib/db.js'
import { loadDestinationForecast, lookupDestination } from '../lib/forecast.js'
import {
  assembleTripDays,
  buildTripPlan,
  forecastWindow,
  validateTripDates,
} from '../src/utils/tripPlan.js'

const MAX_TRIPS = 20
const TRIP_COLUMNS = `
  id,
  destination,
  start_date::text AS start_date,
  end_date::text AS end_date,
  location,
  daily_plan,
  packing_list,
  created_at,
  updated_at
`

function utcToday() {
  const now = new Date()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return `${now.getUTCFullYear()}-${month}-${day}`
}

function hasControlCharacter(value) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 31 || code === 127) return true
  }
  return false
}

function parseId(value) {
  const text = typeof value === 'number' && Number.isInteger(value) && value > 0
    ? String(value)
    : typeof value === 'string'
      ? value.trim()
      : ''
  if (!/^[1-9]\d{0,18}$/.test(text)) return null
  return text
}

function asObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      return null
    }
  }
  return null
}

function asArray(value) {
  if (Array.isArray(value)) return value
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return []
}

function mapTrip(row) {
  const plan = asObject(row.daily_plan) ?? {}
  return {
    id: String(row.id),
    destination: row.destination,
    startDate: row.start_date,
    endDate: row.end_date,
    location: asObject(row.location),
    days: Array.isArray(plan.days) ? plan.days : [],
    packingList: asArray(row.packing_list),
    usesWardrobe: Boolean(plan.usesWardrobe),
    wardrobeCount: Number.isInteger(plan.wardrobeCount) ? plan.wardrobeCount : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function parseDestination(value) {
  const destination = typeof value === 'string' ? value.trim() : ''
  if (!destination || destination.length > 120 || hasControlCharacter(destination)) {
    return { error: 'Destination must be 1–120 characters.' }
  }
  return { destination }
}

function mapPreferences(row) {
  if (!row) return null
  const comfort = row.comfort_temperature
  return {
    comfortTemperature: comfort === null || comfort === undefined ? null : Number(comfort),
    warmthPreference: row.warmth_preference ?? 'neutral',
    rainProtection: Boolean(row.rain_protection),
    clothingStyle: row.clothing_style ?? null,
  }
}

function mapWardrobeItem(row) {
  return {
    id: String(row.id),
    name: row.name,
    category: row.category,
    warmthLevel: row.warmth_level,
    rainProtection: Boolean(row.rain_protection),
    clothingStyle: row.clothing_style,
  }
}

async function defaultQuery(text, params) {
  return getPool().query(text, params)
}

export function createTripHandler({
  requireUser: requireAuth = requireUser,
  query = defaultQuery,
  loadForecast = loadDestinationForecast,
  lookupPlace = lookupDestination,
  today = utcToday,
} = {}) {
  return async function handler(req, res) {
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST, PUT, DELETE')
      return res.status(405).json({
        error: 'Method not allowed. Use GET, POST, PUT, or DELETE.',
      })
    }

    try {
      if (req.method === 'GET') return await handleGet(req, res, requireAuth, query)
      if (req.method === 'POST') {
        return await handlePost(req, res, requireAuth, query, loadForecast, lookupPlace, today)
      }
      if (req.method === 'PUT') return await handlePut(req, res, requireAuth, query)
      return await handleDelete(req, res, requireAuth, query)
    } catch (error) {
      if (error?.publicMessage) {
        return res.status(error.statusCode || 400).json({ error: error.publicMessage })
      }
      console.error('trips API error:', safeErrorLog(error))
      return res.status(500).json({
        error: 'Could not save or load trips. Please try again later.',
      })
    }
  }
}

async function handleGet(req, res, requireAuth, query) {
  const user = await requireAuth(req, res)
  if (!user) return

  const result = await query(
    `SELECT ${TRIP_COLUMNS}
     FROM trips
     WHERE user_id = $1
     ORDER BY start_date DESC, id DESC
     LIMIT ${MAX_TRIPS}`,
    [user.id],
  )

  return res.status(200).json({ trips: result.rows.map(mapTrip) })
}

async function handlePost(req, res, requireAuth, query, loadForecast, lookupPlace, today) {
  const user = await requireAuth(req, res)
  if (!user) return

  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}
  const parsedDestination = parseDestination(body.destination)
  if (parsedDestination.error) {
    return res.status(400).json({ error: parsedDestination.error })
  }

  const currentDay = typeof today === 'function' ? today() : today
  const dates = validateTripDates(body.startDate, body.endDate, currentDay)
  if (!dates.ok) {
    return res.status(400).json({ error: dates.error })
  }

  const count = await query(
    'SELECT count(*)::int AS total FROM trips WHERE user_id = $1',
    [user.id],
  )
  if (Number(count.rows[0]?.total) >= MAX_TRIPS) {
    return res.status(400).json({
      error: 'You can save up to 20 trips. Delete one before adding another.',
    })
  }

  const window = forecastWindow(body.startDate, body.endDate, currentDay)
  const forecast = window
    ? await loadForecast(parsedDestination.destination, window.startDate, window.endDate)
    : { location: await lookupPlace(parsedDestination.destination), days: [] }
  const calendarDays = assembleTripDays(body.startDate, body.endDate, forecast.days)
  const [preferencesResult, wardrobeResult] = await Promise.all([
    query(
      `SELECT comfort_temperature, warmth_preference, rain_protection, clothing_style
       FROM clothing_preferences
       WHERE user_id = $1`,
      [user.id],
    ),
    query(
      `SELECT id, name, category, warmth_level, rain_protection, clothing_style
       FROM wardrobe_items
       WHERE user_id = $1
       ORDER BY category, lower(name), id`,
      [user.id],
    ),
  ])

  const plan = buildTripPlan({
    days: calendarDays,
    preferences: mapPreferences(preferencesResult.rows[0]),
    wardrobe: wardrobeResult.rows.map(mapWardrobeItem),
  })
  const dailyPlan = {
    days: plan.days,
    usesWardrobe: plan.usesWardrobe,
    wardrobeCount: plan.wardrobeCount,
  }

  const inserted = await query(
    `INSERT INTO trips (
       user_id, destination, start_date, end_date, location, daily_plan, packing_list
     ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb)
     RETURNING ${TRIP_COLUMNS}`,
    [
      user.id,
      parsedDestination.destination,
      body.startDate,
      body.endDate,
      JSON.stringify(forecast.location),
      JSON.stringify(dailyPlan),
      JSON.stringify(plan.packingList),
    ],
  )

  return res.status(201).json(mapTrip(inserted.rows[0]))
}

async function handlePut(req, res, requireAuth, query) {
  const user = await requireAuth(req, res)
  if (!user) return

  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}
  const id = parseId(body.id)
  const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : ''
  if (!id || !itemId || itemId.length > 80) {
    return res.status(400).json({ error: 'Choose a packing item to update.' })
  }
  if (typeof body.packed !== 'boolean') {
    return res.status(400).json({ error: 'Packed must be yes or no.' })
  }

  const existing = await query(
    `SELECT packing_list
     FROM trips
     WHERE id = $1 AND user_id = $2`,
    [id, user.id],
  )
  if (existing.rows.length === 0) {
    return res.status(404).json({ error: 'That trip was not found.' })
  }

  const packingList = asArray(existing.rows[0].packing_list)
  const index = packingList.findIndex((item) => item && item.id === itemId)
  if (index === -1) {
    return res.status(404).json({ error: 'That packing item was not found.' })
  }

  const nextList = packingList.map((item, itemIndex) => (
    itemIndex === index ? { ...item, packed: body.packed } : item
  ))
  const updated = await query(
    `UPDATE trips
     SET packing_list = $3::jsonb, updated_at = now()
     WHERE id = $1 AND user_id = $2
     RETURNING ${TRIP_COLUMNS}`,
    [id, user.id, JSON.stringify(nextList)],
  )
  if (updated.rows.length === 0) {
    return res.status(404).json({ error: 'That trip was not found.' })
  }

  return res.status(200).json(mapTrip(updated.rows[0]))
}

async function handleDelete(req, res, requireAuth, query) {
  const user = await requireAuth(req, res)
  if (!user) return

  const id = parseId(req.query?.id)
  if (!id) {
    return res.status(400).json({ error: 'Choose a trip to delete.' })
  }

  const result = await query(
    'DELETE FROM trips WHERE id = $1 AND user_id = $2',
    [id, user.id],
  )
  if (result.rowCount === 0) {
    return res.status(404).json({ error: 'That trip was not found.' })
  }

  return res.status(200).json({ ok: true })
}

export default createTripHandler()

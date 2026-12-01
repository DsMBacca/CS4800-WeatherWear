import { requireUser } from '../lib/auth.js'
import { getPool } from '../lib/db.js'

const WARMTH_PREFERENCES = ['warmer', 'cooler', 'neutral']
const CLOTHING_STYLES = ['casual', 'formal', 'athletic']

function mapPreferences(row, saved) {
  const comfort = row?.comfort_temperature
  return {
    saved,
    comfortTemperature:
      comfort === null || comfort === undefined ? null : Number(comfort),
    warmthPreference: row?.warmth_preference ?? 'neutral',
    rainProtection: Boolean(row?.rain_protection),
    clothingStyle: row?.clothing_style ?? null,
    updatedAt: row?.updated_at ?? null,
  }
}

function parsePreferences(body) {
  const comfortValue = body.comfortTemperature
  let comfortTemperature = null

  if (comfortValue !== null && comfortValue !== undefined && comfortValue !== '') {
    const comfort = typeof comfortValue === 'number' ? comfortValue : Number(comfortValue)
    if (!Number.isInteger(comfort) || comfort < 30 || comfort > 100) {
      return {
        error:
          'Comfort temperature must be a whole number from 30 to 100, or left blank.',
      }
    }
    comfortTemperature = comfort
  }

  const warmthPreference = body.warmthPreference
  if (!WARMTH_PREFERENCES.includes(warmthPreference)) {
    return { error: 'Choose whether you prefer warmer, cooler, or no warmth preference.' }
  }

  if (typeof body.rainProtection !== 'boolean') {
    return { error: 'Rain protection must be on or off.' }
  }

  let clothingStyle = body.clothingStyle
  if (clothingStyle === '' || clothingStyle === undefined) {
    clothingStyle = null
  }
  if (clothingStyle !== null && !CLOTHING_STYLES.includes(clothingStyle)) {
    return { error: 'Choose casual, formal, athletic, or no style preference.' }
  }

  return {
    value: {
      comfortTemperature,
      warmthPreference,
      rainProtection: body.rainProtection,
      clothingStyle,
    },
  }
}

async function handleGet(req, res) {
  const user = await requireUser(req, res)
  if (!user) return

  const result = await getPool().query(
    `SELECT comfort_temperature, warmth_preference, rain_protection, clothing_style, updated_at
     FROM clothing_preferences
     WHERE user_id = $1`,
    [user.id],
  )

  if (result.rows.length === 0) {
    return res.status(200).json(mapPreferences(null, false))
  }

  return res.status(200).json(mapPreferences(result.rows[0], true))
}

async function handlePut(req, res) {
  const user = await requireUser(req, res)
  if (!user) return

  const parsed = parsePreferences(req.body ?? {})
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error })
  }

  const { comfortTemperature, warmthPreference, rainProtection, clothingStyle } =
    parsed.value

  const result = await getPool().query(
    `INSERT INTO clothing_preferences (
       user_id,
       comfort_temperature,
       warmth_preference,
       rain_protection,
       clothing_style,
       updated_at
     ) VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (user_id) DO UPDATE SET
       comfort_temperature = EXCLUDED.comfort_temperature,
       warmth_preference = EXCLUDED.warmth_preference,
       rain_protection = EXCLUDED.rain_protection,
       clothing_style = EXCLUDED.clothing_style,
       updated_at = now()
     RETURNING comfort_temperature, warmth_preference, rain_protection, clothing_style, updated_at`,
    [user.id, comfortTemperature, warmthPreference, rainProtection, clothingStyle],
  )

  return res.status(200).json(mapPreferences(result.rows[0], true))
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT')
    return res.status(405).json({ error: 'Method not allowed. Use GET or PUT.' })
  }

  try {
    if (req.method === 'PUT') {
      return await handlePut(req, res)
    }

    return await handleGet(req, res)
  } catch (error) {
    console.error('preferences API error:', error.message)
    return res.status(500).json({
      error: 'Could not save or load clothing preferences. Please try again later.',
    })
  }
}

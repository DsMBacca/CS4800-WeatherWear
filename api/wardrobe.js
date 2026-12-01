import { requireUser } from '../lib/auth.js'
import { getPool } from '../lib/db.js'

const CATEGORIES = ['top', 'bottom', 'outerwear', 'shoes', 'accessory']
const WARMTH_LEVELS = ['light', 'medium', 'heavy']
const CLOTHING_STYLES = ['casual', 'formal', 'athletic', 'versatile']
const MAX_WARDROBE_ITEMS = 100
const ITEM_COLUMNS = `id, name, category, warmth_level, rain_protection, clothing_style, created_at, updated_at`

function mapItem(row) {
  return {
    id: String(row.id),
    name: row.name,
    category: row.category,
    warmthLevel: row.warmth_level,
    rainProtection: Boolean(row.rain_protection),
    clothingStyle: row.clothing_style,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function hasControlCharacter(value) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code <= 31 || code === 127) return true
  }
  return false
}

function parseId(value) {
  const text =
    typeof value === 'number' && Number.isInteger(value) && value > 0
      ? String(value)
      : typeof value === 'string'
        ? value.trim()
        : ''

  if (!/^[1-9]\d{0,18}$/.test(text)) return null
  return text
}

function parseItem(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Enter the clothing item details.' }
  }

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 80 || hasControlCharacter(name)) {
    return { error: 'Clothing name must be 1–80 characters.' }
  }

  if (!CATEGORIES.includes(body.category)) {
    return { error: 'Choose a category: top, bottom, outerwear, shoes, or accessory.' }
  }

  if (!WARMTH_LEVELS.includes(body.warmthLevel)) {
    return { error: 'Choose a warmth level: light, medium, or heavy.' }
  }

  if (typeof body.rainProtection !== 'boolean') {
    return { error: 'Rain protection must be yes or no.' }
  }

  if (!CLOTHING_STYLES.includes(body.clothingStyle)) {
    return { error: 'Choose a clothing style: casual, formal, athletic, or versatile.' }
  }

  return {
    value: {
      name,
      category: body.category,
      warmthLevel: body.warmthLevel,
      rainProtection: body.rainProtection,
      clothingStyle: body.clothingStyle,
    },
  }
}

async function handleGet(req, res) {
  const user = await requireUser(req, res)
  if (!user) return

  const result = await getPool().query(
    `SELECT ${ITEM_COLUMNS}
     FROM wardrobe_items
     WHERE user_id = $1
     ORDER BY category, lower(name), id`,
    [user.id],
  )

  return res.status(200).json({ items: result.rows.map(mapItem) })
}

async function handlePost(req, res) {
  const user = await requireUser(req, res)
  if (!user) return

  const parsed = parseItem(req.body ?? {})
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error })
  }

  const count = await getPool().query(
    'SELECT count(*)::int AS total FROM wardrobe_items WHERE user_id = $1',
    [user.id],
  )
  if (Number(count.rows[0]?.total) >= MAX_WARDROBE_ITEMS) {
    return res.status(400).json({
      error: 'You can save up to 100 clothing items. Remove one before adding another.',
    })
  }

  const { name, category, warmthLevel, rainProtection, clothingStyle } = parsed.value
  const result = await getPool().query(
    `INSERT INTO wardrobe_items (
       user_id, name, category, warmth_level, rain_protection, clothing_style
     ) VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${ITEM_COLUMNS}`,
    [user.id, name, category, warmthLevel, rainProtection, clothingStyle],
  )

  return res.status(201).json(mapItem(result.rows[0]))
}

async function handlePut(req, res) {
  const user = await requireUser(req, res)
  if (!user) return

  const id = parseId(req.body?.id)
  if (!id) {
    return res.status(400).json({ error: 'Choose a clothing item to update.' })
  }

  const parsed = parseItem(req.body ?? {})
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error })
  }

  const { name, category, warmthLevel, rainProtection, clothingStyle } = parsed.value
  const result = await getPool().query(
    `UPDATE wardrobe_items
     SET name = $3,
         category = $4,
         warmth_level = $5,
         rain_protection = $6,
         clothing_style = $7,
         updated_at = now()
     WHERE id = $1 AND user_id = $2
     RETURNING ${ITEM_COLUMNS}`,
    [id, user.id, name, category, warmthLevel, rainProtection, clothingStyle],
  )

  if (result.rows.length === 0) {
    return res.status(404).json({ error: 'That clothing item was not found.' })
  }

  return res.status(200).json(mapItem(result.rows[0]))
}

async function handleDelete(req, res) {
  const user = await requireUser(req, res)
  if (!user) return

  const id = parseId(req.query?.id)
  if (!id) {
    return res.status(400).json({ error: 'Choose a clothing item to delete.' })
  }

  const result = await getPool().query(
    'DELETE FROM wardrobe_items WHERE id = $1 AND user_id = $2',
    [id, user.id],
  )

  if (result.rowCount === 0) {
    return res.status(404).json({ error: 'That clothing item was not found.' })
  }

  return res.status(200).json({ ok: true })
}

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PUT, DELETE')
    return res.status(405).json({
      error: 'Method not allowed. Use GET, POST, PUT, or DELETE.',
    })
  }

  try {
    if (req.method === 'GET') return await handleGet(req, res)
    if (req.method === 'POST') return await handlePost(req, res)
    if (req.method === 'PUT') return await handlePut(req, res)
    return await handleDelete(req, res)
  } catch (error) {
    console.error('wardrobe API error:', error.message)
    if (error?.code === '23514') {
      return res.status(400).json({ error: 'Check the clothing item and try again.' })
    }
    return res.status(500).json({
      error: 'Could not load or update your wardrobe. Please try again later.',
    })
  }
}

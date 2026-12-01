import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import process from 'node:process'
import { promisify } from 'node:util'
import { Buffer } from 'node:buffer'
import { getPool } from './db.js'

const scryptAsync = promisify(scrypt)

const COOKIE_NAME = 'ww_session'
const SESSION_DAYS = 30
const DUMMY_STORED_PASSWORD = `${'a1b2c3d4e5f60718293a4b5c6d7e8f90'}:${'ab'.repeat(64)}`

export function publicUser(row) {
  return {
    id: String(row.id),
    username: row.username,
  }
}

export function validateUsername(username) {
  if (typeof username !== 'string' || !/^[A-Za-z0-9_]{3,32}$/.test(username)) {
    return 'Username must be 3–32 characters and use only letters, numbers, and underscores.'
  }

  return ''
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return 'Password must be 8–128 characters.'
  }

  return ''
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const derived = await scryptAsync(password, salt, 64)
  return `${salt}:${derived.toString('hex')}`
}

export async function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':')
  if (!salt || !hash) return false

  const derived = await scryptAsync(password, salt, 64)
  const storedBuffer = Buffer.from(hash, 'hex')
  if (storedBuffer.length !== derived.length) return false

  return timingSafeEqual(storedBuffer, derived)
}

export async function verifyPasswordOrDummy(password, stored) {
  return verifyPassword(password, stored || DUMMY_STORED_PASSWORD)
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function readSessionToken(req) {
  const header = req.headers?.cookie
  if (!header) return null

  const parts = header.split(';')
  for (const part of parts) {
    const separator = part.indexOf('=')
    if (separator === -1) continue

    const name = part.slice(0, separator).trim()
    if (name !== COOKIE_NAME) continue

    return decodeURIComponent(part.slice(separator + 1).trim())
  }

  return null
}

function sessionCookie(value, maxAge) {
  const secure = process.env.VERCEL_ENV === 'production' ? '; Secure' : ''
  return `${COOKIE_NAME}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

export function setSessionCookie(res, token) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60
  res.setHeader('Set-Cookie', sessionCookie(encodeURIComponent(token), maxAge))
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', sessionCookie('', 0))
}

export async function createSession(res, userId) {
  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)

  await getPool().query(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, hashToken(token), expiresAt],
  )

  setSessionCookie(res, token)
}

export async function getUserFromRequest(req) {
  const token = readSessionToken(req)
  if (!token) return null

  const result = await getPool().query(
    `SELECT u.id, u.username
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.expires_at > now()`,
    [hashToken(token)],
  )

  return result.rows[0] ?? null
}

export async function deleteSession(req) {
  const token = readSessionToken(req)
  if (!token) return

  await getPool().query('DELETE FROM sessions WHERE token_hash = $1', [
    hashToken(token),
  ])
}

export async function requireUser(req, res) {
  const user = await getUserFromRequest(req)
  if (!user) {
    res.status(401).json({ error: 'Sign in to continue.' })
    return null
  }

  return user
}

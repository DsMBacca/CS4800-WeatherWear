import {
  createSession,
  hashPassword,
  publicUser,
  validatePassword,
  validateUsername,
} from '../../lib/auth.js'
import { getPool } from '../../lib/db.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed. Use POST.' })
  }

  const body = req.body ?? {}
  const username = typeof body.username === 'string' ? body.username.trim() : ''
  const password = body.password

  const usernameError = validateUsername(username)
  if (usernameError) {
    return res.status(400).json({ error: usernameError })
  }

  const passwordError = validatePassword(password)
  if (passwordError) {
    return res.status(400).json({ error: passwordError })
  }

  try {
    const passwordHash = await hashPassword(password)
    const result = await getPool().query(
      `INSERT INTO users (username, password_hash)
       VALUES ($1, $2)
       RETURNING id, username`,
      [username, passwordHash],
    )
    const user = result.rows[0]
    await createSession(res, user.id)

    return res.status(201).json({ user: publicUser(user) })
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'That username is already taken.' })
    }

    console.error('register API error:', error.message)
    return res.status(500).json({
      error: 'Account request failed. Please try again later.',
    })
  }
}

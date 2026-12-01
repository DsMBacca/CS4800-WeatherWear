import {
  createSession,
  publicUser,
  validatePassword,
  validateUsername,
  verifyPasswordOrDummy,
} from '../../lib/auth.js'
import { getPool } from '../../lib/db.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed. Use POST.' })
  }

  const body = req.body ?? {}
  const username = typeof body.username === 'string' ? body.username.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''

  const usernameError = validateUsername(username)
  const passwordError = validatePassword(password)
  if (usernameError || passwordError) {
    return res.status(401).json({ error: 'Invalid username or password.' })
  }

  try {
    const result = await getPool().query(
      `SELECT id, username, password_hash
       FROM users
       WHERE lower(username) = lower($1)`,
      [username],
    )
    const user = result.rows[0]
    const passwordMatches = await verifyPasswordOrDummy(
      password,
      user?.password_hash,
    )

    if (!user || !passwordMatches) {
      return res.status(401).json({ error: 'Invalid username or password.' })
    }

    await createSession(res, user.id)
    return res.status(200).json({ user: publicUser(user) })
  } catch (error) {
    console.error('login API error:', error.message)
    return res.status(500).json({
      error: 'Account request failed. Please try again later.',
    })
  }
}

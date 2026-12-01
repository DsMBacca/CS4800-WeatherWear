import { accountFailure } from '../../lib/accountErrors.js'
import { parseRegistration } from '../../lib/accountValidation.js'
import {
  createSessionWithClient,
  hashPassword,
  insertUser,
  publicUser,
  setSessionCookie,
} from '../../lib/auth.js'
import { getPool } from '../../lib/db.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed. Use POST.' })
  }

  const parsed = parseRegistration(req.body)
  if (!parsed.ok) {
    return res.status(parsed.status).json({ error: parsed.error })
  }

  let client
  try {
    const passwordHash = await hashPassword(parsed.password)
    client = await getPool().connect()
    await client.query('BEGIN')
    const user = await insertUser(client, parsed.username, passwordHash)
    const token = await createSessionWithClient(client, user.id)
    await client.query('COMMIT')
    setSessionCookie(res, token)
    return res.status(201).json({ user: publicUser(user) })
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // Keep the original registration error.
      }
    }

    const failure = accountFailure(error, 'register')
    console.error('register failed', failure.log)
    return res.status(failure.status).json({ error: failure.error })
  } finally {
    client?.release()
  }
}

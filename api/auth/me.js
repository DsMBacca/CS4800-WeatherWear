import { safeErrorLog } from '../../lib/accountErrors.js'
import {
  clearSessionCookie,
  getUserFromRequest,
  publicUser,
  readSessionToken,
} from '../../lib/auth.js'

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed. Use GET.' })
  }

  try {
    const token = readSessionToken(req)
    const user = await getUserFromRequest(req)

    if (token && !user) {
      clearSessionCookie(res)
    }

    return res.status(200).json({ user: user ? publicUser(user) : null })
  } catch (error) {
    console.error('session failed', safeErrorLog(error))
    return res.status(500).json({
      error: 'Account request failed. Please try again later.',
    })
  }
}

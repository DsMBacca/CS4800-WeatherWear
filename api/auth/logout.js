import { clearSessionCookie, deleteSession } from '../../lib/auth.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed. Use POST.' })
  }

  try {
    await deleteSession(req)
    clearSessionCookie(res)
    return res.status(200).json({ ok: true })
  } catch (error) {
    console.error('logout API error:', error.message)
    return res.status(500).json({
      error: 'Account request failed. Please try again later.',
    })
  }
}

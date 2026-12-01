const SAFE_TOKEN = /^[A-Za-z0-9_]{1,80}$/

const CONNECTION_CODES = new Set([
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '53300',
  '57P01',
  '57P02',
  '57P03',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT',
])

function safeToken(value) {
  return typeof value === 'string' && SAFE_TOKEN.test(value) ? value : undefined
}

export function safeErrorLog(error) {
  return Object.fromEntries(
    Object.entries({
      code: safeToken(error?.code),
      severity: safeToken(error?.severity),
      table: safeToken(error?.table),
      constraint: safeToken(error?.constraint),
      routine: safeToken(error?.routine),
    }).filter(([, value]) => value !== undefined),
  )
}

function unavailableMessage(action) {
  if (action === 'login') {
    return "We couldn't sign you in. Please try again later."
  }

  return "We couldn't create your account. Please try again later."
}

export function accountFailure(error, action) {
  const code = typeof error?.code === 'string' ? error.code : ''
  const constraint = typeof error?.constraint === 'string' ? error.constraint : ''
  const table = typeof error?.table === 'string' ? error.table : ''
  const log = safeErrorLog(error)

  if (
    action === 'register' &&
    code === '23505' &&
    (table === 'users' || constraint.includes('username'))
  ) {
    return {
      status: 409,
      error: 'That username is already taken.',
      log,
    }
  }

  if (code === '23514' && action === 'register') {
    return {
      status: 400,
      error: 'That username could not be saved. Use 3–32 letters, numbers, or underscores.',
      log,
    }
  }

  if (CONNECTION_CODES.has(code) || error?.message === 'DATABASE_URL is not configured.') {
    return {
      status: 500,
      error: "We couldn't reach the account service. Please try again later.",
      log,
    }
  }

  return {
    status: 500,
    error: unavailableMessage(action),
    log,
  }
}

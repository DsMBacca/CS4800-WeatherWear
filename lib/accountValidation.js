const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,32}$/

export function validateUsername(username) {
  if (typeof username !== 'string' || username.trim() === '') {
    return 'Username is required.'
  }

  if (!USERNAME_PATTERN.test(username.trim())) {
    return 'Username must be 3–32 characters and use only letters, numbers, and underscores.'
  }

  return ''
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    return 'Password is required.'
  }

  if (password.length < 8 || password.length > 128) {
    return 'Password must be 8–128 characters.'
  }

  return ''
}

export function parseRegistration(body) {
  const record = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
  const username = typeof record.username === 'string' ? record.username.trim() : ''
  const password = record.password
  const usernameError = validateUsername(username)
  if (usernameError) {
    return { ok: false, status: 400, error: usernameError }
  }

  const passwordError = validatePassword(password)
  if (passwordError) {
    return { ok: false, status: 400, error: passwordError }
  }

  return { ok: true, username, password }
}

export function messageFromAccountResponse(data, fallback) {
  const message = data?.error
  if (typeof message === 'string' && message.trim()) {
    return message
  }

  return fallback
}

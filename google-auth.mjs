const googleRedirect = 'https://comsci-cu-planner.glazedbaron256.chatgpt.site/auth/google/callback';
const redirectUriFor = env => env?.GOOGLE_REDIRECT_URI || googleRedirect;
const sessionCookie = '__Host-termnee_session';
const oauthCookie = '__Host-termnee_oauth';
const attemptSeconds = 600;
const sessionSeconds = 7 * 86400;
const encodedToken = /^[A-Za-z0-9_-]{43}$/;
const encodeText = new TextEncoder();
let certificateCache;

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid encoding');
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), character => character.charCodeAt(0));
}

function randomToken() {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function tokenHash(value) {
  return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encodeText.encode(value))));
}

function cookieValue(request, name) {
  const cookies = (request.headers.get('cookie') || '').split(';').map(part => part.trim());
  const matches = cookies.filter(part => part.startsWith(name + '='));
  const value = matches.length === 1 ? matches[0].slice(name.length + 1) : '';
  return encodedToken.test(value) ? value : null;
}

function authCookie(name, value = '', seconds = 0) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
}

function redirectAuth(location, cookies = []) {
  const headers = new Headers({ ...privateHeaders, location, 'referrer-policy': 'no-referrer' });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(null, { status: 303, headers });
}

function signInFailure(reason, detail) {
  // Record only the failed stage and fixed error classes, never codes or identity claims.
  console.warn('term-nee-oauth callback failed', reason, detail ?? '');
  return redirectAuth('/?signin=retry', [authCookie(oauthCookie)]);
}

async function sessionUser(request, db) {
  const token = cookieValue(request, sessionCookie);
  if (!token || !db) return null;
  const row = await db.prepare('SELECT user_id FROM auth_sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await tokenHash(token), Date.now()).first();
  return row?.user_id || null;
}

async function startGoogle(request, env) {
  const { DB: db, GOOGLE_CLIENT_ID: clientId } = env;
  // Ignore speculative or cross-site requests to this state-changing navigation.
  if (request.headers.get('sec-fetch-site') === 'cross-site' || request.headers.has('sec-purpose')) {
    return json({ error: 'use the sign-in page' }, 403);
  }
  const now = Date.now();
  const previous = cookieValue(request, oauthCookie);
  if (previous) {
    await db.prepare('DELETE FROM oauth_attempts WHERE state_hash = ?').bind(await tokenHash(previous)).run();
  }
  await db.prepare('DELETE FROM oauth_attempts WHERE expires_at <= ?').bind(now).run();
  // Bound outstanding attempts without storing IP addresses.
  const state = randomToken(), nonce = randomToken(), verifier = randomToken();
  const recorded = await db.prepare(`INSERT INTO oauth_attempts (state_hash, verifier, nonce, expires_at)
      SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM oauth_attempts) < 2000 RETURNING state_hash`)
    .bind(await tokenHash(state), verifier, nonce, now + attemptSeconds * 1000).first();
  if (!recorded) return json({ error: 'try again later' }, 429, { 'retry-after': '60' });
  const query = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUriFor(env), response_type: 'code', scope: 'openid',
    state, nonce, code_challenge: await tokenHash(verifier), code_challenge_method: 'S256', prompt: 'select_account',
  });
  return redirectAuth(`https://accounts.google.com/o/oauth2/v2/auth?${query}`, [authCookie(oauthCookie, state, attemptSeconds)]);
}

async function googlePublicKey(kid) {
  if (!certificateCache || Date.now() >= certificateCache.expiresAt) {
    const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { redirect: 'manual', signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Unavailable certificates');
    const { keys } = await readJson(response, 65_536);
    if (!Array.isArray(keys)) throw new Error('Invalid certificates');
    const age = /\bmax-age=(\d+)/i.exec(response.headers.get('cache-control') || '');
    certificateCache = { keys, expiresAt: Date.now() + Math.min(3600, Number(age?.[1] || 60)) * 1000 };
  }
  const jwk = certificateCache.keys.find(key => key?.kid === kid && key.kty === 'RSA' && key.use === 'sig' && key.alg === 'RS256');
  if (!jwk) throw new Error('Unknown certificate');
  return crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
}

async function googleSubject(token, clientId, nonce) {
  if (typeof token !== 'string' || token.length > 16_384) throw new Error('Invalid identity token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid identity token');
  const [encodedHeader, encodedClaims, signature] = parts;
  const decode = value => JSON.parse(new TextDecoder().decode(fromBase64Url(value)));
  const header = decode(encodedHeader);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(header.kid)) throw new Error('Invalid signing key');
  const signed = encodeText.encode(`${encodedHeader}.${encodedClaims}`);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', await googlePublicKey(header.kid), fromBase64Url(signature), signed);
  if (!valid) throw new Error('Invalid identity signature');
  const claims = decode(encodedClaims);
  const now = Math.floor(Date.now() / 1000);
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) || claims.aud !== clientId ||
      (claims.azp !== undefined && claims.azp !== clientId) || claims.nonce !== nonce ||
      !Number.isSafeInteger(claims.exp) || claims.exp <= now || !Number.isSafeInteger(claims.iat) ||
      claims.iat > now + 60 || claims.iat < now - attemptSeconds ||
      typeof claims.sub !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub)) {
    throw new Error('Invalid identity claims');
  }
  return claims.sub;
}

async function finishGoogle(request, url, env) {
  const { DB: db, GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;
  const state = cookieValue(request, oauthCookie);
  if (url.searchParams.has('error')) return signInFailure('google-consent');
  if (!state) return signInFailure('browser-state-missing');
  if (url.searchParams.get('state') !== state) return signInFailure('browser-state-mismatch');
  const attempt = await db.prepare('DELETE FROM oauth_attempts WHERE state_hash = ? AND expires_at > ? RETURNING verifier, nonce')
    .bind(await tokenHash(state), Date.now()).first();
  const code = url.searchParams.get('code');
  if (!attempt) return signInFailure('oauth-attempt-missing');
  if (!code || code.length > 4096) return signInFailure('provider-code-missing');
  let response;
  try {
    response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUriFor(env),
        grant_type: 'authorization_code', code_verifier: attempt.verifier,
      }).toString(),
    });
  } catch {
    return signInFailure('token-request-unavailable');
  }
  if (!response.ok) {
    const problem = await readJson(response, 4096).catch(() => null);
    const allowed = ['invalid_client', 'invalid_grant', 'invalid_request', 'unauthorized_client', 'unsupported_grant_type'];
    return signInFailure('token-request-rejected', allowed.includes(problem?.error) ? problem.error : response.status);
  }
  let subject;
  try {
    const { id_token: identity } = await readJson(response, 65_536);
    subject = await googleSubject(identity, clientId, attempt.nonce);
  } catch {
    return signInFailure('identity-verification-failed');
  }
  const id = `google:${subject}`;
  const token = randomToken();
  const now = Date.now();
  const previous = cookieValue(request, sessionCookie);
  if (previous) await db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(await tokenHash(previous)).run();
  await db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').bind(now).run();
  await db.prepare('INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await tokenHash(token), id, now + sessionSeconds * 1000).run();
  console.info('term-nee-oauth session created');
  return redirectAuth('/', [authCookie(oauthCookie), authCookie(sessionCookie, token, sessionSeconds)]);
}

async function googleAuth(request, url, env) {
  if (url.pathname === '/auth/signout') {
    if (request.method !== 'POST') return json({ error: 'method' }, 405, { allow: 'POST' });
    if (request.headers.get('origin') !== url.origin) return json({ error: 'origin' }, 403);
    const token = cookieValue(request, sessionCookie);
    if (token && !env.DB) return json({ error: 'storage unavailable' }, 503);
    if (token) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(await tokenHash(token)).run();
    return json({ ok: true }, 200, { 'set-cookie': authCookie(sessionCookie) });
  }
  if (!['/auth/google', '/auth/google/callback'].includes(url.pathname)) return json({ error: 'not found' }, 404);
  if (request.method !== 'GET') return json({ error: 'method' }, 405, { allow: 'GET' });
  const missing = [
    !env.DB && 'DB',
    !env.GOOGLE_CLIENT_ID && 'GOOGLE_CLIENT_ID',
    !env.GOOGLE_CLIENT_SECRET && 'GOOGLE_CLIENT_SECRET',
    url.origin !== new URL(redirectUriFor(env)).origin && `origin(${url.origin}!=${new URL(redirectUriFor(env)).origin})`,
  ].filter(Boolean);
  if (missing.length) {
    return json({ error: 'sign-in unavailable', missing }, 503);
  }
  if (url.pathname === '/auth/google') return startGoogle(request, env);
  try {
    return await finishGoogle(request, url, env);
  } catch {
    return signInFailure('session-storage-failed');
  }
}

import crypto from 'crypto';
import jwt from 'jsonwebtoken';

// Verifies Apple and Google sign-in tokens server-side, so a client cannot
// log in as another user just by sending that user's email address.

const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';
const KEY_CACHE_MS = 6 * 60 * 60 * 1000;

// Bundle IDs allowed as the Apple token audience. Both IDs are accepted so
// installs of the previous app keep working next to the new one.
const DEFAULT_APPLE_BUNDLE_IDS = 'com.devsynx.kingdomfocus,com.hassanjaber.saviored';

const splitList = (value) =>
  (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export const appleAudiences = () =>
  splitList(process.env.APPLE_BUNDLE_IDS || DEFAULT_APPLE_BUNDLE_IDS);

let appleKeyCache = { keys: null, fetchedAt: 0 };

const fetchJson = async (url, options = {}) => {
  const res = await fetch(url, options);
  if (!res.ok) {
    const err = new Error(`Request to ${new URL(url).host} failed with ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
};

export const getAppleKeys = async (forceRefresh = false) => {
  const fresh = Date.now() - appleKeyCache.fetchedAt < KEY_CACHE_MS;
  if (!forceRefresh && appleKeyCache.keys && fresh) return appleKeyCache.keys;
  const data = await fetchJson(APPLE_KEYS_URL);
  appleKeyCache = { keys: data.keys || [], fetchedAt: Date.now() };
  return appleKeyCache.keys;
};

export class InvalidTokenError extends Error {}

/**
 * Verify an Apple identity token. Returns its payload ({ sub, email, ... }).
 * `getKeys` can be injected for tests.
 */
export const verifyAppleIdentityToken = async (identityToken, getKeys = getAppleKeys) => {
  const decoded = jwt.decode(identityToken, { complete: true });
  const kid = decoded?.header?.kid;
  if (!kid) throw new InvalidTokenError('Malformed Apple identity token');

  let jwk = (await getKeys()).find((k) => k.kid === kid);
  if (!jwk) jwk = (await getKeys(true)).find((k) => k.kid === kid);
  if (!jwk) throw new InvalidTokenError('Unknown Apple signing key');

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  try {
    return jwt.verify(identityToken, publicKey, {
      algorithms: ['RS256'],
      issuer: APPLE_ISSUER,
      audience: appleAudiences(),
    });
  } catch (e) {
    throw new InvalidTokenError(`Invalid Apple identity token: ${e.message}`);
  }
};

/**
 * Verify a Google ID token or access token with Google and return the
 * verified { email, emailVerified, sub, name, picture }.
 * If GOOGLE_CLIENT_IDS is set, an ID token's audience must be one of them.
 * `fetcher` can be injected for tests.
 */
export const verifyGoogleCredential = async ({ idToken, accessToken }, fetcher = fetchJson) => {
  let info;
  try {
    if (idToken) {
      info = await fetcher(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
      );
      const allowed = splitList(process.env.GOOGLE_CLIENT_IDS);
      if (allowed.length && !allowed.includes(info.aud)) {
        throw new InvalidTokenError('Google token was issued for another app');
      }
      if (!['accounts.google.com', 'https://accounts.google.com'].includes(info.iss)) {
        throw new InvalidTokenError('Google token has an unexpected issuer');
      }
    } else if (accessToken) {
      info = await fetcher('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } else {
      throw new InvalidTokenError('Google ID token or access token is required');
    }
  } catch (e) {
    if (e instanceof InvalidTokenError) throw e;
    if (e.status && e.status < 500) throw new InvalidTokenError('Invalid Google credential');
    throw e;
  }

  const emailVerified = info.email_verified === true || info.email_verified === 'true';
  if (!info.email || !emailVerified) {
    throw new InvalidTokenError('Google account email is missing or not verified');
  }
  return {
    // Same form the app sent before, so existing accounts still match.
    email: info.email,
    emailVerified,
    sub: info.sub,
    name: info.name,
    picture: info.picture,
  };
};

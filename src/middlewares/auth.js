import { unauthorized } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(unauthorized('Missing Bearer access token'));
  }

  const token = header.slice(7).trim();
  try {
    const decoded = verifyAccessToken(token);
    req.user = {
      id: decoded.sub,
      email: decoded.email,
      username: decoded.username ?? null,
    };
    return next();
  } catch {
    return next(unauthorized('Invalid or expired access token'));
  }
}

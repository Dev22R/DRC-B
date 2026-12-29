import * as authService from './auth.service.js';
import {
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
  clearRefreshCookie,
} from '../../utils/jwt.js';

export async function requestOtp(req, res) {
  const result = await authService.requestOtp(req.body.email);
  res.json({ success: true, data: result });
}

export async function verifyOtp(req, res) {
  const result = await authService.verifyOtp(req.body.email, req.body.otp, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });
  setRefreshCookie(res, result.refreshToken);
  res.json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      isNewUser: result.isNewUser,
      user: result.user,
    },
  });
}

export async function refresh(req, res) {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
  const result = await authService.refreshSession(rawToken, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });
  setRefreshCookie(res, result.refreshToken);
  res.json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
    },
  });
}

export async function logout(req, res) {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
  await authService.logoutSession(rawToken);
  clearRefreshCookie(res);
  res.json({ success: true, data: { message: 'Logged out successfully' } });
}

export async function me(req, res) {
  const user = await authService.getMe(req.user.id);
  res.json({ success: true, data: { user } });
}

export async function updateProfile(req, res) {
  const user = await authService.updateProfile(req.user.id, req.body);
  res.json({ success: true, data: { user } });
}

export async function saveKeyBackup(req, res) {
  const result = await authService.saveKeyBackup(
    req.user.id,
    req.body.encryptedKeyBackup
  );
  res.json({ success: true, data: result });
}

export async function getKeyBackup(req, res) {
  const result = await authService.getKeyBackup(req.user.id);
  res.json({ success: true, data: result });
}

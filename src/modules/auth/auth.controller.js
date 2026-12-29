import * as authService from './auth.service.js';
import {
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
  clearRefreshCookie,
} from '../../utils/jwt.js';

export async function register(req, res) {
  const result = await authService.registerWithPhone(req.body.phone, req.body.password, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });
  setRefreshCookie(res, result.refreshToken);
  res.status(201).json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      isNewUser: true,
      user: result.user,
    },
  });
}

export async function login(req, res) {
  const result = await authService.loginWithPhone(req.body.phone, req.body.password, {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  });
  setRefreshCookie(res, result.refreshToken);
  res.json({
    success: true,
    data: {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      isNewUser: false,
      user: result.user,
    },
  });
}

export async function requestEmailOtp(req, res) {
  const result = await authService.requestEmailVerificationOtp(req.user.id, req.body.email);
  res.json({ success: true, data: result });
}

export async function verifyEmailOtp(req, res) {
  const user = await authService.verifyEmailVerificationOtp(
    req.user.id,
    req.body.email,
    req.body.otp
  );
  res.json({ success: true, data: { user } });
}

export async function forgotRequestOtp(req, res) {
  const result = await authService.requestForgotPasswordOtp(req.body.email);
  res.json({ success: true, data: result });
}

export async function forgotResetPassword(req, res) {
  const result = await authService.resetPasswordWithEmailOtp(
    req.body.email,
    req.body.otp,
    req.body.newPassword
  );
  clearRefreshCookie(res);
  res.json({ success: true, data: result });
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

export async function updateAvatar(req, res) {
  const user = await authService.updateAvatar(req.user.id, req.body);
  res.json({ success: true, data: { user } });
}

export async function deleteAvatar(req, res) {
  const user = await authService.deleteAvatar(req.user.id);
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

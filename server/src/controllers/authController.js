const jwt = require('jsonwebtoken');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const env = require('../config/env');
const User = require('../models/User');
const PasswordResetToken = require('../models/PasswordResetToken');
const { randomToken, hashToken } = require('../utils/security');
const { sendEmail, sendWhatsapp } = require('../services/notificationService');

function signToken(user) {
  return jwt.sign({ sub: user._id, role: user.role, tenantId: user.tenantId }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

function publicUser(user) {
  const obj = user.toObject ? user.toObject() : user;
  delete obj.password;
  return obj;
}

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) throw new ApiError(400, 'Email and password are required');
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
  if (!user || user.status !== 'ACTIVE') throw new ApiError(401, 'Invalid credentials');
  const ok = await user.comparePassword(password);
  if (!ok) throw new ApiError(401, 'Invalid credentials');
  user.lastLoginAt = new Date();
  await user.save();
  res.json({ token: signToken(user), user: publicUser(user) });
});

exports.me = asyncHandler(async (req, res) => {
  res.json({ user: req.user, employee: req.employee });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || newPassword.length < 8) throw new ApiError(400, 'New password must be at least 8 characters');
  const user = await User.findById(req.user._id).select('+password');
  const ok = await user.comparePassword(currentPassword || '');
  if (!ok) throw new ApiError(401, 'Current password is incorrect');
  user.password = newPassword;
  user.forcePasswordChange = false;
  await user.save();
  res.json({ message: 'Password changed successfully' });
});

exports.forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email) throw new ApiError(400, 'Email is required');
  const user = await User.findOne({ email: email.toLowerCase(), status: 'ACTIVE' });
  if (user) {
    const token = randomToken(24);
    await PasswordResetToken.create({
      tenantId: user.tenantId,
      userId: user._id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      channel: 'BOTH'
    });
    const resetUrl = `${env.clientUrl}/reset-password?email=${encodeURIComponent(user.email)}&token=${encodeURIComponent(token)}`;
    const body = `Hi ${user.name},\n\nUse this link to reset your HRMS password. It is valid for 1 hour:\n${resetUrl}\n\nIf you did not request this, ignore this message.`;
    await sendEmail({ tenantId: user.tenantId, to: user.email, subject: 'Reset your HRMS password', body });
    await sendWhatsapp({ tenantId: user.tenantId, to: user.phone, body: `HRMS password reset link valid for 1 hour: ${resetUrl}` });
  }
  res.json({ message: 'If the email exists, reset instructions have been sent.' });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const { email, token, newPassword } = req.body;
  if (!email || !token || !newPassword) throw new ApiError(400, 'Email, token and new password are required');
  if (newPassword.length < 8) throw new ApiError(400, 'New password must be at least 8 characters');
  const user = await User.findOne({ email: email.toLowerCase(), status: 'ACTIVE' });
  if (!user) throw new ApiError(400, 'Invalid or expired reset token');
  const reset = await PasswordResetToken.findOne({
    userId: user._id,
    tokenHash: hashToken(token),
    usedAt: null,
    expiresAt: { $gt: new Date() }
  });
  if (!reset) throw new ApiError(400, 'Invalid or expired reset token');
  user.password = newPassword;
  user.forcePasswordChange = false;
  await user.save();
  reset.usedAt = new Date();
  await reset.save();
  res.json({ message: 'Password reset successfully. You can login now.' });
});

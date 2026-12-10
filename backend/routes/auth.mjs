import express from 'express';
import {
  findUserByEmail,
  createUser,
  updateUser,
  verifyAccountEmail,
  createVerificationToken,
  findResetToken,
  createResetToken,
  resetAccountPassword,
  recordLogin,
  recordActivity,
  toPublicUser,
  notificationExists,
  markNotification
} from '../config/database.mjs';
import { hashPassword, verifyPassword, generateRandomToken } from '../config/auth.mjs';
import { sendVerificationEmail, sendPasswordResetEmail, emailConfigured } from '../config/email.mjs';
import {
  authenticateToken,
  optionalAuth,
  requireSession,
  setAuthCookie,
  clearAuthCookie
} from '../middleware/auth.mjs';
import {
  authLimiter,
  passwordResetLimiter,
  verificationLimiter,
  emailLimiter
} from '../middleware/rateLimiter.mjs';
import {
  validateEmail,
  validatePassword,
  validateName,
  sanitizeEmail,
  sanitizeName
} from '../middleware/validation.mjs';
import { assessLogin, loginContext } from '../services/security.mjs';
import { notifyLogin, notifyPasswordChanged } from '../services/notifications.mjs';

const router = express.Router();
const PASSWORD_REQUIREMENTS =
  'Use at least 8 characters, including uppercase, lowercase and a number. Maximum 72 UTF-8 bytes.';

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

async function logActivity(userId, type, label, details) {
  try {
    await recordActivity(userId, type, label, details);
  } catch (error) {
    console.error('Account activity could not be recorded:', error.code || error.name);
  }
}

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function devLink(result) {
  if (isProduction()) return undefined;
  if (result.emailSent) return undefined;
  return result.url;
}

router.get('/me', optionalAuth, (req, res) => {
  res.json({ user: req.user ? toPublicUser(req.user) : null });
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ message: 'Logged out successfully.' });
});

router.post('/register', authLimiter, async (req, res) => {
  try {
    const sanitizedName = sanitizeName(req.body?.name);
    const sanitizedEmail = sanitizeEmail(req.body?.email);
    const password = req.body?.password;
    const acceptTerms = req.body?.acceptTerms === true;

    if (!validateName(sanitizedName)) {
      return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
    }
    if (!validateEmail(sanitizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!validatePassword(password)) {
      return res.status(400).json({
        error: PASSWORD_REQUIREMENTS
      });
    }
    if (!acceptTerms) {
      return res.status(400).json({
        error: 'Please confirm that you accept the Terms and have read the Privacy Policy.'
      });
    }

    if (await findUserByEmail(sanitizedEmail)) {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }

    const context = loginContext(req);
    const hashedPassword = await hashPassword(password);
    const user = await createUser({
      name: sanitizedName,
      email: sanitizedEmail,
      passwordHash: hashedPassword,
      isVerified: false,
      security: {
        lastLogin: {
          at: new Date().toISOString(),
          ipHash: context.ipHash,
          country: context.country,
          location: context.location,
          device: context.device
        }
      }
    });

    if (!user) return res.status(409).json({ error: 'An account with that email already exists.' });

    const verificationToken = generateRandomToken();
    await createVerificationToken({
      userId: user._id,
      token: verificationToken,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    });

    const emailResult = await sendVerificationEmail(sanitizedEmail, verificationToken, sanitizedName);
    await logActivity(user._id, 'account', 'Account created', {
      location: context.location,
      device: context.device.label
    });
    setAuthCookie(res, user);

    res.status(201).json({
      message: emailResult.sent
        ? 'Registration successful. Check your email to verify your account.'
        : isProduction()
          ? 'Registration successful, but the verification email could not be delivered. Try “Resend verification” from your account later.'
          : emailConfigured()
            ? 'Registration successful, but the verification email could not be delivered. Use the development verification link below.'
            : 'Registration successful. Email delivery is not configured, so use the verification link below.',
      user: toPublicUser(user),
      verification: {
        emailSent: emailResult.sent,
        configured: emailConfigured(),
        devVerificationUrl: devLink({
          emailSent: emailResult.sent,
          url: emailResult.verificationUrl
        })
      }
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Server error during registration.' });
  }
});

router.post('/login', authLimiter, async (req, res) => {
  try {
    const sanitizedEmail = sanitizeEmail(req.body?.email);
    const password = req.body?.password;

    if (!validateEmail(sanitizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 1024) {
      return res.status(400).json({ error: 'Password is required.' });
    }

    const user = await findUserByEmail(sanitizedEmail);
    const credentials = user && { passwordHash: user.passwordHash, tokenVersion: user.tokenVersion };
    if (!credentials || !(await verifyPassword(password, credentials.passwordHash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({
        error: 'This account is suspended. Contact support if you believe this is a mistake.'
      });
    }

    const context = loginContext(req);
    const assessment = assessLogin(user, context);
    const updated = await recordLogin(user._id, context, credentials);
    if (!updated) return res.status(401).json({ error: 'Sign-in did not complete. Please try again.' });
    setAuthCookie(res, updated.user);

    notifyLogin({
      user: updated?.user || user,
      context,
      suspicious: assessment.suspicious
    }).catch(() => {});

    res.json({
      user: toPublicUser(updated?.user || user),
      security: { suspicious: assessment.suspicious }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

router.post('/verify-email', emailLimiter, async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token) return res.status(400).json({ error: 'Verification token is required.' });

    const user = await verifyAccountEmail(token);
    if (!user) {
      return res.status(400).json({ error: 'This verification link is invalid or has expired.' });
    }

    await logActivity(user._id, 'security', 'Email address verified');

    res.json({
      message: 'Email verified successfully.',
      user: user ? toPublicUser(user) : null
    });
  } catch (error) {
    console.error('Verify email error:', error);
    res.status(500).json({ error: 'Server error during email verification.' });
  }
});

router.post('/resend-verification', authenticateToken, requireSession, verificationLimiter, async (req, res) => {
  try {
    if (req.user.isVerified) {
      return res.status(400).json({ error: 'This email address is already verified.' });
    }

    const bucket = `verification:${req.user._id}:${Math.floor(Date.now() / (10 * 60 * 1000))}`;
    if (await notificationExists(bucket)) {
      return res.status(429).json({
        error: 'A verification email was sent recently. Wait ten minutes before requesting another.'
      });
    }
    const token = generateRandomToken();
    await createVerificationToken({
      userId: req.user._id,
      token,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    });

    const emailResult = await sendVerificationEmail(req.user.email, token, req.user.name);
    if (emailResult.sent) await markNotification(req.user._id, bucket, 'verification');
    res.status(!emailResult.sent && isProduction() ? 503 : 200).json({
      message: emailResult.sent
        ? 'A new verification email has been sent.'
        : isProduction()
          ? 'The verification email could not be delivered. Check the server email configuration and try again.'
          : emailConfigured()
            ? 'The verification email could not be delivered. Use the development link below.'
            : 'Email delivery is not configured. Use the development link below.',
      verification: {
        emailSent: emailResult.sent,
        devVerificationUrl: devLink({
          emailSent: emailResult.sent,
          url: emailResult.verificationUrl
        })
      }
    });
  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({ error: 'Could not send a verification email.' });
  }
});

router.post('/forgot-password', passwordResetLimiter, async (req, res) => {
  try {
    const sanitizedEmail = sanitizeEmail(req.body?.email);
    if (!validateEmail(sanitizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const user = await findUserByEmail(sanitizedEmail);
    const genericMessage = 'If an account exists, check your inbox for a password reset link.';

    if (!user) return res.json({ message: genericMessage });

    const bucket = `reset:${user._id}:${Math.floor(Date.now() / (10 * 60 * 1000))}`;
    if (await notificationExists(bucket)) {
      return res.json({ message: genericMessage });
    }
    const resetToken = generateRandomToken();
    await createResetToken({
      userId: user._id,
      token: resetToken,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString()
    });

    const emailResult = await sendPasswordResetEmail(sanitizedEmail, resetToken, user.name);
    if (emailResult.sent) await markNotification(user._id, bucket, 'password-reset');
    if (isProduction()) return res.json({ message: genericMessage });
    res.json({
      message: genericMessage,
      reset: {
        emailSent: emailResult.sent,
        devResetUrl: devLink({ emailSent: emailResult.sent, url: emailResult.resetUrl })
      }
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Server error during password reset request.' });
  }
});

router.post('/reset-password', passwordResetLimiter, async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const password = req.body?.password;
    const confirmPassword = req.body?.confirmPassword;

    if (!token) return res.status(400).json({ error: 'Reset token is required.' });
    if (!validatePassword(password)) {
      return res.status(400).json({
        error: PASSWORD_REQUIREMENTS
      });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const resetToken = await findResetToken(token);
    if (!resetToken) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    }

    const hashedPassword = await hashPassword(password);
    const updated = await resetAccountPassword(token, hashedPassword);
    if (!updated) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    }
    await logActivity(updated._id, 'security', 'Password reset completed');

    const context = loginContext(req);
    notifyPasswordChanged({
      user: updated,
      context,
      viaReset: true
    }).catch(() => {});

    res.json({ message: 'Password reset successfully. Sign in with your new password.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Server error during password reset.' });
  }
});

router.post('/change-password', authenticateToken, requireSession, async (req, res) => {
  try {
    const expected = { passwordHash: req.user.passwordHash, tokenVersion: req.user.tokenVersion || 0 };
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    const confirmPassword = req.body?.confirmPassword;

    if (!validatePassword(newPassword)) {
      return res.status(400).json({
        error: PASSWORD_REQUIREMENTS
      });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }
    if (!(await verifyPassword(currentPassword, expected.passwordHash))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const hashedPassword = await hashPassword(newPassword);
    const updated = await updateUser(req.user._id, { passwordHash: hashedPassword },
      { expected, invalidateSessions: true });
    if (!updated) {
      clearAuthCookie(res);
      return res.status(409).json({ error: 'Your account changed. Sign in again before changing your password.' });
    }

    setAuthCookie(res, updated);
    await recordActivity(req.user._id, 'security', 'Password changed');
    const context = loginContext(req);
    notifyPasswordChanged({ user: updated || req.user, context }).catch(() => {});
    res.json({ message: 'Password changed. Other sessions have been signed out.' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Server error during password change.' });
  }
});

router.post('/logout-all', authenticateToken, requireSession, async (req, res) => {
  try {
    await updateUser(req.user._id, {}, { invalidateSessions: true });
    await recordActivity(req.user._id, 'security', 'Signed out of all devices');
    clearAuthCookie(res);
    res.json({ message: 'All sessions have been signed out.' });
  } catch (error) {
    console.error('Logout all error:', error);
    res.status(500).json({ error: 'Sessions could not be signed out.' });
  }
});

export default router;

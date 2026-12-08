import express from 'express';
import {
  findUserByEmail,
  createUser,
  updateUser,
  findUserById,
  setUserVerified,
  findVerificationToken,
  createVerificationToken,
  deleteVerificationToken,
  deleteVerificationTokensForUser,
  findResetToken,
  createResetToken,
  deleteResetToken,
  recordLogin,
  recordActivity,
  toPublicUser
} from '../config/database.mjs';
import { hashPassword, verifyPassword, generateRandomToken } from '../config/auth.mjs';
import { sendVerificationEmail, sendPasswordResetEmail, emailConfigured } from '../config/email.mjs';
import { authenticateToken, optionalAuth, setAuthCookie, clearAuthCookie } from '../middleware/auth.mjs';
import { authLimiter, passwordResetLimiter } from '../middleware/rateLimiter.mjs';
import {
  validateEmail,
  validatePassword,
  validateName,
  sanitizeEmail,
  sanitizeName
} from '../middleware/validation.mjs';

const router = express.Router();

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

    if (!validateName(sanitizedName)) {
      return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
    }
    if (!validateEmail(sanitizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!validatePassword(password)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters with uppercase, lowercase, and a number.'
      });
    }

    if (await findUserByEmail(sanitizedEmail)) {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }

    const hashedPassword = await hashPassword(password);
    const user = await createUser({
      name: sanitizedName,
      email: sanitizedEmail,
      passwordHash: hashedPassword,
      isVerified: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    const verificationToken = generateRandomToken();
    await createVerificationToken({
      userId: user._id,
      token: verificationToken,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    });

    const emailResult = await sendVerificationEmail(sanitizedEmail, verificationToken, sanitizedName);
    await recordActivity(user._id, 'account', 'Account created');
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
    if (!password) {
      return res.status(400).json({ error: 'Password is required.' });
    }

    const user = await findUserByEmail(sanitizedEmail);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const updated = await recordLogin(user._id);
    setAuthCookie(res, updated || user);
    res.json({ user: toPublicUser(updated || user) });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

router.post('/verify-email', async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token) return res.status(400).json({ error: 'Verification token is required.' });

    const verification = await findVerificationToken(token);
    if (!verification) {
      return res.status(400).json({ error: 'This verification link is invalid or has expired.' });
    }

    const user = await setUserVerified(verification.userId);
    await deleteVerificationToken(token);
    if (user) {
      await recordActivity(user._id, 'security', 'Email address verified');
    }

    res.json({
      message: 'Email verified successfully.',
      user: user ? toPublicUser(user) : null
    });
  } catch (error) {
    console.error('Verify email error:', error);
    res.status(500).json({ error: 'Server error during email verification.' });
  }
});

router.post('/resend-verification', authenticateToken, async (req, res) => {
  try {
    if (req.user.isVerified) {
      return res.status(400).json({ error: 'This email address is already verified.' });
    }

    const token = generateRandomToken();
    await createVerificationToken({
      userId: req.user._id,
      token,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    });

    const emailResult = await sendVerificationEmail(req.user.email, token, req.user.name);
    res.json({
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
    const genericMessage = 'If an account exists, a password reset link has been prepared.';

    if (!user) return res.json({ message: genericMessage });

    const resetToken = generateRandomToken();
    await createResetToken({
      userId: user._id,
      token: resetToken,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString()
    });

    const emailResult = await sendPasswordResetEmail(sanitizedEmail, resetToken, user.name);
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

router.post('/reset-password', async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const password = req.body?.password;
    const confirmPassword = req.body?.confirmPassword;

    if (!token) return res.status(400).json({ error: 'Reset token is required.' });
    if (!validatePassword(password)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters with uppercase, lowercase, and a number.'
      });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const resetToken = await findResetToken(token);
    if (!resetToken) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    }

    const user = await findUserById(resetToken.userId);
    if (!user) return res.status(400).json({ error: 'Account not found.' });

    const hashedPassword = await hashPassword(password);
    await updateUser(user._id, {
      passwordHash: hashedPassword,
      tokenVersion: (user.tokenVersion || 0) + 1
    });
    await deleteResetToken(token);
    await recordActivity(user._id, 'security', 'Password reset completed');

    res.json({ message: 'Password reset successfully. Sign in with your new password.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Server error during password reset.' });
  }
});

router.post('/change-password', authenticateToken, async (req, res) => {
  try {
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    const confirmPassword = req.body?.confirmPassword;

    if (!validatePassword(newPassword)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters with uppercase, lowercase, and a number.'
      });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }
    if (!(await verifyPassword(currentPassword, req.user.passwordHash))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const hashedPassword = await hashPassword(newPassword);
    const updated = await updateUser(req.user._id, {
      passwordHash: hashedPassword,
      tokenVersion: (req.user.tokenVersion || 0) + 1
    });

    setAuthCookie(res, updated);
    await recordActivity(req.user._id, 'security', 'Password changed');
    res.json({ message: 'Password changed. Other sessions have been signed out.' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Server error during password change.' });
  }
});

export default router;

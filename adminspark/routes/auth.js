const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { adminKnex } = require('../utils/knexConfig');

// Login page
router.get('/login', (req, res) => {
  if (req.cookies?.accessToken) {
    return res.redirect('/admin');
  }
  res.render('login', { error: null, csrfToken: req.csrfToken ? req.csrfToken() : '' });
});

// POST /api/auth/login - Handle login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    // Find user
    const user = await adminKnex('users')
      .leftJoin('roles', 'users.role_id', 'roles.id')
      .where('email', email)
      .select('users.*', 'roles.name as role_name', 'roles.permissions_json')
      .first();

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Verify password
    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Parse permissions
    const permissions = JSON.parse(user.permissions_json || '{}');

    // Generate JWT access token (15 min expiry)
    const accessToken = jwt.sign(
      { userId: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );

    // Generate refresh token (7 days expiry)
    const refreshToken = crypto.randomBytes(32).toString('hex');
    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    // Store refresh token
    await adminKnex('refresh_tokens').insert({
      user_id: user.id,
      token_hash: refreshTokenHash,
      expires_at: expiresAt
    });

    // Set cookies
    res.cookie('accessToken', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 15 * 60 * 1000 // 15 minutes
    });

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    // Log audit
    await adminKnex('audit_log').insert({
      user_id: user.id,
      action: 'login',
      timestamp: new Date().toISOString()
    });

    res.json({ success: true, redirect: '/admin' });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// POST /api/auth/logout - Handle logout
router.post('/logout', async (req, res) => {
  try {
    const refreshToken = req.cookies?.refreshToken;
    
    if (refreshToken) {
      const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      await adminKnex('refresh_tokens').where('token_hash', tokenHash).del();
    }

    res.clearCookie('accessToken');
    res.clearCookie('refreshToken');

    res.json({ success: true, redirect: '/admin/login' });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Logout failed' });
  }
});

// GET /api/auth/refresh - Refresh access token
router.get('/refresh', async (req, res) => {
  try {
    const refreshToken = req.cookies?.refreshToken;
    
    if (!refreshToken) {
      return res.status(401).json({ error: 'No refresh token' });
    }

    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    
    // Find and verify refresh token
    const tokenRecord = await adminKnex('refresh_tokens')
      .leftJoin('users', 'refresh_tokens.user_id', 'users.id')
      .where('refresh_tokens.token_hash', tokenHash)
      .andWhere('refresh_tokens.expires_at', '>', new Date())
      .select('refresh_tokens.*', 'users.email')
      .first();

    if (!tokenRecord) {
      res.clearCookie('refreshToken');
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }

    // Generate new access token
    const accessToken = jwt.sign(
      { userId: tokenRecord.user_id, email: tokenRecord.email },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );

    res.cookie('accessToken', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 15 * 60 * 1000
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Token refresh error:', err);
    res.status(500).json({ error: 'Token refresh failed' });
  }
});

module.exports = router;

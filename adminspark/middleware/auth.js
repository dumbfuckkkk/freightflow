const jwt = require('jsonwebtoken');
const { adminKnex } = require('../utils/knexConfig');

// Verify JWT token from cookie
async function authenticate(req, res, next) {
  const token = req.cookies?.accessToken;
  
  if (!token) {
    return res.redirect('/admin/login');
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Load user from database
    const user = await adminKnex('users')
      .leftJoin('roles', 'users.role_id', 'roles.id')
      .where('users.id', decoded.userId)
      .select('users.*', 'roles.name as role_name', 'roles.permissions_json')
      .first();

    if (!user) {
      res.clearCookie('accessToken');
      res.clearCookie('refreshToken');
      return res.redirect('/admin/login');
    }

    // Parse permissions
    user.permissions = JSON.parse(user.permissions_json || '{}');
    req.user = user;
    
    next();
  } catch (err) {
    console.error('Auth error:', err.message);
    res.clearCookie('accessToken');
    res.clearCookie('refreshToken');
    return res.redirect('/admin/login');
  }
}

// API authentication (returns JSON error instead of redirect)
async function apiAuthenticate(req, res, next) {
  const token = req.cookies?.accessToken;
  
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    const user = await adminKnex('users')
      .leftJoin('roles', 'users.role_id', 'roles.id')
      .where('users.id', decoded.userId)
      .select('users.*', 'roles.name as role_name', 'roles.permissions_json')
      .first();

    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    user.permissions = JSON.parse(user.permissions_json || '{}');
    req.user = user;
    
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { authenticate, apiAuthenticate };

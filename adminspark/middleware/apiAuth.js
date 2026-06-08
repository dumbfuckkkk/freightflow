const jwt = require('jsonwebtoken');
const { adminKnex } = require('../utils/knexConfig');

/**
 * API Authentication middleware - checks for Bearer token or API key
 */
async function apiAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  
  if (!authHeader) {
    // Try cookie-based auth as fallback
    const token = req.cookies?.accessToken;
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await adminKnex('users')
          .leftJoin('roles', 'users.role_id', 'roles.id')
          .where('users.id', decoded.userId)
          .select('users.*', 'roles.name as role_name', 'roles.permissions_json')
          .first();
        
        if (user) {
          user.permissions = JSON.parse(user.permissions_json || '{}');
          req.user = user;
          req.authType = 'jwt';
          return next();
        }
      } catch (err) {
        // Fall through to API key check
      }
    }
    
    return res.status(401).json({ error: 'Authentication required. Provide Authorization: Bearer <token> or X-API-Key header.' });
  }
  
  // Check for Bearer token (JWT)
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    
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
      req.authType = 'jwt';
      return next();
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  }
  
  // Check for API key
  if (authHeader.startsWith('Bearer ') === false) {
    // Could be X-API-Key in header value or separate header
    const apiKey = authHeader.replace('Bearer ', '').trim() || req.headers['x-api-key'];
    
    if (apiKey) {
      const crypto = require('crypto');
      const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
      
      const apiKeyRecord = await adminKnex('api_keys')
        .where({ key_hash: keyHash })
        .first();
      
      if (apiKeyRecord) {
        req.apiKey = {
          id: apiKeyRecord.id,
          label: apiKeyRecord.label,
          permissions: JSON.parse(apiKeyRecord.permissions_json || '{}')
        };
        req.authType = 'apikey';
        return next();
      }
    }
  }
  
  return res.status(401).json({ error: 'Invalid authentication credentials' });
}

/**
 * Check API key permissions (alternative to the can() middleware for API routes)
 */
function canApi(collection, action) {
  return (req, res, next) => {
    // JWT authenticated users use their role permissions
    if (req.authType === 'jwt') {
      const { checkPermission } = require('./permissions');
      if (checkPermission(req.user, collection, action)) {
        return next();
      }
      return res.status(403).json({ error: `Insufficient permissions to ${action} ${collection}` });
    }
    
    // API keys use their specific permissions
    if (req.authType === 'apikey') {
      const permissions = req.apiKey.permissions || {};
      
      // Wildcard permissions
      if (permissions['*'] && permissions['*'].includes(action)) {
        return next();
      }
      
      // Collection-specific permissions
      if (permissions[collection] && permissions[collection].includes(action)) {
        return next();
      }
      
      return res.status(403).json({ error: `API key does not have permission to ${action} ${collection}` });
    }
    
    return res.status(401).json({ error: 'Not authenticated' });
  };
}

module.exports = { apiAuth, canApi };

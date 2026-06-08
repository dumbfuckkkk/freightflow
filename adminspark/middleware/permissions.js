// Check if user has permission for a collection and action
function can(collection, action) {
  return (req, res, next) => {
    const user = req.user;
    
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const permissions = user.permissions || {};
    
    // Admin role with wildcard gets all access
    if (permissions['*'] && permissions['*'].includes(action)) {
      return next();
    }

    // Check collection-specific permissions
    if (permissions[collection] && permissions[collection].includes(action)) {
      return next();
    }

    // Special case: users collection management is admin-only
    if (collection === 'users' && user.role_name === 'admin') {
      return next();
    }

    // Audit log is admin-only
    if (collection === 'audit' && user.role_name === 'admin') {
      return next();
    }

    return res.status(403).render('error', {
      status: 403,
      message: `You do not have permission to ${action} ${collection}`
    });
  };
}

// Helper function to check permission without middleware
function checkPermission(user, collection, action) {
  const permissions = user?.permissions || {};
  
  // Admin role with wildcard gets all access
  if (permissions['*'] && permissions['*'].includes(action)) {
    return true;
  }

  // Check collection-specific permissions
  if (permissions[collection] && permissions[collection].includes(action)) {
    return true;
  }

  // Special cases
  if (collection === 'users' && user?.role_name === 'admin') {
    return true;
  }

  if (collection === 'audit' && user?.role_name === 'admin') {
    return true;
  }

  return false;
}

module.exports = { can, checkPermission };

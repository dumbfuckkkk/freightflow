const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { adminKnex } = require('../utils/knexConfig');

router.use(authenticate);

// Only admin can view audit log
router.use((req, res, next) => {
  if (req.user.role_name !== 'admin') {
    return res.status(403).render('error', { 
      status: 403, 
      message: 'Only admins can view audit log' 
    });
  }
  next();
});

// GET /admin/audit - Audit log view
router.get('/', async (req, res, next) => {
  try {
    const { user_id, collection, page } = req.query;
    
    let query = adminKnex('audit_log')
      .leftJoin('users', 'audit_log.user_id', 'users.id')
      .select('audit_log.*', 'users.email as user_email')
      .orderBy('audit_log.timestamp', 'desc');

    // Filter by user
    if (user_id) {
      query = query.where('audit_log.user_id', user_id);
    }

    // Filter by collection
    if (collection) {
      query = query.where('audit_log.collection', collection);
    }

    // Pagination
    const perPage = 50;
    const currentPage = parseInt(page) || 1;
    const offset = (currentPage - 1) * perPage;

    // Get total count
    const countQuery = query.clone();
    const [{ count }] = await countQuery.count('* as count');

    // Apply pagination
    const logs = await query.limit(perPage).offset(offset);

    // Get all users for filter dropdown
    const users = await adminKnex('users').select('id', 'email');

    res.render('dashboard/audit', {
      logs,
      users,
      filters: { user_id, collection },
      pagination: {
        page: currentPage,
        perPage,
        total: parseInt(count),
        totalPages: Math.ceil(count / perPage)
      },
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : ''
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

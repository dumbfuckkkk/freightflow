const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const { authenticate } = require('../middleware/auth');
const { adminKnex } = require('../utils/knexConfig');

router.use(authenticate);

// Only admin can manage users
router.use((req, res, next) => {
  if (req.user.role_name !== 'admin') {
    return res.status(403).render('error', { 
      status: 403, 
      message: 'Only admins can manage users' 
    });
  }
  next();
});

// GET /admin/users - List all users
router.get('/', async (req, res, next) => {
  try {
    const users = await adminKnex('users')
      .leftJoin('roles', 'users.role_id', 'roles.id')
      .select('users.*', 'roles.name as role_name');

    const roles = await adminKnex('roles').select('*');

    res.render('dashboard/users-list', {
      users,
      roles,
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : ''
    });
  } catch (err) {
    next(err);
  }
});

// GET /admin/users/create - Create user form
router.get('/create', async (req, res, next) => {
  try {
    const roles = await adminKnex('roles').select('*');

    res.render('dashboard/users-form', {
      action: 'create',
      user: {},
      roles,
      errors: [],
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : ''
    });
  } catch (err) {
    next(err);
  }
});

// POST /admin/users/create - Handle create
router.post('/create', async (req, res, next) => {
  try {
    const { email, password, role_id } = req.body;

    if (!email || !password) {
      const roles = await adminKnex('roles').select('*');
      return res.render('dashboard/users-form', {
        action: 'create',
        user: { email, role_id },
        roles,
        errors: ['Email and password are required'],
        user: req.user,
        csrfToken: req.csrfToken ? req.csrfToken() : ''
      });
    }

    // Check if email already exists
    const existing = await adminKnex('users').where('email', email).first();
    if (existing) {
      const roles = await adminKnex('roles').select('*');
      return res.render('dashboard/users-form', {
        action: 'create',
        user: { email, role_id },
        roles,
        errors: ['Email already exists'],
        user: req.user,
        csrfToken: req.csrfToken ? req.csrfToken() : ''
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const [id] = await adminKnex('users').insert({
      email,
      password_hash: passwordHash,
      role_id: parseInt(role_id) || null,
      created_at: new Date().toISOString()
    });

    // Log audit
    await adminKnex('audit_log').insert({
      user_id: req.user.id,
      action: 'create',
      collection: 'users',
      record_id: id,
      timestamp: new Date().toISOString()
    });

    res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

// GET /admin/users/:id/edit - Edit user form
router.get('/:id/edit', async (req, res, next) => {
  try {
    const user = await adminKnex('users')
      .leftJoin('roles', 'users.role_id', 'roles.id')
      .where('users.id', req.params.id)
      .select('users.*', 'roles.name as role_name')
      .first();

    if (!user) {
      return res.status(404).render('error', { status: 404, message: 'User not found' });
    }

    const roles = await adminKnex('roles').select('*');

    res.render('dashboard/users-form', {
      action: 'edit',
      user,
      roles,
      errors: [],
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : ''
    });
  } catch (err) {
    next(err);
  }
});

// POST /admin/users/:id/update - Handle update
router.post('/:id/update', async (req, res, next) => {
  try {
    const { email, password, role_id } = req.body;
    const userId = req.params.id;

    const updateData = {
      email,
      role_id: parseInt(role_id) || null
    };

    if (password) {
      updateData.password_hash = await bcrypt.hash(password, 10);
    }

    await adminKnex('users').where('id', userId).update(updateData);

    // Log audit
    await adminKnex('audit_log').insert({
      user_id: req.user.id,
      action: 'update',
      collection: 'users',
      record_id: parseInt(userId),
      timestamp: new Date().toISOString()
    });

    res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

// POST /admin/users/:id/delete - Delete user
router.post('/:id/delete', async (req, res, next) => {
  try {
    const userId = req.params.id;

    // Prevent deleting yourself
    if (parseInt(userId) === req.user.id) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }

    await adminKnex('users').where('id', userId).del();

    // Log audit
    await adminKnex('audit_log').insert({
      user_id: req.user.id,
      action: 'delete',
      collection: 'users',
      record_id: parseInt(userId),
      timestamp: new Date().toISOString()
    });

    res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

module.exports = router;

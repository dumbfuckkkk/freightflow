const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { authenticate } = require('../middleware/auth');
const { can } = require('../middleware/permissions');
const { adminKnex } = require('../utils/knexConfig');

// All API key routes require authentication and admin permission
router.use(authenticate);
router.use(can('*', 'admin'));

/**
 * GET /admin/api-keys - List all API keys
 */
router.get('/', async (req, res, next) => {
  try {
    const keys = await adminKnex('api_keys')
      .orderBy('created_at', 'desc');
    
    // Add key prefix for display (first 8 chars of hash)
    const keysWithPrefix = keys.map(key => ({
      ...key,
      key_prefix: key.key_hash.substring(0, 8)
    }));
    
    const { getAllCollections } = require('../config/schemaLoader');
    const collections = getAllCollections();
    
    res.render('dashboard/api-keys', {
      layout: 'layout',
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      keys: keysWithPrefix,
      collections
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /admin/api-keys - Create a new API key
 */
router.post('/', async (req, res, next) => {
  try {
    const { label, permissions } = req.body;
    
    if (!label || !permissions) {
      return res.status(400).json({ error: 'Label and permissions are required' });
    }
    
    // Generate a random API key
    const rawKey = 'ask_' + crypto.randomBytes(24).toString('hex');
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    
    const [id] = await adminKnex('api_keys').insert({
      key_hash: keyHash,
      label,
      permissions_json: JSON.stringify(permissions),
      created_by: req.user.id,
      created_at: new Date().toISOString()
    });
    
    // Return the raw key (only shown once!)
    res.json({
      id,
      label,
      key: rawKey,
      message: 'Store this key securely. It will not be shown again.'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /admin/api-keys/:id - Delete an API key
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    await adminKnex('api_keys').where({ id }).del();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { can } = require('../middleware/permissions');
const { getAllCollections } = require('../config/schemaLoader');
const { getTargetKnex, adminKnex } = require('../utils/knexConfig');
const { getWebhooks, createWebhook, updateWebhook, deleteWebhook } = require('../utils/webhook');
const { testEmail } = require('../utils/email');

// All dashboard routes require authentication
router.use(authenticate);

/**
 * GET /admin - Dashboard home with stats and charts
 */
router.get('/', async (req, res, next) => {
  try {
    const collections = getAllCollections();
    const knex = getTargetKnex();
    
    // Get record counts for each collection
    const collectionStats = [];
    for (const [name, config] of Object.entries(collections)) {
      const tableName = config.table || name;
      const [{ count }] = await knex(tableName).count('* as count').first();
      
      collectionStats.push({
        name,
        label: config.label || name,
        count: parseInt(count)
      });
    }
    
    // Get recent audit log entries
    const recentActivity = await adminKnex('audit_log')
      .leftJoin('users', 'audit_log.user_id', 'users.id')
      .select('audit_log.*', 'users.email as user_email')
      .orderBy('timestamp', 'desc')
      .limit(10);
    
    // Get daily creations for the last 30 days
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    const dailyCreations = await adminKnex('audit_log')
      .where('action', 'create')
      .where('timestamp', '>=', thirtyDaysAgo.toISOString())
      .select(adminKnex.raw("DATE(timestamp) as date"))
      .count('* as count')
      .groupBy(adminKnex.raw("DATE(timestamp)"))
      .orderBy('date');
    
    // Format for chart
    const chartData = {};
    for (let i = 29; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      chartData[dateStr] = 0;
    }
    
    for (const row of dailyCreations) {
      chartData[row.date] = parseInt(row.count);
    }
    
    res.render('dashboard/dashboard-home', {
      layout: 'layout',
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      collectionStats,
      recentActivity,
      chartData: Object.entries(chartData).map(([date, count]) => ({ date, count }))
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /admin/schema - Visual schema builder
 */
router.get('/schema', can('*', 'read'), async (req, res, next) => {
  try {
    // Get current schema from DB or YAML
    let schemaConfig = null;
    const dbConfig = await adminKnex('schema_config').orderBy('updated_at', 'desc').first();
    
    if (dbConfig) {
      schemaConfig = JSON.parse(dbConfig.config_json);
    }
    
    const collections = getAllCollections();
    
    res.render('dashboard/schema-builder', {
      layout: 'layout',
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      collections,
      schemaConfig
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /admin/schema - Save schema configuration
 */
router.post('/schema', can('*', 'admin'), async (req, res, next) => {
  try {
    const { config } = req.body;
    
    // Delete existing config and insert new one
    await adminKnex('schema_config').del();
    await adminKnex('schema_config').insert({
      config_json: JSON.stringify(config),
      updated_at: new Date().toISOString()
    });
    
    // Reload schema in memory (if hot-reload is supported)
    const { reloadSchema } = require('../config/schemaLoader');
    if (reloadSchema) {
      await reloadSchema();
    }
    
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /admin/settings - Settings page (webhooks, notifications, etc.)
 */
router.get('/settings', can('*', 'admin'), async (req, res, next) => {
  try {
    const webhooks = await getWebhooks();
    
    const notifications = await adminKnex('notifications').orderBy('created_at', 'desc');
    
    res.render('dashboard/settings', {
      layout: 'layout',
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      webhooks,
      notifications
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /admin/settings/webhooks - Create webhook
 */
router.post('/settings/webhooks', can('*', 'admin'), async (req, res, next) => {
  try {
    const { url, eventTypes, collection, active } = req.body;
    
    const webhook = await createWebhook({
      url,
      eventTypes: eventTypes ? JSON.parse(eventTypes) : [],
      collection: collection || null,
      active: active !== 'false'
    });
    
    res.redirect('/admin/settings');
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /admin/settings/webhooks/:id - Delete webhook
 */
router.delete('/settings/webhooks/:id', can('*', 'admin'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    await deleteWebhook(id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /admin/settings/test-email - Test email configuration
 */
router.post('/settings/test-email', can('*', 'admin'), async (req, res, next) => {
  try {
    const { to } = req.body;
    const result = await testEmail(to);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

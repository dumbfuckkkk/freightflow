const express = require('express');
const router = express.Router();
const { apiAuth, canApi } = require('../middleware/apiAuth');
const { getCollection, getAllCollections } = require('../config/schemaLoader');
const { buildListQuery, getById, insert, update, del } = require('../utils/dynamicQueryBuilder');
const { exportToJson } = require('../utils/importExport');
const { triggerWebhooks } = require('../utils/webhook');
const { sendNotification } = require('../utils/email');
const { adminKnex } = require('../utils/knexConfig');

// All API routes require authentication
router.use(apiAuth);

/**
 * GET /api/collections - List all collections with metadata
 */
router.get('/collections', (req, res) => {
  const collections = getAllCollections();
  const result = {};
  
  for (const [name, config] of Object.entries(collections)) {
    // Check if user has read permission for this collection
    let canRead = false;
    
    if (req.authType === 'jwt') {
      const { checkPermission } = require('../middleware/permissions');
      canRead = checkPermission(req.user, name, 'read');
    } else if (req.authType === 'apikey') {
      const permissions = req.apiKey.permissions || {};
      canRead = (permissions['*'] && permissions['*'].includes('read')) || 
                (permissions[name] && permissions[name].includes('read'));
    }
    
    if (canRead) {
      result[name] = {
        label: config.label || name,
        table: config.table || name,
        primaryKey: config.primaryKey || 'id',
        fields: config.form?.fields?.map(f => ({
          name: f.name,
          type: f.type,
          required: f.required || false
        })) || []
      };
    }
  }
  
  res.json(result);
});

/**
 * GET /api/collections/:collection - List records with filtering, sorting, pagination
 * Query params: ?page=1&perPage=20&sort=field&order=asc&search=term&filter[field]=value
 */
router.get('/collections/:collection', canApi(':collection', 'read'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).json({ error: `Collection "${collectionName}" not found` });
    }
    
    const { page, perPage, sort, order, search, ...filters } = req.query;
    
    // Build options for query builder
    const options = {
      page: parseInt(page) || 1,
      search: search || undefined
    };
    
    // Handle sort parameter
    if (sort) {
      options.sort = order === 'desc' ? `-${sort}` : sort;
    }
    
    // Apply filters (exact match for non-string, partial for string)
    const knex = require('../utils/knexConfig').getTargetKnex();
    const tableName = collection.table || collectionName;
    
    let baseQuery = knex(tableName);
    
    // Apply filter parameters
    for (const [field, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') {
        // Check field type from schema
        const fieldDef = collection.form?.fields?.find(f => f.name === field);
        
        if (fieldDef?.type === 'string' || fieldDef?.type === 'text') {
          baseQuery.where(field, 'like', `%${value}%`);
        } else {
          baseQuery.where(field, value);
        }
      }
    }
    
    // Get the list results
    const result = await buildListQuery(collectionName, options);
    
    // Filter the results further if needed (for complex filters)
    let data = result.data;
    if (Object.keys(filters).length > 0) {
      // Re-fetch with filters applied
      const filteredQuery = baseQuery
        .orderBy(options.sort?.replace(/^-/, '') || collection.primaryKey || 'id', 
                 options.sort?.startsWith('-') ? 'desc' : 'asc')
        .limit(parseInt(perPage) || collection.list?.perPage || 20)
        .offset((result.pagination.page - 1) * (parseInt(perPage) || collection.list?.perPage || 20));
      
      data = await filteredQuery;
    }
    
    res.json({
      data,
      pagination: result.pagination,
      meta: {
        collection: collectionName,
        filters: Object.keys(filters).length > 0 ? filters : undefined
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/collections/:collection/:id - Get single record
 */
router.get('/collections/:collection/:id', canApi(':collection', 'read'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const id = req.params.id;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).json({ error: `Collection "${collectionName}" not found` });
    }
    
    const record = await getById(collectionName, id);
    
    if (!record) {
      return res.status(404).json({ error: 'Record not found' });
    }
    
    res.json(record);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/collections/:collection - Create new record
 */
router.post('/collections/:collection', canApi(':collection', 'create'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).json({ error: `Collection "${collectionName}" not found` });
    }
    
    const record = await insert(collectionName, req.body);
    
    // Trigger webhooks and notifications
    const userId = req.authType === 'jwt' ? req.user.id : null;
    await triggerWebhooks('record.created', collectionName, record);
    await sendNotification('record.created', collectionName, record);
    
    // Log audit
    if (userId) {
      await adminKnex('audit_log').insert({
        user_id: userId,
        action: 'create',
        collection: collectionName,
        record_id: record[collection.primaryKey || 'id'],
        timestamp: new Date().toISOString()
      });
    }
    
    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

/**
 * PUT/PATCH /api/collections/:collection/:id - Update record
 */
router.put('/collections/:collection/:id', canApi(':collection', 'update'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const id = req.params.id;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).json({ error: `Collection "${collectionName}" not found` });
    }
    
    const record = await update(collectionName, id, req.body);
    
    // Trigger webhooks and notifications
    const userId = req.authType === 'jwt' ? req.user.id : null;
    await triggerWebhooks('record.updated', collectionName, record);
    await sendNotification('record.updated', collectionName, record);
    
    // Log audit
    if (userId) {
      await adminKnex('audit_log').insert({
        user_id: userId,
        action: 'update',
        collection: collectionName,
        record_id: parseInt(id),
        timestamp: new Date().toISOString()
      });
    }
    
    res.json(record);
  } catch (err) {
    next(err);
  }
});

router.patch('/collections/:collection/:id', canApi(':collection', 'update'), async (req, res, next) => {
  // PATCH works same as PUT in this implementation
  return router._router.handle(req, res, next);
});

/**
 * DELETE /api/collections/:collection/:id - Delete record
 */
router.delete('/collections/:collection/:id', canApi(':collection', 'delete'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const id = req.params.id;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).json({ error: `Collection "${collectionName}" not found` });
    }
    
    await del(collectionName, id);
    
    // Trigger webhooks and notifications
    const userId = req.authType === 'jwt' ? req.user.id : null;
    await triggerWebhooks('record.deleted', collectionName, { id });
    await sendNotification('record.deleted', collectionName, { id });
    
    // Log audit
    if (userId) {
      await adminKnex('audit_log').insert({
        user_id: userId,
        action: 'delete',
        collection: collectionName,
        record_id: parseInt(id),
        timestamp: new Date().toISOString()
      });
    }
    
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/collections/:collection/export - Export as JSON
 */
router.get('/collections/:collection/export', canApi(':collection', 'read'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const { search } = req.query;
    
    const data = await exportToJson(collectionName, { search });
    
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${collectionName}.json"`);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

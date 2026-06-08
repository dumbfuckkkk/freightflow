const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { authenticate } = require('../middleware/auth');
const { can, checkPermission } = require('../middleware/permissions');
const { getCollection, getAllCollections } = require('../config/schemaLoader');
const { buildListQuery, getById, insert, update, del, bulkDelete, getRelationOptions } = require('../utils/dynamicQueryBuilder');
const { exportToCSV } = require('../utils/csvExporter');
const { validate } = require('../utils/validators');
const { adminKnex } = require('../utils/knexConfig');

// Configure multer for file uploads
const uploadDir = process.env.UPLOAD_DIR || './uploads';
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ storage });

// Middleware to apply to all routes
router.use(authenticate);

// GET /admin - Redirect to first allowed collection
router.get('/', async (req, res) => {
  const collections = getAllCollections();
  const user = req.user;
  
  // Find first collection user has read permission for
  for (const [name, config] of Object.entries(collections)) {
    if (checkPermission(user, name, 'read')) {
      return res.redirect(`/admin/${name}`);
    }
  }
  
  // If no collections found, render dashboard with message
  res.render('dashboard/list', {
    layout: 'layout',
    collection: null,
    collections: [],
    data: [],
    pagination: null,
    columns: [],
    search: '',
    sort: '',
    user: req.user,
    csrfToken: req.csrfToken ? req.csrfToken() : ''
  });
});

// GET /admin/:collection - List view
router.get('/:collection', can(':collection', 'read'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }

    const { search, sort, page } = req.query;
    const result = await buildListQuery(collectionName, { search, sort, page: parseInt(page) });
    
    // Determine columns to display
    const columns = collection.list?.columns || [];
    
    // Get field definitions for columns
    const columnFields = columns.map(col => {
      return collection.form?.fields?.find(f => f.name === col) || { name: col, type: 'string' };
    });

    res.render('dashboard/list', {
      collection,
      collectionName,
      data: result.data,
      pagination: result.pagination,
      columns: columnFields,
      search: search || '',
      sort: sort || collection.list?.defaultSort || '',
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      canCreate: checkPermission(req.user, collectionName, 'create'),
      canUpdate: checkPermission(req.user, collectionName, 'update'),
      canDelete: checkPermission(req.user, collectionName, 'delete')
    });
  } catch (err) {
    next(err);
  }
});

// GET /admin/:collection/export - CSV Export
router.get('/:collection/export', can(':collection', 'read'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const { search, sort } = req.query;
    
    const csv = await exportToCSV(collectionName, { search, sort });
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${collectionName}.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

// GET /admin/:collection/create - Create form
router.get('/:collection/create', can(':collection', 'create'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }

    // Fetch relation options
    const relationOptions = {};
    if (collection.form?.fields) {
      for (const field of collection.form.fields) {
        if (field.type === 'relation') {
          relationOptions[field.name] = await getRelationOptions(collectionName, field.name);
        }
      }
    }

    res.render('dashboard/form', {
      collection,
      collectionName,
      action: 'create',
      data: {},
      errors: [],
      relationOptions,
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : ''
    });
  } catch (err) {
    next(err);
  }
});

// POST /admin/:collection/create - Handle create
router.post('/:collection/create', can(':collection', 'create'), upload.any(), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }

    // Process form data
    const formData = {};
    const files = req.files || [];
    
    // Map files to fields
    for (const file of files) {
      const field = collection.form?.fields?.find(f => f.name === file.fieldname && f.type === 'file');
      if (field) {
        formData[`${file.fieldname}_path`] = `/uploads/${file.filename}`;
      }
    }
    
    // Merge with body data
    Object.assign(formData, req.body);

    // Validate
    const validation = validate(collectionName, formData);
    if (!validation.valid) {
      const relationOptions = {};
      if (collection.form?.fields) {
        for (const field of collection.form.fields) {
          if (field.type === 'relation') {
            relationOptions[field.name] = await getRelationOptions(collectionName, field.name);
          }
        }
      }
      
      return res.render('dashboard/form', {
        collection,
        collectionName,
        action: 'create',
        data: formData,
        errors: validation.errors,
        relationOptions,
        user: req.user,
        csrfToken: req.csrfToken ? req.csrfToken() : ''
      });
    }

    // Insert record
    const newRecord = await insert(collectionName, formData);

    // Log audit
    await adminKnex('audit_log').insert({
      user_id: req.user.id,
      action: 'create',
      collection: collectionName,
      record_id: newRecord[collection.primaryKey || 'id'],
      timestamp: new Date().toISOString()
    });

    res.redirect(`/admin/${collectionName}`);
  } catch (err) {
    next(err);
  }
});

// GET /admin/:collection/:id - Detail view
router.get('/:collection/:id', can(':collection', 'read'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const id = req.params.id;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }

    const data = await getById(collectionName, id);
    
    if (!data) {
      return res.status(404).render('error', { 
        status: 404, 
        message: 'Record not found' 
      });
    }

    res.render('dashboard/detail', {
      collection,
      collectionName,
      data,
      user: req.user,
      canUpdate: checkPermission(req.user, collectionName, 'update'),
      canDelete: checkPermission(req.user, collectionName, 'delete'),
      csrfToken: req.csrfToken ? req.csrfToken() : ''
    });
  } catch (err) {
    next(err);
  }
});

// GET /admin/:collection/:id/edit - Edit form
router.get('/:collection/:id/edit', can(':collection', 'update'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const id = req.params.id;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }

    const data = await getById(collectionName, id);
    
    if (!data) {
      return res.status(404).render('error', { 
        status: 404, 
        message: 'Record not found' 
      });
    }

    // Fetch relation options
    const relationOptions = {};
    if (collection.form?.fields) {
      for (const field of collection.form.fields) {
        if (field.type === 'relation') {
          relationOptions[field.name] = await getRelationOptions(collectionName, field.name);
        }
      }
    }

    res.render('dashboard/form', {
      collection,
      collectionName,
      action: 'edit',
      data,
      recordId: id,
      errors: [],
      relationOptions,
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : ''
    });
  } catch (err) {
    next(err);
  }
});

// POST /admin/:collection/:id/update - Handle update
router.post('/:collection/:id/update', can(':collection', 'update'), upload.any(), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const id = req.params.id;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }

    // Process form data
    const formData = {};
    const files = req.files || [];
    
    for (const file of files) {
      const field = collection.form?.fields?.find(f => f.name === file.fieldname && f.type === 'file');
      if (field) {
        formData[`${file.fieldname}_path`] = `/uploads/${file.filename}`;
      }
    }
    
    Object.assign(formData, req.body);

    // Validate
    const validation = validate(collectionName, formData);
    if (!validation.valid) {
      const data = await getById(collectionName, id);
      const relationOptions = {};
      if (collection.form?.fields) {
        for (const field of collection.form.fields) {
          if (field.type === 'relation') {
            relationOptions[field.name] = await getRelationOptions(collectionName, field.name);
          }
        }
      }
      
      return res.render('dashboard/form', {
        collection,
        collectionName,
        action: 'edit',
        data,
        recordId: id,
        errors: validation.errors,
        relationOptions,
        user: req.user,
        csrfToken: req.csrfToken ? req.csrfToken() : ''
      });
    }

    // Update record
    await update(collectionName, id, formData);

    // Log audit
    await adminKnex('audit_log').insert({
      user_id: req.user.id,
      action: 'update',
      collection: collectionName,
      record_id: parseInt(id),
      timestamp: new Date().toISOString()
    });

    res.redirect(`/admin/${collectionName}`);
  } catch (err) {
    next(err);
  }
});

// POST /admin/:collection/:id/delete - Delete record
router.post('/:collection/:id/delete', can(':collection', 'delete'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const id = req.params.id;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }

    await del(collectionName, id);

    // Log audit
    await adminKnex('audit_log').insert({
      user_id: req.user.id,
      action: 'delete',
      collection: collectionName,
      record_id: parseInt(id),
      timestamp: new Date().toISOString()
    });

    res.redirect(`/admin/${collectionName}`);
  } catch (err) {
    next(err);
  }
});

// POST /admin/:collection/bulk-delete - Bulk delete
router.post('/:collection/bulk-delete', can(':collection', 'delete'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const { ids } = req.body;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }

    if (!ids || !Array.isArray(ids)) {
      return res.status(400).json({ error: 'No IDs provided' });
    }

    await bulkDelete(collectionName, ids.map(id => parseInt(id)));

    // Log audit for each deletion
    for (const id of ids) {
      await adminKnex('audit_log').insert({
        user_id: req.user.id,
        action: 'delete',
        collection: collectionName,
        record_id: parseInt(id),
        timestamp: new Date().toISOString()
      });
    }

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

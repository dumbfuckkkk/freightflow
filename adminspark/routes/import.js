const express = require('express');
const router = express.Router();
const multer = require('multer');
const { authenticate } = require('../middleware/auth');
const { can } = require('../middleware/permissions');
const { getCollection } = require('../config/schemaLoader');
const { importFromJson, importFromCsv } = require('../utils/importExport');

const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

router.use(authenticate);

/**
 * GET /admin/:collection/import - Import page
 */
router.get('/:collection', can(':collection', 'create'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const collection = getCollection(collectionName);
    
    if (!collection) {
      return res.status(404).render('error', { 
        status: 404, 
        message: `Collection "${collectionName}" not found` 
      });
    }
    
    res.render('collection/import', {
      layout: 'layout',
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      collection: collectionName,
      label: collection.label || collectionName
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /admin/:collection/import - Process import
 */
router.post('/:collection', can(':collection', 'create'), upload.single('file'), async (req, res, next) => {
  try {
    const collectionName = req.params.collection;
    const file = req.file;
    const format = req.body.format || 'json';
    
    if (!file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    let results;
    
    if (format === 'json') {
      const jsonData = JSON.parse(file.buffer.toString('utf8'));
      results = await importFromJson(collectionName, jsonData, req.user.id);
    } else if (format === 'csv') {
      const csvContent = file.buffer.toString('utf8');
      results = await importFromCsv(collectionName, csvContent, req.user.id);
    } else {
      return res.status(400).json({ error: 'Invalid format. Use "json" or "csv"' });
    }
    
    res.json({
      success: true,
      ...results,
      message: `Imported ${results.success} records. ${results.failed} failed.`
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

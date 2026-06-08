const express = require('express');
const router = express.Router();
const multer = require('multer');
const { authenticate } = require('../middleware/auth');
const { can } = require('../middleware/permissions');
const { upload, processFile, getMediaFiles, deleteMedia, uploadDir } = require('../utils/media');
const path = require('path');
const fs = require('fs');

// All media routes require authentication
router.use(authenticate);

/**
 * GET /admin/media - Media library page
 */
router.get('/', async (req, res, next) => {
  try {
    const { search, type, page } = req.query;
    const result = await getMediaFiles({ search, type, page: parseInt(page) });
    
    res.render('dashboard/media-library', {
      layout: 'layout',
      user: req.user,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      ...result
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /admin/media/upload - Upload a file
 */
router.post('/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const media = await processFile(req.file, req.user.id);
    
    res.json({
      success: true,
      media
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /admin/media/:id - Delete a file
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    const deleted = await deleteMedia(id);
    
    if (!deleted) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /admin/media/api/files - API endpoint for media picker modal
 */
router.get('/api/files', async (req, res, next) => {
  try {
    const { search, type, page } = req.query;
    const result = await getMediaFiles({ search, type, page: parseInt(page) });
    
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

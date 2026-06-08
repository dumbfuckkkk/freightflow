const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const { adminKnex } = require('./knexConfig');

const uploadDir = process.env.UPLOAD_DIR || './uploads';

// Ensure upload directory exists
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024 // 10MB default
  }
});

/**
 * Process uploaded file and create thumbnail if image
 */
async function processFile(file, userId = null) {
  const url = `/uploads/${file.filename}`;
  let thumbnailUrl = null;
  
  // Check if it's an image and create thumbnail
  if (file.mimetype.startsWith('image/')) {
    try {
      const thumbnailFilename = `thumb_${file.filename}`;
      const thumbnailPath = path.join(uploadDir, thumbnailFilename);
      
      await sharp(file.path)
        .resize(200, 200, { fit: 'cover' })
        .jpeg({ quality: 80 })
        .toFile(thumbnailPath);
      
      thumbnailUrl = `/uploads/${thumbnailFilename}`;
    } catch (err) {
      console.error('Error creating thumbnail:', err.message);
    }
  }
  
  // Save to media table
  const mediaRecord = {
    filename: file.filename,
    original_name: file.originalname,
    mime_type: file.mimetype,
    size: file.size,
    url: url,
    thumbnail_url: thumbnailUrl,
    created_at: new Date().toISOString()
  };
  
  const [id] = await adminKnex('media').insert(mediaRecord);
  
  return {
    id,
    ...mediaRecord
  };
}

/**
 * Get all media files with optional search
 */
async function getMediaFiles(options = {}) {
  let query = adminKnex('media').orderBy('created_at', 'desc');
  
  if (options.search) {
    query.where('original_name', 'like', `%${options.search}%`);
  }
  
  if (options.type) {
    query.where('mime_type', 'like', `${options.type}%`);
  }
  
  const page = parseInt(options.page) || 1;
  const perPage = parseInt(options.perPage) || 24;
  const offset = (page - 1) * perPage;
  
  // Get total count
  const countQuery = adminKnex('media').clone();
  if (options.search) {
    countQuery.where('original_name', 'like', `%${options.search}%`);
  }
  const [{ count }] = await countQuery.count('* as count');
  
  query.limit(perPage).offset(offset);
  const results = await query;
  
  return {
    data: results,
    pagination: {
      page,
      perPage,
      total: parseInt(count),
      totalPages: Math.ceil(count / perPage)
    }
  };
}

/**
 * Delete a media file
 */
async function deleteMedia(id) {
  const media = await adminKnex('media').where({ id }).first();
  
  if (!media) {
    return false;
  }
  
  // Delete physical files
  const filePath = path.join(process.cwd(), media.url.replace(/^\//, ''));
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  
  if (media.thumbnail_url) {
    const thumbPath = path.join(process.cwd(), media.thumbnail_url.replace(/^\//, ''));
    if (fs.existsSync(thumbPath)) {
      fs.unlinkSync(thumbPath);
    }
  }
  
  // Delete from database
  await adminKnex('media').where({ id }).del();
  
  return true;
}

module.exports = {
  upload,
  processFile,
  getMediaFiles,
  deleteMedia,
  uploadDir
};

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { adminKnex } = require('../utils/knexConfig');

let schemaCache = null;
let lastLoaded = 0;
const CACHE_TTL = 5000; // 5 seconds cache

/**
 * Load schema from database override or YAML file
 */
function loadSchema() {
  const now = Date.now();
  
  // Return cached version if still valid
  if (schemaCache && (now - lastLoaded) < CACHE_TTL) {
    return schemaCache;
  }
  
  let schema = {};
  
  // First, try to load from database (visual schema builder override)
  const dbConfig = adminKnex('schema_config').orderBy('updated_at', 'desc').first();
  
  if (dbConfig && dbConfig.config_json) {
    try {
      schema = JSON.parse(dbConfig.config_json);
      console.log('Schema loaded from database override');
    } catch (err) {
      console.error('Error parsing DB schema config:', err.message);
    }
  }
  
  // If no DB config, load from YAML file
  if (Object.keys(schema).length === 0) {
    const schemaPath = process.env.SCHEMA_PATH || path.join(process.cwd(), 'config', 'schema.yml');
    
    if (fs.existsSync(schemaPath)) {
      try {
        const content = fs.readFileSync(schemaPath, 'utf8');
        schema = yaml.load(content) || {};
        console.log('Schema loaded from YAML file');
      } catch (err) {
        console.error('Error loading schema.yml:', err.message);
      }
    }
  }
  
  // Merge with built-in collections if any
  schemaCache = schema;
  lastLoaded = now;
  
  return schema;
}

/**
 * Get a single collection by name
 */
function getCollection(name) {
  const schema = loadSchema();
  return schema[name] || null;
}

/**
 * Get all collections
 */
function getAllCollections() {
  return loadSchema();
}

/**
 * Reload schema from source (call after DB changes)
 */
async function reloadSchema() {
  schemaCache = null;
  lastLoaded = 0;
  return loadSchema();
}

/**
 * Validate data against a collection schema
 */
function validate(collectionName, data) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    return { valid: false, errors: [`Collection "${collectionName}" not found`] };
  }
  
  const errors = [];
  
  if (!collection.form?.fields) {
    return { valid: true, errors: [] };
  }
  
  for (const field of collection.form.fields) {
    const value = data[field.name];
    
    // Required check
    if (field.required && (value === undefined || value === null || value === '')) {
      errors.push(`${field.name} is required`);
      continue;
    }
    
    // Skip further validation if value is empty and not required
    if (value === undefined || value === null || value === '') {
      continue;
    }
    
    // Type-specific validation
    switch (field.type) {
      case 'email':
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(value)) {
          errors.push(`${field.name} must be a valid email address`);
        }
        break;
        
      case 'url':
        try {
          new URL(value);
        } catch {
          errors.push(`${field.name} must be a valid URL`);
        }
        break;
        
      case 'number':
        if (isNaN(Number(value))) {
          errors.push(`${field.name} must be a number`);
        }
        break;
    }
  }
  
  return { valid: errors.length === 0, errors };
}

module.exports = {
  loadSchema,
  getCollection,
  getAllCollections,
  reloadSchema,
  validate
};

const { getTargetKnex } = require('./knexConfig');
const { getCollection, validate } = require('../config/schemaLoader');
const { encrypt, decrypt } = require('./encryption');

/**
 * Build a list query with filtering, sorting, and pagination
 */
async function buildListQuery(collectionName, options = {}) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    throw new Error(`Collection "${collectionName}" not found`);
  }
  
  const knex = getTargetKnex();
  const tableName = collection.table || collectionName;
  const primaryKey = collection.primaryKey || 'id';
  const perPage = options.perPage || collection.list?.perPage || 20;
  const page = options.page || 1;
  const offset = (page - 1) * perPage;
  
  let query = knex(tableName);
  
  // Apply search filter
  if (options.search && collection.list?.searchFields) {
    const searchFields = collection.list.searchFields;
    query.where(function() {
      searchFields.forEach((field, index) => {
        const method = index === 0 ? 'where' : 'orWhere';
        this[method](field, 'like', `%${options.search}%`);
      });
    });
  }
  
  // Apply custom filters
  if (options.filters) {
    for (const [field, value] of Object.entries(options.filters)) {
      if (value !== undefined && value !== '') {
        query.where(field, value);
      }
    }
  }
  
  // Apply sorting
  if (options.sort) {
    const sortField = options.sort.replace(/^-/, '');
    const sortOrder = options.sort.startsWith('-') ? 'desc' : 'asc';
    query.orderBy(sortField, sortOrder);
  } else if (primaryKey) {
    query.orderBy(primaryKey, 'desc');
  }
  
  // Get total count before pagination
  const countQuery = query.clone().clearSelect().clearOrder().count('* as count').first();
  const [{ count }] = await countQuery;
  
  // Apply pagination
  query.limit(perPage).offset(offset);
  
  let results = await query;
  
  // Decrypt encrypted fields
  if (collection.form?.fields) {
    const encryptedFields = collection.form.fields.filter(f => f.type === 'encrypted').map(f => f.name);
    if (encryptedFields.length > 0) {
      results = results.map(row => {
        const decrypted = { ...row };
        encryptedFields.forEach(field => {
          if (decrypted[field]) {
            decrypted[field] = decrypt(decrypted[field]);
          }
        });
        return decrypted;
      });
    }
  }
  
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
 * Get a single record by ID
 */
async function getById(collectionName, id) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    throw new Error(`Collection "${collectionName}" not found`);
  }
  
  const knex = getTargetKnex();
  const tableName = collection.table || collectionName;
  const primaryKey = collection.primaryKey || 'id';
  
  const record = await knex(tableName).where(primaryKey, id).first();
  
  if (!record) {
    return null;
  }
  
  // Decrypt encrypted fields
  if (collection.form?.fields) {
    const encryptedFields = collection.form.fields.filter(f => f.type === 'encrypted').map(f => f.name);
    if (encryptedFields.length > 0) {
      encryptedFields.forEach(field => {
        if (record[field]) {
          record[field] = decrypt(record[field]);
        }
      });
    }
  }
  
  return record;
}

/**
 * Insert a new record
 */
async function insert(collectionName, data) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    throw new Error(`Collection "${collectionName}" not found`);
  }
  
  // Validate the data
  const validation = validate(collectionName, data);
  if (!validation.valid) {
    const error = new Error('Validation failed');
    error.validationErrors = validation.errors;
    throw error;
  }
  
  const knex = getTargetKnex();
  const tableName = collection.table || collectionName;
  const primaryKey = collection.primaryKey || 'id';
  
  // Prepare insert data
  const insertData = {};
  
  if (collection.form?.fields) {
    for (const field of collection.form.fields) {
      if (field.readOnly && !field.autoSetOnCreate) continue;
      
      if (data[field.name] !== undefined) {
        let value = data[field.name];
        
        // Handle boolean conversion
        if (field.type === 'boolean') {
          value = value === true || value === 'true' || value === 1 || value === 'on' ? 1 : 0;
        }
        
        // Handle datetime auto-set
        if (field.autoSetOnCreate && field.type === 'datetime' && !value) {
          value = new Date().toISOString();
        }
        
        // Encrypt encrypted fields
        if (field.type === 'encrypted' && value) {
          value = encrypt(value);
        }
        
        insertData[field.name] = value === '' ? null : value;
      } else if (field.default !== undefined) {
        insertData[field.name] = field.default;
      }
    }
  }
  
  const [id] = await knex(tableName).insert(insertData);
  
  // Return the inserted record
  const record = await knex(tableName).where(primaryKey, id || data[primaryKey]).first();
  
  // Decrypt encrypted fields in response
  if (collection.form?.fields) {
    const encryptedFields = collection.form.fields.filter(f => f.type === 'encrypted').map(f => f.name);
    if (encryptedFields.length > 0) {
      encryptedFields.forEach(field => {
        if (record[field]) {
          record[field] = decrypt(record[field]);
        }
      });
    }
  }
  
  return record;
}

/**
 * Update an existing record
 */
async function update(collectionName, id, data) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    throw new Error(`Collection "${collectionName}" not found`);
  }
  
  const knex = getTargetKnex();
  const tableName = collection.table || collectionName;
  const primaryKey = collection.primaryKey || 'id';
  
  // Prepare update data
  const updateData = {};
  
  if (collection.form?.fields) {
    for (const field of collection.form.fields) {
      if (field.readOnly && !field.autoSetOnUpdate) continue;
      
      if (data[field.name] !== undefined) {
        let value = data[field.name];
        
        // Handle boolean conversion
        if (field.type === 'boolean') {
          value = value === true || value === 'true' || value === 1 || value === 'on' ? 1 : 0;
        }
        
        // Handle datetime auto-set
        if (field.autoSetOnUpdate && field.type === 'datetime' && !value) {
          value = new Date().toISOString();
        }
        
        // Encrypt encrypted fields
        if (field.type === 'encrypted' && value) {
          value = encrypt(value);
        }
        
        updateData[field.name] = value === '' ? null : value;
      }
    }
  }
  
  await knex(tableName).where(primaryKey, id).update(updateData);
  
  // Return the updated record
  const record = await knex(tableName).where(primaryKey, id).first();
  
  // Decrypt encrypted fields in response
  if (collection.form?.fields) {
    const encryptedFields = collection.form.fields.filter(f => f.type === 'encrypted').map(f => f.name);
    if (encryptedFields.length > 0) {
      encryptedFields.forEach(field => {
        if (record[field]) {
          record[field] = decrypt(record[field]);
        }
      });
    }
  }
  
  return record;
}

/**
 * Delete a record
 */
async function del(collectionName, id) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    throw new Error(`Collection "${collectionName}" not found`);
  }
  
  const knex = getTargetKnex();
  const tableName = collection.table || collectionName;
  const primaryKey = collection.primaryKey || 'id';
  
  return knex(tableName).where(primaryKey, id).del();
}

module.exports = {
  buildListQuery,
  getById,
  insert,
  update,
  del
};

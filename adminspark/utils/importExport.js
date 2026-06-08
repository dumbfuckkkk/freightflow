const { getTargetKnex } = require('./knexConfig');
const { getCollection } = require('../config/schemaLoader');
const { validate } = require('./validators');

/**
 * Export collection data as JSON
 */
async function exportToJson(collectionName, options = {}) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    throw new Error(`Collection "${collectionName}" not found`);
  }
  
  const knex = getTargetKnex();
  const tableName = collection.table || collectionName;
  
  let query = knex(tableName);
  
  // Apply search filter if provided
  if (options.search && collection.list?.searchFields) {
    const searchFields = collection.list.searchFields;
    query.where(function() {
      searchFields.forEach((field, index) => {
        const method = index === 0 ? 'where' : 'orWhere';
        this[method](field, 'like', `%${options.search}%`);
      });
    });
  }
  
  const results = await query;
  
  return {
    collection: collectionName,
    exportedAt: new Date().toISOString(),
    count: results.length,
    data: results
  };
}

/**
 * Import data from JSON
 */
async function importFromJson(collectionName, jsonData, userId = null) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    throw new Error(`Collection "${collectionName}" not found`);
  }
  
  if (!Array.isArray(jsonData)) {
    // If it's an export format, extract data array
    if (jsonData.data && Array.isArray(jsonData.data)) {
      jsonData = jsonData.data;
    } else {
      jsonData = [jsonData];
    }
  }
  
  const knex = getTargetKnex();
  const tableName = collection.table || collectionName;
  const primaryKey = collection.primaryKey || 'id';
  
  const results = {
    success: 0,
    failed: 0,
    errors: []
  };
  
  // Use transaction for atomic import
  await knex.transaction(async (trx) => {
    for (let i = 0; i < jsonData.length; i++) {
      const record = jsonData[i];
      
      // Validate the record
      const validation = validate(collectionName, record);
      
      if (!validation.valid) {
        results.failed++;
        results.errors.push({
          index: i,
          errors: validation.errors
        });
        continue;
      }
      
      try {
        // Prepare insert data
        const insertData = {};
        
        if (collection.form?.fields) {
          for (const field of collection.form.fields) {
            if (field.readOnly && !field.autoSetOnCreate) continue;
            
            if (record[field.name] !== undefined) {
              let value = record[field.name];
              
              // Handle boolean conversion
              if (field.type === 'boolean') {
                value = value === true || value === 'true' || value === 1 || value === 'on';
              }
              
              // Handle datetime auto-set
              if (field.autoSetOnCreate && field.type === 'datetime' && !value) {
                value = new Date().toISOString();
              }
              
              insertData[field.name] = value === '' ? null : value;
            } else if (field.default !== undefined) {
              insertData[field.name] = field.default;
            }
          }
        }
        
        await trx(tableName).insert(insertData);
        results.success++;
      } catch (err) {
        results.failed++;
        results.errors.push({
          index: i,
          error: err.message
        });
      }
    }
  });
  
  return results;
}

/**
 * Import data from CSV
 */
async function importFromCsv(collectionName, csvContent, userId = null) {
  const lines = csvContent.trim().split('\n');
  
  if (lines.length < 2) {
    return { success: 0, failed: 0, errors: [{ error: 'CSV file is empty or has no data rows' }] };
  }
  
  // Parse CSV header
  const headers = parseCsvLine(lines[0]);
  
  // Convert CSV to array of objects
  const jsonData = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const record = {};
    
    headers.forEach((header, index) => {
      record[header.trim()] = values[index]?.trim() || '';
    });
    
    jsonData.push(record);
  }
  
  return importFromJson(collectionName, jsonData, userId);
}

/**
 * Parse a single CSV line handling quoted values
 */
function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  
  result.push(current);
  return result;
}

module.exports = {
  exportToJson,
  importFromJson,
  importFromCsv,
  parseCsvLine
};

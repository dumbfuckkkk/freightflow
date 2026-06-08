const { buildListQuery } = require('./dynamicQueryBuilder');
const { getCollection } = require('../config/schemaLoader');

// Export data as CSV
async function exportToCSV(collectionName, options = {}) {
  const collection = getCollection(collectionName);
  
  if (!collection) {
    throw new Error(`Collection "${collectionName}" not found`);
  }

  // Get all data (no pagination for export)
  const result = await buildListQuery(collectionName, { ...options, page: 1 });
  const data = result.data;
  
  // Determine columns to export
  const columns = collection.list?.columns || [];
  const headers = columns.map(col => {
    // Find field definition for label
    const field = collection.form?.fields?.find(f => f.name === col);
    return field?.label || col;
  });

  // Build CSV content
  const csvRows = [];
  
  // Header row
  csvRows.push(headers.join(','));

  // Data rows
  for (const row of data) {
    const values = columns.map(col => {
      let value = row[col];
      
      // Handle relation display
      const field = collection.form?.fields?.find(f => f.name === col);
      if (field?.type === 'relation' && row[`${col}_display`]) {
        value = row[`${col}_display`];
      }
      
      // Handle boolean
      if (field?.type === 'boolean') {
        value = value ? 'Yes' : 'No';
      }
      
      // Handle null/undefined
      if (value === null || value === undefined) {
        value = '';
      }
      
      // Escape quotes and wrap in quotes if contains comma or quote
      const stringValue = String(value);
      if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
        return `"${stringValue.replace(/"/g, '""')}"`;
      }
      return stringValue;
    });
    
    csvRows.push(values.join(','));
  }

  return csvRows.join('\n');
}

module.exports = { exportToCSV };

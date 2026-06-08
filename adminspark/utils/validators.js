const { getCollection } = require('../config/schemaLoader');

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
      case 'string':
        if (typeof value !== 'string') {
          errors.push(`${field.name} must be a string`);
        }
        if (field.minLength && value.length < field.minLength) {
          errors.push(`${field.name} must be at least ${field.minLength} characters`);
        }
        if (field.maxLength && value.length > field.maxLength) {
          errors.push(`${field.name} must be no more than ${field.maxLength} characters`);
        }
        break;
        
      case 'number':
        const num = Number(value);
        if (isNaN(num)) {
          errors.push(`${field.name} must be a number`);
        }
        if (field.min !== undefined && num < field.min) {
          errors.push(`${field.name} must be at least ${field.min}`);
        }
        if (field.max !== undefined && num > field.max) {
          errors.push(`${field.name} must be no more than ${field.max}`);
        }
        break;
        
      case 'boolean':
        if (typeof value !== 'boolean' && value !== 'true' && value !== 'false' && value !== 0 && value !== 1) {
          errors.push(`${field.name} must be a boolean`);
        }
        break;
        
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
        
      case 'phone':
        const phoneRegex = /^[\d\s\-\+\(\)]{7,20}$/;
        if (!phoneRegex.test(value)) {
          errors.push(`${field.name} must be a valid phone number`);
        }
        break;
        
      case 'date':
        const date = new Date(value);
        if (isNaN(date.getTime())) {
          errors.push(`${field.name} must be a valid date`);
        }
        break;
        
      case 'datetime':
        const datetime = new Date(value);
        if (isNaN(datetime.getTime())) {
          errors.push(`${field.name} must be a valid datetime`);
        }
        break;
        
      case 'json':
        if (typeof value === 'string') {
          try {
            JSON.parse(value);
          } catch {
            errors.push(`${field.name} must be valid JSON`);
          }
        } else if (typeof value !== 'object') {
          errors.push(`${field.name} must be a JSON object`);
        }
        break;
        
      case 'color':
        const colorRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
        if (!colorRegex.test(value)) {
          errors.push(`${field.name} must be a valid hex color code`);
        }
        break;
        
      case 'select':
        if (field.options && !field.options.includes(value)) {
          errors.push(`${field.name} must be one of: ${field.options.join(', ')}`);
        }
        break;
    }
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

module.exports = { validate };

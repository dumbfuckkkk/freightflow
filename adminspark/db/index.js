const knex = require('knex');
const path = require('path');
require('dotenv').config();

// AdminSpark's own SQLite database
const adminKnex = knex({
  client: 'sqlite3',
  connection: {
    filename: process.env.ADMIN_DB_PATH || path.join(process.cwd(), 'data', 'adminspark.db')
  },
  useNullAsDefault: true,
  acquireConnectionTimeout: 10000
});

// Target database (the one defined in config) - can be SQLite or PostgreSQL
function getTargetKnex() {
  const targetConfig = JSON.parse(process.env.TARGET_DB_CONFIG || '{}');
  
  if (!targetConfig.client) {
    // Default to SQLite in current directory
    return knex({
      client: 'sqlite3',
      connection: {
        filename: path.join(process.cwd(), 'data', 'app.db')
      },
      useNullAsDefault: true
    });
  }
  
  return knex(targetConfig);
}

module.exports = { adminKnex, getTargetKnex };

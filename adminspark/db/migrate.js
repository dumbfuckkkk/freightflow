const { adminKnex } = require('../utils/knexConfig');

async function migrate() {
  // Create users table
  await adminKnex.schema.createTableIfNotExists('users', (table) => {
    table.increments('id').primary();
    table.string('email').unique().notNullable();
    table.string('password_hash').notNullable();
    table.integer('role_id').unsigned().references('id').inTable('roles');
    table.timestamp('created_at').defaultTo(adminKnex.fn.now());
  });
  
  // Create roles table
  await adminKnex.schema.createTableIfNotExists('roles', (table) => {
    table.increments('id').primary();
    table.string('name').unique().notNullable();
    table.text('permissions_json');
  });
  
  // Create settings table
  await adminKnex.schema.createTableIfNotExists('settings', (table) => {
    table.string('key').primary();
    table.text('value');
  });
  
  // Create refresh_tokens table
  await adminKnex.schema.createTableIfNotExists('refresh_tokens', (table) => {
    table.increments('id').primary();
    table.integer('user_id').unsigned().references('id').inTable('users').onDelete('CASCADE');
    table.string('token_hash').notNullable();
    table.timestamp('expires_at').notNullable();
  });
  
  // Create audit_log table
  await adminKnex.schema.createTableIfNotExists('audit_log', (table) => {
    table.increments('id').primary();
    table.integer('user_id').unsigned().references('id').inTable('users').onDelete('SET NULL');
    table.string('action').notNullable();
    table.string('collection');
    table.integer('record_id');
    table.timestamp('timestamp').defaultTo(adminKnex.fn.now());
  });
  
  // NEW TABLES for AdminSpark Pro
  
  // Media library table
  await adminKnex.schema.createTableIfNotExists('media', (table) => {
    table.increments('id').primary();
    table.string('filename').notNullable();
    table.string('original_name').notNullable();
    table.string('mime_type').notNullable();
    table.integer('size').notNullable();
    table.string('url').notNullable();
    table.string('thumbnail_url');
    table.timestamp('created_at').defaultTo(adminKnex.fn.now());
  });
  
  // API keys table
  await adminKnex.schema.createTableIfNotExists('api_keys', (table) => {
    table.increments('id').primary();
    table.string('key_hash').unique().notNullable();
    table.string('label').notNullable();
    table.text('permissions_json');
    table.integer('created_by').unsigned().references('id').inTable('users');
    table.timestamp('created_at').defaultTo(adminKnex.fn.now());
  });
  
  // Webhooks table
  await adminKnex.schema.createTableIfNotExists('webhooks', (table) => {
    table.increments('id').primary();
    table.string('url').notNullable();
    table.text('event_types');
    table.string('collection');
    table.integer('active').defaultTo(1);
    table.timestamp('created_at').defaultTo(adminKnex.fn.now());
  });
  
  // Webhook logs table
  await adminKnex.schema.createTableIfNotExists('webhook_logs', (table) => {
    table.increments('id').primary();
    table.integer('webhook_id').unsigned().references('id').inTable('webhooks').onDelete('CASCADE');
    table.integer('status_code');
    table.text('response_body');
    table.timestamp('created_at').defaultTo(adminKnex.fn.now());
  });
  
  // Notifications table
  await adminKnex.schema.createTableIfNotExists('notifications', (table) => {
    table.increments('id').primary();
    table.string('type').notNullable();
    table.string('recipient').notNullable();
    table.string('event').notNullable();
    table.string('collection');
    table.text('template');
    table.timestamp('created_at').defaultTo(adminKnex.fn.now());
  });
  
  // Schema config table
  await adminKnex.schema.createTableIfNotExists('schema_config', (table) => {
    table.increments('id').primary();
    table.text('config_json').notNullable();
    table.timestamp('updated_at').defaultTo(adminKnex.fn.now());
  });
  
  console.log('Migrations completed.');
  
  // Seed default roles if not exist
  const adminRoleExists = await adminKnex('roles').where({ name: 'admin' }).first();
  if (!adminRoleExists) {
    await adminKnex('roles').insert({
      name: 'admin',
      permissions_json: JSON.stringify({ '*': ['read', 'create', 'update', 'delete'] })
    });
    console.log('Created admin role.');
  }
  
  const editorRoleExists = await adminKnex('roles').where({ name: 'editor' }).first();
  if (!editorRoleExists) {
    await adminKnex('roles').insert({
      name: 'editor',
      permissions_json: JSON.stringify({ '*': ['read', 'update'] })
    });
    console.log('Created editor role.');
  }
  
  // Create default admin user if no users exist
  const userCount = await adminKnex('users').count('* as count').first();
  if (userCount.count === 0) {
    const bcrypt = require('bcrypt');
    const passwordHash = await bcrypt.hash('admin', 10);
    const adminRoleId = await adminKnex('roles').where({ name: 'admin' }).first();
    
    await adminKnex('users').insert({
      email: 'admin@adminspark.local',
      password_hash: passwordHash,
      role_id: adminRoleId.id
    });
    console.log('Created default admin user: admin@adminspark.local / admin');
  }
}

if (require.main === module) {
  migrate()
    .then(() => {
      console.log('Migration finished successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = migrate;

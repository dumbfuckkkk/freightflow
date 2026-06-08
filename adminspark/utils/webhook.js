const axios = require('axios');
const { adminKnex } = require('./knexConfig');

/**
 * Fire a webhook to a configured URL
 */
async function fireWebhook(webhookId, url, payload) {
  try {
    const response = await axios.post(url, payload, {
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'AdminSpark-Webhook/2.0'
      },
      timeout: 10000 // 10 second timeout
    });
    
    // Log successful delivery
    await adminKnex('webhook_logs').insert({
      webhook_id: webhookId,
      status_code: response.status,
      response_body: JSON.stringify(response.data).slice(0, 65535), // Limit size
      created_at: new Date().toISOString()
    });
    
    return { success: true, status: response.status };
  } catch (err) {
    const statusCode = err.response?.status || 0;
    const responseBody = err.response?.data ? JSON.stringify(err.response.data) : err.message;
    
    // Log failed delivery
    await adminKnex('webhook_logs').insert({
      webhook_id: webhookId,
      status_code: statusCode,
      response_body: responseBody.slice(0, 65535),
      created_at: new Date().toISOString()
    });
    
    return { success: false, error: err.message };
  }
}

/**
 * Trigger webhooks for a specific event and collection
 */
async function triggerWebhooks(event, collection, record) {
  // Get active webhooks for this event/collection
  let query = adminKnex('webhooks').where({ active: 1 });
  
  if (collection) {
    query.andWhere(function() {
      this.whereNull('collection').orWhere('collection', collection);
    });
  }
  
  const webhooks = await query;
  
  if (webhooks.length === 0) {
    return [];
  }
  
  const results = [];
  const payload = {
    event,
    collection,
    timestamp: new Date().toISOString(),
    data: record
  };
  
  for (const webhook of webhooks) {
    // Check if this webhook is configured for this event type
    const eventTypes = JSON.parse(webhook.event_types || '[]');
    
    if (eventTypes.length === 0 || eventTypes.includes(event)) {
      const result = await fireWebhook(webhook.id, webhook.url, payload);
      results.push({
        webhookId: webhook.id,
        url: webhook.url,
        ...result
      });
    }
  }
  
  return results;
}

/**
 * Get all webhooks with their stats
 */
async function getWebhooks() {
  const webhooks = await adminKnex('webhooks').orderBy('created_at', 'desc');
  
  // Get recent log counts for each webhook
  const results = [];
  for (const webhook of webhooks) {
    const recentLogs = await adminKnex('webhook_logs')
      .where('webhook_id', webhook.id)
      .orderBy('created_at', 'desc')
      .limit(10);
    
    const failedCount = await adminKnex('webhook_logs')
      .where('webhook_id', webhook.id)
      .where('status_code', '>=', 400)
      .count('* as count')
      .first();
    
    results.push({
      ...webhook,
      event_types: JSON.parse(webhook.event_types || '[]'),
      recentLogs,
      failedCount: parseInt(failedCount.count)
    });
  }
  
  return results;
}

/**
 * Create a new webhook
 */
async function createWebhook(data) {
  const [id] = await adminKnex('webhooks').insert({
    url: data.url,
    event_types: JSON.stringify(data.eventTypes || []),
    collection: data.collection || null,
    active: data.active !== false ? 1 : 0,
    created_at: new Date().toISOString()
  });
  
  return adminKnex('webhooks').where({ id }).first();
}

/**
 * Update a webhook
 */
async function updateWebhook(id, data) {
  const updateData = {};
  if (data.url !== undefined) updateData.url = data.url;
  if (data.eventTypes !== undefined) updateData.event_types = JSON.stringify(data.eventTypes);
  if (data.collection !== undefined) updateData.collection = data.collection;
  if (data.active !== undefined) updateData.active = data.active ? 1 : 0;
  
  await adminKnex('webhooks').where({ id }).update(updateData);
  return adminKnex('webhooks').where({ id }).first();
}

/**
 * Delete a webhook
 */
async function deleteWebhook(id) {
  await adminKnex('webhook_logs').where('webhook_id', id).del();
  await adminKnex('webhooks').where({ id }).del();
  return true;
}

module.exports = {
  triggerWebhooks,
  getWebhooks,
  createWebhook,
  updateWebhook,
  deleteWebhook
};

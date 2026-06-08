const nodemailer = require('nodemailer');

let transporter = null;

/**
 * Initialize email transporter
 */
function initTransporter() {
  if (transporter) return transporter;
  
  const smtpConfig = {
    host: process.env.SMTP_HOST || 'localhost',
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    } : undefined
  };
  
  transporter = nodemailer.createTransport(smtpConfig);
  return transporter;
}

/**
 * Send an email notification
 */
async function sendEmail(options) {
  const transport = initTransporter();
  
  const mailOptions = {
    from: process.env.EMAIL_FROM || 'AdminSpark <noreply@adminspark.local>',
    to: options.to,
    cc: options.cc,
    bcc: options.bcc,
    subject: options.subject,
    text: options.text,
    html: options.html
  };
  
  try {
    const info = await transport.sendMail(mailOptions);
    console.log('Email sent:', info.messageId);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error('Email send error:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Send notification based on configured notifications table
 */
async function sendNotification(event, collection, record) {
  const { adminKnex } = require('./knexConfig');
  
  // Get notifications configured for this event
  let query = adminKnex('notifications')
    .where({ event })
    .orWhereNull('event');
  
  if (collection) {
    query.andWhere(function() {
      this.whereNull('collection').orWhere('collection', collection);
    });
  }
  
  const notifications = await query;
  
  const results = [];
  for (const notif of notifications) {
    const template = notif.template || '';
    const subject = `[AdminSpark] ${event} - ${collection || 'System'}`;
    
    // Simple template substitution
    let text = template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
      return record[key] !== undefined ? String(record[key]) : match;
    });
    
    if (!text) {
      text = `Event: ${event}\nCollection: ${collection}\nRecord: ${JSON.stringify(record, null, 2)}`;
    }
    
    const result = await sendEmail({
      to: notif.recipient,
      subject,
      text
    });
    
    results.push({
      notificationId: notif.id,
      recipient: notif.recipient,
      ...result
    });
  }
  
  return results;
}

/**
 * Test email configuration
 */
async function testEmail(to) {
  return sendEmail({
    to: to || 'test@example.com',
    subject: 'AdminSpark Email Test',
    text: 'This is a test email from AdminSpark. If you received this, your email configuration is working correctly.'
  });
}

module.exports = {
  sendEmail,
  sendNotification,
  testEmail,
  initTransporter
};

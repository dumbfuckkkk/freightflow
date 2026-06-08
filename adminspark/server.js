require('dotenv').config();

const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const csrfProtection = require('./middleware/csrf');
const { authenticate } = require('./middleware/auth');
const migrate = require('./db/migrate');
const { getAllCollections } = require('./config/schemaLoader');

// Import routes
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const usersRoutes = require('./routes/users');
const auditRoutes = require('./routes/audit');
const apiRoutes = require('./routes/api');
const mediaRoutes = require('./routes/media');
const dashboardRoutes = require('./routes/dashboard');

const app = express();
const PORT = process.env.PORT || 3000;

// Trust proxy for secure cookies behind reverse proxy
app.set('trust proxy', 1);

// View engine setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Cookie parser
app.use(cookieParser());

// Static files
app.use('/css', express.static(path.join(__dirname, 'public/css')));
app.use('/js', express.static(path.join(__dirname, 'public/js')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Session & CSRF protection
app.use(csrfProtection);

// Auth routes (login/logout) - no auth required
app.use('/api/auth', authRoutes);

// API routes (REST API for headless CMS)
app.use('/api', apiRoutes);

// Media library routes
app.use('/admin/media', mediaRoutes);

// Dashboard routes (schema builder, settings, etc.)
app.use('/admin', dashboardRoutes);

// Protected admin routes
app.use('/admin', adminRoutes);

// User management routes
app.use('/admin/users', usersRoutes);

// Audit log routes
app.use('/admin/audit', auditRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((req, res) => {
  res.status(404).render('error', {
    status: 404,
    message: 'Page not found'
  });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Error:', err.stack);
  
  const message = process.env.NODE_ENV === 'production' 
    ? 'Internal server error'
    : err.message;
  
  res.status(err.status || 500).render('error', {
    status: err.status || 500,
    message
  });
});

// Start server
async function start() {
  try {
    // Run migrations
    await migrate();
    
    app.listen(PORT, () => {
      console.log(`AdminSpark Pro running at http://localhost:${PORT}/admin`);
      console.log('Default login: admin@adminspark.local / admin');
      console.log('REST API available at /api/collections');
    });
  } catch (err) {
    console.error('Failed to start AdminSpark:', err);
    process.exit(1);
  }
}

start();

module.exports = app;

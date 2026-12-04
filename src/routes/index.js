const express = require('express');
const router = express.Router();

// --- Import Route Handlers ---
const authRoutes = require('./authRoutes');
const tenantRoutes = require('./tenantRoutes');
const userRoutes = require('./userRoutes');
const adminRoutes = require('./adminRoutes');
const attendanceRoutes = require('./attendanceRoutes');
const gradeRoutes = require('./gradeRoutes');
const batchRoutes = require('./batchRoutes');
const bookRoutes = require('./bookRoutes');
const libraryRoutes = require('./libraryRoutes');
const planRoutes = require('./planRoutes');
const developmentRoutes = require('./developmentRoutes');
const familyRoutes = require('./familyRoutes');
const privateFeedRoutes = require('./privateFeedRoutes');
const learningRoutes = require('./learningRoutes');
const uploadRoutes = require('./uploadRoutes');
const publicFeedRoutes = require('./publicFeedRoutes');
const profileRoutes = require('./profileRoutes');
const userAdminRoutes = require('./userAdminRoutes');
const templateRoutes = require('./templateRoutes');
const auditRoutes = require('./auditRoutes');
const screenTimeRoutes = require('./screenTimeRoutes');
const systemAdminRoutes = require('./systemAdminRoutes');
const platformLinksRoutes = require('./platformLinksRoutes');
const permissionRoutes = require('./permissionRoutes');
const governanceRoutes = require('./governanceRoutes');
const approvalRoutes = require('./approvalRoutes');
const trashRoutes = require('./trashRoutes');
const notificationRoutes = require('./notificationRoutes');

// --- Health Check ---
router.get('/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
  });
});

// --- Mount Modular Endpoints ---
router.use('/auth', authRoutes);
router.use('/tenants', tenantRoutes);
router.use('/admin', adminRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/grades', gradeRoutes);
router.use('/batch', batchRoutes);
router.use('/books', bookRoutes);
router.use('/library', libraryRoutes);
router.use('/plans', planRoutes);
router.use('/development', developmentRoutes);
router.use('/family', familyRoutes);
router.use('/private-feed', privateFeedRoutes);
router.use('/learning', learningRoutes);
router.use('/users', userRoutes);
router.use('/upload', uploadRoutes);
router.use('/public-feed', publicFeedRoutes);
router.use('/profile', profileRoutes);
router.use('/user-admin', userAdminRoutes);
router.use('/template', templateRoutes);
router.use('/audit', auditRoutes);
router.use('/screentime', screenTimeRoutes);
router.use('/system-admin', systemAdminRoutes);
router.use('/platform-links', platformLinksRoutes);
router.use('/admin/permissions', permissionRoutes);
router.use('/governance', governanceRoutes);
router.use('/approvals', approvalRoutes);
router.use('/trash', trashRoutes);
router.use('/notifications', notificationRoutes);

module.exports = router;

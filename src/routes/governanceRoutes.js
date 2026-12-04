const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const {
  getStructure,
  applyWusiteDenibPreset,
  createDepartment,
  createSubDepartment,
  promoteMember,
  revokeAssignment,
} = require('../controllers/governanceController');

router.use(protect);
router.get('/structure', getStructure);
router.post('/preset/apply', applyWusiteDenibPreset);
router.post('/departments', createDepartment);
router.post('/departments/:id/sub-departments', createSubDepartment);
router.post('/promote', promoteMember);
router.delete('/assignments/:id', revokeAssignment);

module.exports = router;

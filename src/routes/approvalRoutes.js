const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const {
  listApprovals,
  createApprovalRequest,
  voteOnApproval,
  cancelDelegation,
} = require('../controllers/approvalController');

router.use(protect);
router.get('/', listApprovals);
router.post('/', createApprovalRequest);
router.post('/:id/vote', voteOnApproval);
router.post('/delegations/:id/cancel', cancelDelegation);

module.exports = router;

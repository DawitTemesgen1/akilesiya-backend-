const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { listTrash, restoreTrashItem } = require('../controllers/trashController');

router.use(protect);
router.get('/', listTrash);
router.post('/restore', restoreTrashItem);

module.exports = router;

const express = require('express');
const router = express.Router();
const { listPhones, uploadId, getUploadedIds } = require('../controllers/phoneController');
const multer = require('multer');
const { authenticate: authMiddleware } = require('../middlewares/authMiddleware');

const upload = multer({ dest: 'uploads/ids/' }); // Save files to 'uploads/ids/'

router.get('/', listPhones);
router.post('/upload-id', upload.single('idFile'), uploadId);
router.get('/get-ids', authMiddleware, getUploadedIds);

module.exports = router;

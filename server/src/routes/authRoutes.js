const router = require('express').Router();
const { auth } = require('../middleware/auth');
const controller = require('../controllers/authController');

router.post('/login', controller.login);
router.post('/forgot-password', controller.forgotPassword);
router.post('/reset-password', controller.resetPassword);
router.get('/me', auth, controller.me);
router.post('/change-password', auth, controller.changePassword);

module.exports = router;

const router = require('express').Router();
const { auth, requireRoles, requireAbility } = require('../middleware/auth');
const controller = require('../controllers/notificationController');

router.use(auth);
router.get('/logs', requireAbility('SYSTEM', 'MANAGE', 'SUPER_ADMIN', 'HR_ADMIN'), controller.logs);

module.exports = router;

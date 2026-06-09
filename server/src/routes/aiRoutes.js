const router = require('express').Router();
const { auth, requireRoles, requireAbility } = require('../middleware/auth');
const controller = require('../controllers/aiController');

router.use(auth);
router.post('/command', requireAbility('AI', 'COMMAND', 'SUPER_ADMIN', 'HR_ADMIN'), controller.command);
router.get('/logs', requireAbility('AI', 'READ', 'SUPER_ADMIN', 'HR_ADMIN'), controller.logs);

module.exports = router;

const router = require('express').Router();
const { auth, requireRoles, requireAbility } = require('../middleware/auth');
const controller = require('../controllers/holidayController');

router.use(auth);
router.get('/', controller.list);
router.post('/', requireAbility('HOLIDAYS', 'MANAGE', 'SUPER_ADMIN', 'HR_ADMIN'), controller.create);
router.delete('/:id', requireAbility('HOLIDAYS', 'MANAGE', 'SUPER_ADMIN', 'HR_ADMIN'), controller.remove);

module.exports = router;

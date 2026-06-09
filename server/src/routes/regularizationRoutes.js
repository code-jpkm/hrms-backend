const router = require('express').Router();
const { auth, requireRoles, requireAbility } = require('../middleware/auth');
const controller = require('../controllers/regularizationController');

router.use(auth);
router.get('/', controller.list);
router.post('/apply', controller.apply);
router.post('/:id/decision', requireAbility('REGULARIZATION', 'APPROVE', 'SUPER_ADMIN', 'HR_ADMIN'), controller.decision);

module.exports = router;

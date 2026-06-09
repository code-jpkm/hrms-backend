const asyncHandler = require('../utils/asyncHandler');
const NotificationLog = require('../models/NotificationLog');

exports.logs = asyncHandler(async (req, res) => {
  const logs = await NotificationLog.find({ tenantId: req.tenantId }).sort('-createdAt').limit(100);
  res.json({ logs });
});

const asyncHandler = require('../utils/asyncHandler');
const Holiday = require('../models/Holiday');

exports.list = asyncHandler(async (req, res) => {
  const year = Number(req.query.year || new Date().getFullYear());
  const from = new Date(year, 0, 1);
  const to = new Date(year, 11, 31, 23, 59, 59, 999);
  const holidays = await Holiday.find({ tenantId: req.tenantId, date: { $gte: from, $lte: to } }).sort('date');
  res.json({ holidays });
});

exports.create = asyncHandler(async (req, res) => {
  const holiday = await Holiday.create({ ...req.body, tenantId: req.tenantId });
  res.status(201).json({ holiday });
});

exports.remove = asyncHandler(async (req, res) => {
  await Holiday.deleteOne({ _id: req.params.id, tenantId: req.tenantId });
  res.json({ ok: true });
});

const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const ProbationReview = require('../models/ProbationReview');
const { canApproveEmployee } = require('../services/approvalService');
const { runProbationReminders, confirmProbation, extendProbation } = require('../services/probationService');

exports.list = asyncHandler(async (req, res) => {
  const q = { tenantId: req.tenantId };
  if (req.query.status) q.status = req.query.status;
  const reviews = await ProbationReview.find(q)
    .populate('employeeId', 'employeeCode firstName lastName department designation reportsTo probation status')
    .populate('managerEmployeeId', 'employeeCode firstName lastName')
    .sort('dueDate');
  const filtered = [];
  for (const review of reviews) {
    if (await canApproveEmployee({ user: req.user, employee: req.employee, targetEmployee: review.employeeId })) filtered.push(review);
  }
  res.json({ reviews: filtered });
});

exports.runReminderNow = asyncHandler(async (req, res) => {
  const result = await runProbationReminders(new Date());
  res.json(result);
});

exports.decide = asyncHandler(async (req, res) => {
  const { action, extensionMonths, remarks } = req.body;
  const review = await ProbationReview.findOne({ _id: req.params.id, tenantId: req.tenantId }).populate('employeeId');
  if (!review) throw new ApiError(404, 'Probation review not found');
  const allowed = await canApproveEmployee({ user: req.user, employee: req.employee, targetEmployee: review.employeeId });
  if (!allowed) throw new ApiError(403, 'Only reporting manager, HR or admin can decide probation');
  let employee;
  if (action === 'CONFIRM') employee = await confirmProbation({ review, user: req.user, remarks });
  else if (action === 'EXTEND') employee = await extendProbation({ review, user: req.user, extensionMonths, remarks });
  else throw new ApiError(400, 'action must be CONFIRM or EXTEND');
  res.json({ review, employee });
});

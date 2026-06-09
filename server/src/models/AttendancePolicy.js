const mongoose = require('mongoose');

const attendancePolicySchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true, index: true },
  name: { type: String, default: 'Default Attendance Deduction Rule' },
  lateGraceMinutes: { type: Number, default: 15 },
  lateGraceDaysPerMonth: { type: Number, default: 3 },
  lateLopAfterGraceDays: { type: Number, default: 0.5 },
  permissionLimitPerMonth: { type: Number, default: 3 },
  earlyLeaveAllowedMinutes: { type: Number, default: 10 },
  earlyLeavePermissionRequiredAfterMinutes: { type: Number, default: 10 },
  earlyLeaveHalfDayAfterMinutes: { type: Number, default: 90 },
  earlyLeaveLopDays: { type: Number, default: 0.5 },
  medicalSpecialRequiresHr: { type: Boolean, default: true },
  customRules: [{
    name: String,
    condition: { type: String, enum: ['LATE_IN_MINUTES_GT', 'EARLY_LEAVE_MINUTES_GT', 'ABSENT', 'HALF_DAY', 'MANUAL'], default: 'MANUAL' },
    thresholdMinutes: { type: Number, default: 0 },
    lopDays: { type: Number, default: 0 },
    requiresPermission: { type: Boolean, default: false },
    priority: { type: Number, default: 100 },
    active: { type: Boolean, default: true }
  }],
  active: { type: Boolean, default: true }

}, { timestamps: true });

module.exports = mongoose.model('AttendancePolicy', attendancePolicySchema);

const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
  date: { type: Date, required: true, index: true },
  checkIn: Date,
  checkOut: Date,
  status: { type: String, enum: ['PRESENT', 'ABSENT', 'HALF_DAY', 'WFH', 'LEAVE', 'HOLIDAY', 'WEEK_OFF'], default: 'PRESENT' },
  dayPart: { type: String, enum: ['FULL', 'FIRST_HALF', 'SECOND_HALF'], default: 'FULL' },
  source: { type: String, enum: ['BIOMETRIC', 'MOBILE_GEOFENCE', 'ANYWHERE', 'WFH', 'OVERRIDE', 'SYSTEM'], default: 'SYSTEM' },
  location: {
    lat: Number,
    lng: Number,
    siteName: String,
    distanceMeters: Number,
    address: String
  },
  biometricDeviceId: String,
  overrideRemarks: String,
  overrideBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  regularizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Regularization' },
  permissionRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'PermissionRequest' },
  lateMinutes: { type: Number, default: 0 },
  earlyLeaveMinutes: { type: Number, default: 0 },
  graceUsed: { type: Boolean, default: false },
  lopDays: { type: Number, default: 0 },
  lopOverride: {
    enabled: { type: Boolean, default: false },
    originalLopDays: Number,
    overrideLopDays: Number,
    reason: String,
    category: { type: String, enum: ['MEDICAL', 'SPECIAL', 'MANAGEMENT_APPROVAL', 'SYSTEM_CORRECTION', 'OTHER'] },
    overriddenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    overriddenAt: Date
  },
  deductionReason: String,
  policySnapshot: mongoose.Schema.Types.Mixed,
  evaluatedAt: Date,
  meta: mongoose.Schema.Types.Mixed
}, { timestamps: true });

attendanceSchema.index({ tenantId: 1, employeeId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', attendanceSchema);

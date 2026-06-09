const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema({
  label: String,
  type: String,
  fileName: String,
  url: String,
  notes: String
}, { _id: false });

const employeeSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  employeeCode: { type: String, required: true, trim: true },
  firstName: { type: String, required: true },
  lastName: { type: String, default: '' },
  email: { type: String, lowercase: true, trim: true },
  phone: String,
  department: String,
  designation: String,
  employeeCategory: { type: String, enum: ['SALARIED', 'WAGES'], default: 'SALARIED' },
  employmentType: { type: String, enum: ['FRESHER', 'EXPERIENCED'], default: 'FRESHER' },
  previousExperienceYears: { type: Number, default: 0 },
  previousCompany: String,
  dateOfJoining: Date,
  dateOfBirth: Date,
  reportsTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
  status: { type: String, enum: ['ONBOARDING', 'ACTIVE', 'PROBATION', 'CONFIRMED', 'OFFBOARDED'], default: 'ACTIVE' },
  probation: {
    enabled: { type: Boolean, default: true },
    months: { type: Number, default: 6 },
    startDate: Date,
    endDate: Date,
    status: { type: String, enum: ['NOT_APPLICABLE', 'RUNNING', 'CONFIRMATION_DUE', 'CONFIRMED', 'EXTENDED'], default: 'RUNNING' },
    extendedUntil: Date,
    lastReminderAt: Date,
    confirmedAt: Date,
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  canUseGeofencing: { type: Boolean, default: false },
  canUseAnywhereAttendance: { type: Boolean, default: false },
  canApplyWfh: { type: Boolean, default: true },
  biometric: {
    code: String,
    deviceUserId: String
  },
  personalDetails: {
    gender: String,
    maritalStatus: String,
    bloodGroup: String,
    fatherName: String,
    motherName: String,
    spouseName: String,
    currentAddress: String,
    permanentAddress: String
  },
  emergencyContact: {
    name: String,
    relation: String,
    phone: String,
    alternatePhone: String
  },
  bankDetails: {
    bankName: String,
    branchName: String,
    accountNumber: String,
    ifsc: String,
    salaryBankName: String,
    salaryAccountNumber: String,
    salaryIfsc: String
  },
  statutory: {
    aadharNumber: String,
    pan: String,
    pfNumber: String,
    uan: String,
    esiNumber: String,
    ptaxNumber: String
  },
  onboardingDocuments: {
    aadharCard: documentSchema,
    panCard: documentSchema,
    previousCompanyPayslip: documentSchema,
    previousCompanyBankStatement: documentSchema,
    experienceLetter: documentSchema,
    resume: documentSchema,
    otherDocuments: [documentSchema]
  },
  salary: {
    basic: { type: Number, default: 0 },
    hra: { type: Number, default: 0 },
    allowances: { type: Number, default: 0 },
    gross: { type: Number, default: 0 },
    bankAccountLast4: String,
    pfNumber: String,
    esiNumber: String,
    pan: String
  }
}, { timestamps: true });

employeeSchema.index({ tenantId: 1, employeeCode: 1 }, { unique: true });
employeeSchema.virtual('fullName').get(function fullName() {
  return `${this.firstName} ${this.lastName || ''}`.trim();
});
employeeSchema.pre('validate', function setProbationDates(next) {
  if (this.dateOfJoining && this.probation?.enabled !== false) {
    if (!this.probation.startDate) this.probation.startDate = this.dateOfJoining;
    if (!this.probation.endDate) {
      const end = new Date(this.dateOfJoining);
      end.setMonth(end.getMonth() + Number(this.probation.months || 6));
      this.probation.endDate = end;
    }
    if (!this.probation.status || this.probation.status === 'NOT_APPLICABLE') this.probation.status = 'RUNNING';
    if (this.status === 'ACTIVE') this.status = 'PROBATION';
  }
  next();
});
employeeSchema.set('toJSON', { virtuals: true });
employeeSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Employee', employeeSchema);

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  name: { type: String, required: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  phone: String,
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ['SUPER_ADMIN', 'HR_ADMIN', 'MANAGER', 'EMPLOYEE'], default: 'EMPLOYEE' },
  status: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE' },
  forcePasswordChange: { type: Boolean, default: false },
  passwordChangedAt: Date,
  tempPasswordSentAt: Date,
  lastLoginAt: Date,
  operationPermissions: {
    allowAll: { type: Boolean, default: false },
    modules: [{
      module: { type: String, uppercase: true, trim: true },
      actions: [{ type: String, uppercase: true, trim: true }]
    }]
  }
}, { timestamps: true });

userSchema.index({ tenantId: 1, email: 1 }, { unique: true });

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  this.passwordChangedAt = new Date();
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('User', userSchema);

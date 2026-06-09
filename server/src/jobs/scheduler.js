const cron = require('node-cron');
const Tenant = require('../models/Tenant');
const Employee = require('../models/Employee');
const { accrueMonthlyLeavesForTenant } = require('../services/accrualService');
const { sendEmail, sendWhatsapp } = require('../services/notificationService');
const { syncAllDevices } = require('../services/biometricService');
const { runProbationReminders } = require('../services/probationService');

function startSchedulers() {
  // Auto ESSL/ZKTeco biometric attendance sync every 5 minutes for all enabled devices.
  cron.schedule('*/5 * * * *', async () => {
    try {
      await syncAllDevices();
    } catch (error) {
      console.error('Biometric auto-sync failed', error);
    }
  });

  // Auto leave add: 2 monthly on next month 1st day. Runs at 00:10 on day 1.
  cron.schedule('10 0 1 * *', async () => {
    const tenants = await Tenant.find({ status: 'ACTIVE' });
    for (const tenant of tenants) {
      await accrueMonthlyLeavesForTenant(tenant._id, new Date());
    }
  });

  // Probation confirmation reminders every morning.
  cron.schedule('5 9 * * *', async () => {
    try {
      await runProbationReminders(new Date());
    } catch (error) {
      console.error('Probation reminder job failed', error);
    }
  });

  // Birthday alerts every morning.
  cron.schedule('30 8 * * *', async () => {
    const tenants = await Tenant.find({ status: 'ACTIVE' });
    const today = new Date();
    for (const tenant of tenants) {
      const employees = await Employee.find({ tenantId: tenant._id, status: { $ne: 'OFFBOARDED' } });
      const birthdays = employees.filter((e) => e.dateOfBirth && e.dateOfBirth.getDate() === today.getDate() && e.dateOfBirth.getMonth() === today.getMonth());
      if (birthdays.length) {
        const names = birthdays.map((e) => `${e.firstName} ${e.lastName || ''}`.trim()).join(', ');
        await sendEmail({ tenantId: tenant._id, to: '', subject: `Today's birthdays: ${names}`, body: `Wish happy birthday to: ${names}` });
        await sendWhatsapp({ tenantId: tenant._id, to: '', body: `Today's birthdays: ${names}` });
      }
    }
  });
}

module.exports = { startSchedulers };

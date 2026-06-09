# HRMS MERN Full System Architecture

A full-stack MERN HRMS implementation based on the requested architecture:

- React frontend in **plain JSX only** — no TSX / TypeScript
- Express.js API gateway with JWT auth, bcrypt passwords, role-based access, tenant scoping, and fine-grained visibility grants
- MongoDB datastore with multi-tenant collections
- Node-cron jobs for auto leave accrual, birthday alerts, and biometric attendance sync
- Attendance, leave, payroll, shifts, holidays, geofencing, WFH, regularization, notifications, onboarding/offboarding, birthday checks
- ESSL/ZKTeco-style biometric device configuration for Factory + Office machines, plus included LAN biometric bridge
- Nodemailer email and Maytapi WhatsApp integration hooks
- Customizable payslip PDF format and manual selected-employee payslip sharing
- v4 Rules Studio for editable attendance/payroll/leave rules, LOP overrides, comp-off/extra leave grants, and HR AI command execution

This package is designed to be runnable locally and extendable for production. It includes real API endpoints, database models, controllers, seeded demo data, and a functional React admin/employee self-service portal.

## Important production notes

This is source code for a working HRMS application, but it is not a certified payroll/legal product. PF, ESIC, professional tax, leave law, salary compliance, biometric-device sync, WhatsApp delivery rules, and payroll formats vary by region, company policy, and vendor. Review formulas and flows with your HR/payroll/legal team before going live.

For actual ESSL hardware, the server must be able to reach the devices on LAN/VPN or you must run/use an ESSL/ZKTeco bridge/API. The included device module supports `HTTP_PULL`, `MANUAL_JSON`, `MOCK`, and an optional `ZKTECO_DIRECT` adapter hook.



## v11 addition: Real LAN biometric bridge for ESSL/ZKTeco fingerprint machines

This version includes a standalone `biometric-bridge/` app. Run it on a PC/server that is on the same LAN/VPN as your Factory and Office fingerprint machines. The bridge connects to the machines, pulls punches every 5 minutes, stores a local cache, and exposes an HTTP API for the main HRMS server.

### Recommended setup: HRMS pulls from bridge

On the LAN computer near the machines:

```bash
cd biometric-bridge
cp .env.example .env
npm install
npm run dev
```

Edit `biometric-bridge/.env`:

```env
PORT=8090
BRIDGE_TOKEN=your_bridge_token
SYNC_EVERY_MINUTES=5
DEVICES_JSON=[{"id":"FACTORY-ZK-01","name":"Factory ESSL","ip":"192.168.1.201","port":4370,"locationName":"Factory","token":"factory_device_token"},{"id":"OFFICE-ZK-01","name":"Office ESSL","ip":"192.168.1.202","port":4370,"locationName":"Office","token":"office_device_token"}]
```

In HRMS → Biometric Devices, add one device per machine:

```text
Mode: HTTP_PULL
API URL: http://BRIDGE-PC-IP:8090/attendance
API Token: your_bridge_token
Sync minutes: 5
```

The main HRMS scheduler will call the bridge every 5 minutes and import new punches.

### Alternative setup: bridge pushes to HRMS

If you want the bridge to push into HRMS instead of HRMS pulling, set this in `biometric-bridge/.env`:

```env
HRMS_PUSH_URL=http://YOUR-HRMS-SERVER:5001/api/biometric/public-push
```

Then in HRMS Biometric Device settings, set each device `API Token` equal to the matching token in `DEVICES_JSON`. The bridge will POST to:

```text
POST /api/biometric/public-push/:deviceId
x-device-token: <device token>
```

### Test connection

HRMS → Biometric Devices now has a **Test** button for each device. The bridge also provides:

```text
GET  /health
GET  /attendance?deviceId=FACTORY-ZK-01
POST /sync-now
POST /test-device/FACTORY-ZK-01
```

Important: exact ESSL firmware models can differ. The bridge tries common ZKTeco Node libraries (`node-zklib` first, then `zklib-js`). If your exact machine needs the official ESSL SDK or ESSL software database, replace only `connectAndReadDevice()` in `biometric-bridge/src/index.js`; the HRMS import API and UI will remain unchanged.

## v4 additions: Rules Studio, HR overrides, and HR AI

### Rule changes by HR/Admin

HR/Admin can change business rules from the UI instead of changing code:

- Attendance late-in / early-leave rules
- Custom attendance deduction rules
- Monthly permission limit
- LOP value after grace days
- Early-leave half-day threshold
- Leave types such as EL, CL, SL, COMP_OFF, or any custom leave type
- Manual extra leave grants / comp-off grants
- PF / ESI / PTax calculation rules
- Payroll custom earnings and deductions using JSON arrays
- Payslip PDF template / labels / header / footer / color

Every rule change writes an audit entry in `RuleAudit`.

### Special LOP override

HR/Admin can override an attendance LOP calculation from Attendance Override. The override stores:

- original calculated LOP
- final override LOP
- category: MEDICAL, SPECIAL, MANAGEMENT_APPROVAL, SYSTEM_CORRECTION, OTHER
- remarks
- override user and time

Recalculation respects the HR override.

### Extra leave grant and comp off

Use **Leave / WFH / Comp Off** to add extra leave balance or comp off by employee code. It creates a `LeaveGrant` audit record and increases the employee leave balance.

### Payroll rules

Use **Payroll → PF / ESI / PTax / payroll deduction rule editor** to change statutory percentages, caps, PTAX slabs, and custom earning/deduction JSON. Payroll runs use the current active rule.

### HR AI Command Center

Use **HR AI** in the sidebar. HR/Admin can type commands such as:

```text
Assign emp code FAC001 from 2026-07-01 to 2026-07-31 shift Night Shift 20:00-08:00
Set late grace 15 minutes, 3 grace days, 3 permission forms, lop 0.5
Add 2 comp off to FAC002 reason worked on Sunday
Set PF employee 12%, PF employer 12%, PF wage cap 15000, ESI employee 0.75%, ESI employer 3.25%, ESI gross cap 21000, PTAX 200
Change payslip PDF company name to Demo HRMS Pvt Ltd, footer to Computer generated payslip, hide PF ESI, color #135799
Create leave policy leave type COMP_OFF monthly 0 yearly 12 carry forward
```

The current AI implementation is a safe HR command executor/parser: it executes known HRMS actions only and logs every command. It also supports dry run by unchecking “Execute immediately”. For production LLM integration, connect your chosen model behind `server/src/controllers/aiController.js` and keep the same permission/audit boundary.

## Quick start

### 1) Start MongoDB and Redis

```bash
docker compose up -d mongo redis
```

### 2) Backend

```bash
cd server
cp .env.example .env
npm install
npm run seed
npm run dev
```

Backend runs on `http://localhost:5001`.

### 3) Frontend

Open a second terminal:

```bash
cd client
npm install
npm run dev
```

Frontend runs on `http://localhost:5173`.

## Demo logins

All demo accounts use password:

```text
password123
```

| Role | Email |
|---|---|
| Super Admin | super@demo.com |
| HR Admin | hr@demo.com |
| Manager | manager@demo.com |
| Employee | employee@demo.com |
| Anywhere Attendance | partha@demo.com |
| Anywhere Attendance | sayantan@demo.com |

Demo employee codes include `OFC001` for HR, `FAC001` for manager, `FAC002` for employee, `OFC002` for Partha, and `OFC003` for Sayantan.

## Newly added modules in this version

### ESSL / biometric auto-sync every 5 minutes

- Add multiple biometric devices from UI: factory machine, office machine, or more.
- Auto-sync job runs every 5 minutes.
- Manual sync button is also available.
- Raw punch audit table stores every punch separately.
- Attendance is calculated from the first and last punch.
- Device/location is stored against attendance.
- Employee is matched by `employeeCode`, `biometric.code`, or `biometric.deviceUserId`.

Routes:

```text
GET    /api/biometric/devices
POST   /api/biometric/devices
PATCH  /api/biometric/devices/:id
POST   /api/biometric/devices/:id/sync
POST   /api/biometric/sync
GET    /api/biometric/raw-punches
```

Device sync modes:

```text
HTTP_PULL      Recommended for production. apiUrl must return logs/data array.
ZKTECO_DIRECT  Optional hook for LAN direct access if node-zklib or compatible SDK is installed.
MANUAL_JSON    Use /api/attendance/import-biometric manually.
MOCK           Demo/testing mode.
```

Expected HTTP bridge response example:

```json
{
  "logs": [
    {
      "employeeCode": "FAC002",
      "deviceUserId": "FAC002",
      "timestamp": "2026-05-30T09:30:00.000Z",
      "deviceId": "FACTORY-ZK-01",
      "locationName": "Factory"
    }
  ]
}
```

### Employee self-service portal and password protection

- Every user logs in with email/password.
- Passwords are bcrypt-hashed.
- JWT token protects backend APIs.
- Disabled/offboarded users cannot log in.
- Employees can access their own attendance, leave, regularization, salary slips, holidays, birthday list, WFH, and mobile attendance based on scope.
- Managers can see hierarchy/scoped employees.
- HR/Admin can configure employees, shifts, payroll, devices, access grants, and payslip template.

### Onboarding auto login notification

When HR creates an employee with email and phone:

1. Employee profile is created.
2. User login is auto-created.
3. Temporary password is generated.
4. Temporary password is sent by email and WhatsApp if SMTP/Maytapi are configured.
5. User is marked `forcePasswordChange`.

Route:

```text
POST /api/employees
POST /api/employees/:id/resend-login
```

### Forgot password

- Login page has forgot-password link.
- Backend creates one-hour reset token.
- Reset link is sent through email and WhatsApp if configured.
- User can set a new password.

Routes:

```text
POST /api/auth/forgot-password
POST /api/auth/reset-password
POST /api/auth/change-password
```

### 50–60 shifts and overnight / 24-hour shifts

- Create unlimited shift records.
- Bulk shift JSON import is available.
- Overnight shift supported, for example `20:00` to `08:00`.
- 24-hour shift supported, for example `20:00` to next-day `20:00` using `durationMinutes: 1440`.
- Punches are mapped to the correct shift day using shift assignment and allowed early/late windows.

Bulk route:

```text
POST /api/shifts/bulk
```

Example:

```json
{
  "shifts": [
    { "name": "Night 20:00-08:00", "startTime": "20:00", "endTime": "08:00", "crossesMidnight": true, "durationMinutes": 720 },
    { "name": "24 Hour 20:00-20:00", "startTime": "20:00", "endTime": "20:00", "crossesMidnight": true, "durationMinutes": 1440 }
  ]
}
```

### Manual payslip sending + editable PDF format

- Payroll can generate/remake salary sheet.
- Payslips are **not automatically sent**.
- HR selects employees/slips, then clicks manual share.
- Email sends PDF attachment.
- WhatsApp sends a secure temporary PDF download link.
- HR can modify payslip PDF format from UI: company name, address, header, footer, color, labels, attendance summary visibility, PF/ESI visibility, custom lines.
- Saving template immediately affects future downloads and re-sharing.

Routes:

```text
GET    /api/payroll/payslip-template
POST   /api/payroll/payslip-template
POST   /api/payroll/slips/share
GET    /api/payroll/slips/:id/pdf
GET    /api/payroll/public/slips/:id/pdf?token=...
```

## Main modules

### Attendance

- Employee attendance check
- Mobile geofencing attendance
- Anywhere attendance for selected employees such as Partha Sir and Sayantan
- Factory and office biometric device sync/import
- Work-from-home attendance after WFH approval
- Attendance override with remarks column
- Tenant and hierarchy scoped attendance view
- Raw biometric punch audit

### Leave

- Leave apply
- Balance leave check
- Manual leave add by HR/Admin
- Auto leave accrual: 2 leaves monthly on the 1st day of the next month
- WFH requests handled through leave workflow with request type `WFH`

### Regularization

- Employee regularization apply
- Manager/HR approval/rejection
- Approved regularization can update attendance

### Payroll

- Monthly salary-sheet generator
- Salary slip PDF download
- Manual selected employee payslip sharing by email/WhatsApp
- Editable payslip PDF format
- PF, ESIC, professional tax rule configuration
- Attendance fetch from office/factory/biometric/mobile/WFH/anywhere sources

### Admin / Access control

- Multi-tenant model
- Roles: Super Admin, HR Admin, Manager, Employee
- Fine-grained access grants so one employee/manager can view selected employee attendance or salary but not others
- Hierarchy-based scoped visibility

## API overview

All protected endpoints require:

```http
Authorization: Bearer <jwt>
```

Common routes:

```text
POST   /api/auth/login
POST   /api/auth/forgot-password
POST   /api/auth/reset-password
POST   /api/auth/change-password
GET    /api/auth/me
GET    /api/dashboard/summary
GET    /api/employees
POST   /api/employees
PATCH  /api/employees/:id
POST   /api/employees/:id/resend-login
POST   /api/employees/:id/access-grants
GET    /api/attendance
POST   /api/attendance/mobile-check-in
POST   /api/attendance/mobile-check-out
POST   /api/attendance/import-biometric
POST   /api/attendance/override
GET    /api/biometric/devices
POST   /api/biometric/devices
POST   /api/biometric/sync
GET    /api/leaves/balances
POST   /api/leaves/apply
POST   /api/leaves/manual-add
POST   /api/leaves/:id/decision
POST   /api/regularizations/apply
POST   /api/regularizations/:id/decision
GET    /api/holidays
POST   /api/holidays
GET    /api/shifts
POST   /api/shifts
POST   /api/shifts/bulk
POST   /api/shifts/assign
GET    /api/payroll/rules
POST   /api/payroll/rules
POST   /api/payroll/run
GET    /api/payroll/runs
GET    /api/payroll/payslip-template
POST   /api/payroll/payslip-template
POST   /api/payroll/slips/share
GET    /api/payroll/slips/:id/pdf
GET    /api/notifications/logs
```

## Folder layout

```text
hrms-mern-full/
  client/          React plain JSX frontend
  server/          Express/Mongo backend
  docker-compose.yml
  README.md
```

## Geofencing configuration

Tenant sites are configured in MongoDB through the `Tenant` document:

```js
sites: [
  { name: 'Office', lat: 22.5726, lng: 88.3639, radiusMeters: 250 },
  { name: 'Factory', lat: 22.6758, lng: 88.3700, radiusMeters: 350 }
]
```

An employee can mark mobile attendance only when:

- `canUseGeofencing` is true and the submitted GPS point is within an allowed site radius, or
- `canUseAnywhereAttendance` is true.

Seeded Partha and Sayantan accounts are configured for anywhere attendance.

## Environment variables

See `server/.env.example`.

For real WhatsApp notifications, add Maytapi values. For real email, add SMTP values.

For public payslip links, set:

```env
PUBLIC_API_URL=https://your-api-domain.com
CLIENT_URL=https://your-frontend-domain.com
```

## No TSX guarantee

The frontend uses `.jsx` and `.js` files only. There are no `.tsx` or `.ts` files in this package.

## v3 additions requested by Sayantan

This build adds the newer HRMS rules and UX requirements:

- Mobile responsive layout for phone/tablet/desktop.
- Calendar attendance view with status badges:
  - `P` present
  - `A` absent in light red
  - `HD` half day
  - `L` leave
  - `HL` half-day leave
  - `WFH`, `H`, `WO`
- Half-day leave apply with first-half / second-half option.
- EL accrual job on the 1st day of the next month:
  - confirmed salaried employees get 2 EL
  - confirmed wages employees get 1.5 EL
  - probation employees are skipped
- Attendance deduction rule engine:
  - 3 late-in grace days per month
  - 15 minutes late grace
  - after 3 grace days, late-in creates 0.5 LOP unless approved
  - 10 minutes early leave allowed
  - more than 10 minutes early leave requires permission
  - more than 90 minutes early leave is treated as half day / 0.5 LOP
  - only 3 combined late-in + early-leave permissions per month
  - medical/special reasons can be HR/Admin overridden
- Late-in / early-leave / medical / special permission workflow.
- Reporting-manager approval based on employee hierarchy.
- Drag-and-drop organization hierarchy page.
- Salary visibility protection: HR/Admin can see salary; normal employees can see their own; others depend on Salary access grants.
- Detailed onboarding fields:
  - fresher/experienced
  - experience years
  - previous company
  - previous company payslip/bank statement placeholders
  - personal details
  - emergency contact
  - bank/salary bank details
  - Aadhar/PAN/PF/UAN/ESIC/PTax fields
- 6-month probation automation:
  - probation due records are generated
  - manager receives reminder email/WhatsApp
  - manager/HR can confirm or extend probation
- Employee self-service letter downloads:
  - offer letter PDF
  - joining letter PDF

### New pages

```text
Attendance              Calendar + override + biometric import
Attendance Rules        Late/early leave deduction configuration
Permissions             Late-in / early-leave / medical / special approval
Hierarchy               Drag-and-drop reporting structure
Probation               Confirmation / extension workflow
Employees               Detailed onboarding + offer/joining letter downloads
```

### Important production notes

The generated PDFs are default formats. HR can customize payslips through the existing Payslip PDF designer. Offer/joining letters are generated from a default PDF template; replace `server/src/services/documentPdfService.js` with your company’s exact letterhead/text when moving to production.

ESSL/ZKTeco sync still requires either LAN/VPN access to the machine or an ESSL bridge/API reachable from the Node server. The HRMS scheduler and device configuration are already prepared for automatic sync every 5 minutes.

## v8 additions

This package adds the missing HR/Admin controls requested after v7:

- Company Settings page for Office/Factory geofence sites.
- HR/Admin can add/edit/remove geofence sites with latitude, longitude, radius, type, address, and active flag.
- Mobile geofencing now ignores inactive geofence sites.
- Access Control includes COMPANY_SETTINGS READ/MANAGE permission.
- Leave & WFH page now has an HR/Admin leave balance lookup with employee search and dropdown.
- HR/Admin can check any employee's remaining leave balance from UI.
- Normal employee can still see only their own leave balance in self-service.
- Extra leave/comp off grant now supports employee dropdown selection as well as employee code fallback.


## v9 note: Mail ID in onboarding

The employee onboarding form now clearly shows **Mail ID / Login email** and makes it mandatory when **Create login** is enabled. The employee list also shows the Mail ID column so HR/Admin can verify login email immediately. Backend validation blocks onboarding without a Mail ID when self-service login is requested.

## v10 additions: Salary Master and direct fingerprint pull

### Payroll → Salary Master

HR/Admin can now manually maintain each employee's master salary with these components:

- Basic
- HRA
- Conv.
- Spl Allowance
- Other earnings
- PF
- ESI
- P.Tax
- Other deductions
- Gross salary, total deduction, and net salary are calculated automatically

Salary master is effective-month based. Example: if `FAC002` has a salary master from `2026-07`, payroll for July and later uses that master until a newer effective month is added.

The Salary Master screen supports:

- Employee dropdown
- Manual add/edit/delete
- Bulk CSV paste: `employeeCode,basic,hra,conveyance,specialAllowance,pf,esi,ptax,effectiveMonth,otherEarnings,otherDeductions`
- Manual deduction mode
- Rule-based deduction mode, where PF/ESI/P.Tax are calculated using Payroll Rules
- Audit logging through `RuleAudit`

Payroll generation now uses Salary Master first. If no Salary Master exists for an employee, it falls back to the older `employee.salary` fields.

### Salary sheet and payslip

Salary sheet CSV/PDF now includes:

- Basic
- HRA
- Conv.
- Spl Allowance
- Gross
- PF
- ESI
- P.Tax
- Total deduction
- Net pay

Payslip default labels were updated to show component-wise earnings.

### Fingerprint / ESSL / ZKTeco attendance pull

The biometric module now has stronger pull logic:

- Auto-sync checks each enabled device and respects the device's `syncEveryMinutes` setting.
- Manual “Sync all now” forces all device sync.
- `HTTP_PULL` mode calls the configured bridge/API URL with `since` and `deviceId`.
- `ZKTECO_DIRECT` mode normalizes common ESSL/ZKTeco fields like `recordTime`, `userId`, `uid`, `pin`, `enrollNumber`, `employee_code`, etc.
- Duplicate punches are ignored using device + user + timestamp uniqueness.
- Raw punch audit remains stored.
- Attendance is generated from first punch and last punch for the resolved shift date.
- A backup manual JSON import route exists: `POST /api/biometric/manual-import`.

For real factory/office machines:

1. Ensure your Node backend can reach the fingerprint machine IP over LAN/VPN.
2. Add one device for Factory and one for Office in **Biometric Devices**.
3. Use either:
   - `HTTP_PULL` with your ESSL bridge/API URL, recommended for production, or
   - `ZKTECO_DIRECT` if your machine supports direct LAN SDK access.
4. Keep `syncEveryMinutes` as `5` for five-minute auto pull.


## v11/v12 biometric bridge update: two-location PUSH mode

### v11

A LAN bridge was added for biometric devices.

### v12

For your real setup where the **factory and office are around 100 km apart**, the biometric design is now changed to **PUSH mode**.

Use two separate bridge apps:

```text
factory-biometric-bridge/  -> run on the factory desktop near the factory fingerprint machine
office-biometric-bridge/   -> run on the office desktop near the office fingerprint machine
```

Flow:

```text
Factory fingerprint machine -> Factory desktop bridge -> central HRMS backend
Office fingerprint machine  -> Office desktop bridge  -> central HRMS backend
```

The bridge does not wait for HRMS to pull. It reads the local machine every 5 minutes and pushes new punches to:

```text
POST /api/biometric/public-push/:deviceId
x-device-token: <DEVICE_TOKEN>
```

### HRMS setup

In **Biometric Devices**, create:

Factory:

```text
Name: Factory ESSL
Device ID: FACTORY-ZK-01
Location: Factory
Mode: PUSH
API Token: factory_device_token
Enabled: Yes
```

Office:

```text
Name: Office ESSL
Device ID: OFFICE-ZK-01
Location: Office
Mode: PUSH
API Token: office_device_token
Enabled: Yes
```

### Factory desktop setup

```bash
cd factory-biometric-bridge
cp .env.example .env
npm install
npm install node-zklib
npm run dev
```

Set `.env`:

```env
DEVICE_ID=FACTORY-ZK-01
DEVICE_IP=<factory-machine-ip>
DEVICE_TOKEN=factory_device_token
HRMS_API_URL=https://your-hrms-domain.com/api
```

### Office desktop setup

```bash
cd office-biometric-bridge
cp .env.example .env
npm install
npm install node-zklib
npm run dev
```

Set `.env`:

```env
DEVICE_ID=OFFICE-ZK-01
DEVICE_IP=<office-machine-ip>
DEVICE_TOKEN=office_device_token
HRMS_API_URL=https://your-hrms-domain.com/api
```

### Important

`DEVICE_ID` and `DEVICE_TOKEN` in each bridge must match the HRMS Biometric Device screen exactly.

The bridge has local retry cache. If internet or HRMS is down, punches remain pending and are retried automatically every 5 minutes.

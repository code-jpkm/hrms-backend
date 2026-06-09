const app = require('./app');
const connectDb = require('./config/db');
const env = require('./config/env');
const { startSchedulers } = require('./jobs/scheduler');

connectDb()
  .then(() => {
    app.listen(env.port, () => console.log(`HRMS API running on port ${env.port}`));
    startSchedulers();
  })
  .catch((error) => {
    console.error('Failed to start server', error);
    process.exit(1);
  });

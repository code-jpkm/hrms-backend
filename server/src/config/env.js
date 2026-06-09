const dotenv = require('dotenv');
dotenv.config();

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: process.env.PORT || 5001,
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/hrms_full_system',
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  publicApiUrl: process.env.PUBLIC_API_URL || process.env.API_PUBLIC_URL || 'http://localhost:5001',
  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT || 6379)
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'HRMS <no-reply@example.com>'
  },
  maytapi: {
    baseUrl: process.env.MAYTAPI_BASE_URL || 'https://api.maytapi.com/api',
    productId: process.env.MAYTAPI_PRODUCT_ID || '',
    phoneId: process.env.MAYTAPI_PHONE_ID || '',
    token: process.env.MAYTAPI_TOKEN || ''
  }
};

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const { AppError } = require('./errors');
const apiRoutes = require('./routes');

const app = express();
const publicDir = path.resolve(__dirname, '../public');
const uploadDir = path.resolve(__dirname, '../uploads');

app.disable('x-powered-by');
// The existing frontend uses inline event handlers; CSP is disabled while
// Helmet's other security headers remain enabled.
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
if (allowedOrigins.length) {
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new AppError(403, 'مبدأ درخواست اجازه دسترسی ندارد'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));
}

app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(uploadDir, { maxAge: '7d', fallthrough: false }));
app.use('/api', apiRoutes);
app.use(express.static(publicDir, { extensions: ['html'] }));

app.use((req, res, next) => next(new AppError(404, 'مسیر موردنظر پیدا نشد')));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  let status = error.status || 500;
  let message = error.message || 'خطای داخلی سرور';

  if (error.code === 'LIMIT_FILE_SIZE') {
    status = 400;
    message = 'حجم تصویر جلد نباید بیشتر از ۲ مگابایت باشد';
  } else if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
    status = 400;
    message = 'فقط یک فایل تصویر جلد قابل ارسال است';
  } else if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    status = 400;
    message = 'ساختار JSON ارسالی معتبر نیست';
  } else if (status >= 500) {
    message = 'خطای داخلی سرور؛ گزارش خطا را در ترمینال بررسی کنید';
    console.error(error);
  }

  res.status(status).json({ message });
});

module.exports = app;

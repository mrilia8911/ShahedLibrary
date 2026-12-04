require('dotenv').config();
const app = require('./src/app');
const db = require('./src/db');

const port = Number(process.env.PORT || 3000);
const jwtSecret = process.env.JWT_SECRET || '';
if (jwtSecret.length < 32) {
  console.error('JWT_SECRET باید در فایل .env حداقل ۳۲ نویسه و تصادفی باشد.');
  process.exit(1);
}

async function start() {
  try {
    await db.query('SELECT 1');
    const server = app.listen(port, () => {
      console.log(`Shahed Library is running at http://localhost:${port}`);
    });

    const shutdown = (signal) => {
      console.log(`${signal} received. Closing server...`);
      server.close(async () => {
        await db.end();
        process.exit(0);
      });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    console.error('اتصال به MySQL ناموفق بود. تنظیمات فایل .env و روشن بودن MySQL را بررسی کنید.');
    console.error(error.message);
    process.exit(1);
  }
}

start();

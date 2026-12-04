require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const dbName = process.env.DB_NAME || 'shahed_library';
if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
  throw new Error('DB_NAME فقط می‌تواند شامل حروف انگلیسی، عدد و زیرخط باشد.');
}

const connectionConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  charset: 'utf8mb4',
  timezone: 'Z',
};

async function main() {
  const adminConnection = await mysql.createConnection(connectionConfig);
  await adminConnection.query(
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await adminConnection.end();

  const connection = await mysql.createConnection({ ...connectionConfig, database: dbName });
  try {
    await connection.query("SET time_zone = '+00:00'");
    const schema = fs.readFileSync(path.resolve(__dirname, '../db/schema.sql'), 'utf8');
    const statements = schema.split(';').map((statement) => statement.trim()).filter(Boolean);
    for (const statement of statements) await connection.query(statement);

    const studentPassword = process.env.SEED_STUDENT_PASSWORD || 'Student123!';
    const librarianPassword = process.env.SEED_LIBRARIAN_PASSWORD || 'Admin123!';
    if (studentPassword.length < 8 || librarianPassword.length < 8
      || Buffer.byteLength(studentPassword, 'utf8') > 72
      || Buffer.byteLength(librarianPassword, 'utf8') > 72) {
      throw new Error('رمز حساب‌های اولیه باید حداقل ۸ نویسه و حداکثر ۷۲ بایت باشد.');
    }

    const studentHash = await bcrypt.hash(studentPassword, 12);
    const librarianHash = await bcrypt.hash(librarianPassword, 12);
    const seedMembers = [
      ['سارا احمدی', '1001', studentHash, 'student', 'نهم'],
      ['علی محمدی', '1002', studentHash, 'student', 'هشتم'],
      ['مینا رضایی', '1003', studentHash, 'student', 'نهم'],
      ['خانم کریمی', 'admin', librarianHash, 'librarian', null],
    ];
    for (const member of seedMembers) {
      await connection.execute(
        `INSERT IGNORE INTO members (name, code, password_hash, role, grade, active)
         VALUES (?, ?, ?, ?, ?, 1)`,
        member
      );
    }

    const seedCategories = [
      ['داستانی', '📖'], ['ماجراجویی', '⛰️'], ['تاریخی', '🏰'],
      ['علمی', '🧪'], ['معمایی', '🔍'], ['فانتزی', '🪄'],
    ];
    for (const category of seedCategories) {
      await connection.execute('INSERT IGNORE INTO categories (name, icon) VALUES (?, ?)', category);
    }

    const [[bookCount]] = await connection.query('SELECT COUNT(*) AS count FROM books');
    if (Number(bookCount.count) === 0) {
      const seedBooks = [
        ['شازده کوچولو', 'آنتوان دو سنت اگزوپری', 'فانتزی', 4, 4.8],
        ['هفت گناه', 'آگاتا کریستی', 'معمایی', 2, 4.5],
        ['ملت عشق', 'الیف شافاک', 'داستانی', 3, 4.6],
        ['جزیره‌ی گنج', 'رابرت لوئیس استیونسون', 'ماجراجویی', 3, 4.3],
        ['سفر به مرکز زمین', 'ژول ورن', 'علمی', 2, 4.4],
        ['کیمیاگر', 'پائولو کوئیلو', 'داستانی', 3, 4.5],
      ];
      for (const [title, author, categoryName, copies, rating] of seedBooks) {
        const [[category]] = await connection.execute('SELECT id FROM categories WHERE name = ? LIMIT 1', [categoryName]);
        await connection.execute(
          'INSERT INTO books (title, author, category_id, copies, rating) VALUES (?, ?, ?, ?, ?)',
          [title, author, category.id, copies, rating]
        );
      }
    }

    console.log(`Database '${dbName}' آماده شد.`);
    console.log('حساب آزمایشی دانش‌آموز: کد 1001 | رمز: مقدار SEED_STUDENT_PASSWORD در .env');
    console.log('حساب آزمایشی کتابدار: کد admin | رمز: مقدار SEED_LIBRARIAN_PASSWORD در .env');
    console.log('اجرای دوباره این دستور، رمز حساب‌های موجود را بازنویسی نمی‌کند.');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('ساخت دیتابیس ناموفق بود:', error.message);
  process.exitCode = 1;
});

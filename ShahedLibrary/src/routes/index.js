const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const db = require('../db');
const { AppError } = require('../errors');
const { requireAuth, requireRole } = require('../middleware');
const authRoutes = require('./auth.routes');

const router = express.Router();
const uploadDir = path.resolve(__dirname, '../../uploads');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype)) {
      return callback(new AppError(400, 'فرمت تصویر جلد باید JPG، PNG یا WebP باشد'));
    }
    callback(null, true);
  },
});

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};
const text = (value) => String(value ?? '').trim();
const positiveInt = (value, label, max = 1000000) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > max) {
    throw new AppError(400, `${label} معتبر نیست`);
  }
  return number;
};
const optionalGrade = (value) => {
  const grade = text(value);
  if (grade.length > 50) throw new AppError(400, 'طول پایه بیش از حد مجاز است');
  return grade || null;
};
const publicUser = (row) => ({
  id: Number(row.id),
  name: row.name,
  code: row.code,
  role: row.role,
  grade: row.grade || '',
  active: Boolean(row.active),
});
const coverUrl = (fileName) => fileName ? `/uploads/${encodeURIComponent(fileName)}` : null;

function validateBookInput(body) {
  const title = text(body.title);
  const author = text(body.author);
  if (!title || title.length > 200) throw new AppError(400, 'عنوان کتاب را به‌درستی وارد کنید');
  if (!author || author.length > 160) throw new AppError(400, 'نام نویسنده را به‌درستی وارد کنید');
  return {
    title,
    author,
    categoryId: positiveInt(body.categoryId, 'دسته‌بندی'),
    copies: positiveInt(body.copies, 'تعداد نسخه', 100000),
  };
}

function detectImage(file) {
  if (!file) return null;
  const b = file.buffer;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  throw new AppError(400, 'محتوای فایل تصویر معتبر نیست');
}

async function storeCover(file) {
  if (!file) return null;
  const extension = detectImage(file);
  await fs.mkdir(uploadDir, { recursive: true });
  const name = `${randomUUID()}.${extension}`;
  await fs.writeFile(path.join(uploadDir, name), file.buffer, { flag: 'wx' });
  return name;
}

async function removeCover(fileName) {
  if (!fileName) return;
  const safeName = path.basename(fileName);
  try { await fs.unlink(path.join(uploadDir, safeName)); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function categoryExists(categoryId, connection = db) {
  const [rows] = await connection.execute('SELECT id FROM categories WHERE id = ? LIMIT 1', [categoryId]);
  if (!rows.length) throw new AppError(400, 'دسته‌بندی انتخاب‌شده وجود ندارد');
}

router.get('/health', asyncRoute(async (req, res) => {
  await db.query('SELECT 1');
  res.json({ status: 'ok', database: 'connected' });
}));

router.use('/auth', authRoutes);
router.use(requireAuth);

// Categories
router.get('/categories', asyncRoute(async (req, res) => {
  const [rows] = await db.execute('SELECT id, name, icon FROM categories ORDER BY name ASC');
  res.json(rows.map((row) => ({ ...row, id: Number(row.id) })));
}));

router.post('/categories', requireRole('librarian'), asyncRoute(async (req, res) => {
  const name = text(req.body.name);
  const icon = text(req.body.icon) || '📕';
  if (!name || name.length > 100) throw new AppError(400, 'نام دسته‌بندی را به‌درستی وارد کنید');
  if ([...icon].length > 16) throw new AppError(400, 'نماد دسته‌بندی بیش از حد طولانی است');
  try {
    const [result] = await db.execute('INSERT INTO categories (name, icon) VALUES (?, ?)', [name, icon]);
    res.status(201).json({ ok: 1, id: Number(result.insertId) });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new AppError(409, 'این دسته‌بندی قبلاً ثبت شده است');
    throw error;
  }
}));

router.delete('/categories/:id', requireRole('librarian'), asyncRoute(async (req, res) => {
  const id = positiveInt(req.params.id, 'شناسه دسته‌بندی');
  const [rows] = await db.execute('SELECT id FROM categories WHERE id = ? LIMIT 1', [id]);
  if (!rows.length) throw new AppError(404, 'دسته‌بندی پیدا نشد');
  const [books] = await db.execute('SELECT COUNT(*) AS count FROM books WHERE category_id = ?', [id]);
  if (Number(books[0].count) > 0) throw new AppError(409, 'این دسته کتاب دارد و قابل حذف نیست');
  await db.execute('DELETE FROM categories WHERE id = ?', [id]);
  res.json({ ok: 1 });
}));

// Books
router.get('/books', asyncRoute(async (req, res) => {
  const conditions = ['b.deleted_at IS NULL'];
  const values = [];
  const q = text(req.query.q);
  if (q) {
    conditions.push('(b.title LIKE ? OR b.author LIKE ?)');
    const term = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    values.push(term, term);
  }
  if (req.query.category) {
    conditions.push('b.category_id = ?');
    values.push(positiveInt(req.query.category, 'دسته‌بندی'));
  }

  const [rows] = await db.execute(
    `SELECT b.id, b.title, b.author, b.category_id AS categoryId,
            c.name AS categoryName, b.copies, b.rating, b.cover_path AS coverPath,
            b.created_at AS createdAt,
            COUNT(l.id) AS loanCount,
            COALESCE(SUM(CASE WHEN l.status = 'active' THEN 1 ELSE 0 END), 0) AS activeLoans
     FROM books b
     INNER JOIN categories c ON c.id = b.category_id
     LEFT JOIN loans l ON l.book_id = b.id
     WHERE ${conditions.join(' AND ')}
     GROUP BY b.id, c.name
     ORDER BY b.created_at DESC, b.id DESC`,
    values
  );
  res.json(rows.map((row) => {
    const copies = Number(row.copies);
    return {
      id: Number(row.id),
      title: row.title,
      author: row.author,
      categoryId: Number(row.categoryId),
      categoryName: row.categoryName,
      copies,
      available: Math.max(0, copies - Number(row.activeLoans)),
      rating: Number(row.rating),
      loanCount: Number(row.loanCount),
      cover: coverUrl(row.coverPath),
      createdAt: row.createdAt,
    };
  }));
}));

router.post('/books', requireRole('librarian'), upload.single('cover'), asyncRoute(async (req, res) => {
  const data = validateBookInput(req.body);
  await categoryExists(data.categoryId);
  const coverName = await storeCover(req.file);
  try {
    const [result] = await db.execute(
      `INSERT INTO books (title, author, category_id, copies, cover_path)
       VALUES (?, ?, ?, ?, ?)`,
      [data.title, data.author, data.categoryId, data.copies, coverName]
    );
    res.status(201).json({ ok: 1, id: Number(result.insertId) });
  } catch (error) {
    await removeCover(coverName).catch(() => {});
    throw error;
  }
}));

router.put('/books/:id', requireRole('librarian'), upload.single('cover'), asyncRoute(async (req, res) => {
  const id = positiveInt(req.params.id, 'شناسه کتاب');
  const data = validateBookInput(req.body);
  await categoryExists(data.categoryId);
  const newCover = await storeCover(req.file);
  const connection = await db.getConnection();
  let oldCover = null;
  try {
    await connection.beginTransaction();
    const [books] = await connection.execute(
      'SELECT id, cover_path FROM books WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
      [id]
    );
    if (!books.length) throw new AppError(404, 'کتاب پیدا نشد');
    oldCover = books[0].cover_path;

    const [activeRows] = await connection.execute(
      "SELECT COUNT(*) AS count FROM loans WHERE book_id = ? AND status = 'active'",
      [id]
    );
    if (data.copies < Number(activeRows[0].count)) {
      throw new AppError(409, 'تعداد نسخه کمتر از امانت‌های فعال است');
    }

    await connection.execute(
      `UPDATE books SET title = ?, author = ?, category_id = ?, copies = ?,
       cover_path = COALESCE(?, cover_path) WHERE id = ?`,
      [data.title, data.author, data.categoryId, data.copies, newCover, id]
    );
    await connection.commit();
    if (newCover && oldCover) await removeCover(oldCover).catch(() => {});
    res.json({ ok: 1 });
  } catch (error) {
    await connection.rollback();
    await removeCover(newCover).catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}));

router.delete('/books/:id', requireRole('librarian'), asyncRoute(async (req, res) => {
  const id = positiveInt(req.params.id, 'شناسه کتاب');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [books] = await connection.execute(
      'SELECT id FROM books WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
      [id]
    );
    if (!books.length) throw new AppError(404, 'کتاب پیدا نشد');
    const [loans] = await connection.execute(
      "SELECT COUNT(*) AS count FROM loans WHERE book_id = ? AND status IN ('pending', 'active')",
      [id]
    );
    if (Number(loans[0].count) > 0) {
      throw new AppError(409, 'این کتاب درخواست یا امانت باز دارد و فعلاً قابل حذف نیست');
    }
    await connection.execute('UPDATE books SET deleted_at = UTC_TIMESTAMP() WHERE id = ?', [id]);
    await connection.commit();
    res.json({ ok: 1 });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

// Loans
router.get('/loans', asyncRoute(async (req, res) => {
  const conditions = [];
  const values = [];
  if (req.user.role === 'student') {
    conditions.push('l.student_id = ?');
    values.push(req.user.id);
  } else if (req.query.mine === '1') {
    conditions.push('l.student_id = ?');
    values.push(req.user.id);
  }

  if (req.query.status) {
    const statuses = [...new Set(String(req.query.status).split(',').map((x) => x.trim()).filter(Boolean))];
    const valid = ['pending', 'active', 'rejected', 'returned', 'cancelled'];
    if (!statuses.length || statuses.some((status) => !valid.includes(status))) {
      throw new AppError(400, 'فیلتر وضعیت امانت معتبر نیست');
    }
    conditions.push(`l.status IN (${statuses.map(() => '?').join(',')})`);
    values.push(...statuses);
  }

  const [rows] = await db.execute(
    `SELECT l.id, l.book_id AS bookId, b.title AS bookTitle, b.cover_path AS coverPath,
            l.student_id AS studentId, m.name AS studentName, l.status,
            l.created_at AS createdAt, l.due_at AS dueAt, l.returned_at AS returnedAt,
            l.reason
     FROM loans l
     INNER JOIN books b ON b.id = l.book_id
     INNER JOIN members m ON m.id = l.student_id
     ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
     ORDER BY l.created_at DESC, l.id DESC`,
    values
  );
  res.json(rows.map((row) => ({
    id: Number(row.id),
    bookId: Number(row.bookId),
    bookTitle: row.bookTitle,
    cover: coverUrl(row.coverPath),
    studentId: Number(row.studentId),
    studentName: row.studentName,
    status: row.status,
    createdAt: row.createdAt,
    dueAt: row.dueAt,
    returnedAt: row.returnedAt,
    reason: row.reason,
  })));
}));

router.post('/loans', requireRole('student'), asyncRoute(async (req, res) => {
  const bookId = positiveInt(req.body.bookId, 'شناسه کتاب');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    // Lock the student's row so two simultaneous requests cannot bypass the 3-loan limit.
    const [students] = await connection.execute(
      'SELECT id FROM members WHERE id = ? AND active = 1 FOR UPDATE',
      [req.user.id]
    );
    if (!students.length) throw new AppError(401, 'حساب کاربری فعال نیست');

    const [books] = await connection.execute(
      'SELECT id, copies FROM books WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
      [bookId]
    );
    if (!books.length) throw new AppError(404, 'کتاب پیدا نشد');

    const [mine] = await connection.execute(
      "SELECT COUNT(*) AS count FROM loans WHERE student_id = ? AND status IN ('pending', 'active')",
      [req.user.id]
    );
    if (Number(mine[0].count) >= 3) throw new AppError(409, 'حداکثر ۳ کتاب هم‌زمان قابل درخواست است');

    const [duplicate] = await connection.execute(
      "SELECT id FROM loans WHERE student_id = ? AND book_id = ? AND status IN ('pending', 'active') LIMIT 1",
      [req.user.id, bookId]
    );
    if (duplicate.length) throw new AppError(409, 'این کتاب را قبلاً درخواست کرده‌ای');

    const [active] = await connection.execute(
      "SELECT COUNT(*) AS count FROM loans WHERE book_id = ? AND status = 'active'",
      [bookId]
    );
    if (Number(books[0].copies) - Number(active[0].count) < 1) {
      throw new AppError(409, 'این کتاب فعلاً موجود نیست');
    }

    const [result] = await connection.execute(
      "INSERT INTO loans (book_id, student_id, status) VALUES (?, ?, 'pending')",
      [bookId, req.user.id]
    );
    await connection.commit();
    res.status(201).json({ ok: 1, id: Number(result.insertId) });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

router.patch('/loans/:id', asyncRoute(async (req, res) => {
  const id = positiveInt(req.params.id, 'شناسه امانت');
  const action = text(req.body.action);
  const reason = text(req.body.reason);
  if (!['approve', 'reject', 'return', 'cancel'].includes(action)) {
    throw new AppError(400, 'عملیات امانت معتبر نیست');
  }
  if (reason.length > 500) throw new AppError(400, 'دلیل بیش از حد طولانی است');
  if (action === 'cancel') {
    if (req.user.role !== 'student') throw new AppError(403, 'فقط دانش‌آموز می‌تواند درخواست خودش را لغو کند');
  } else if (req.user.role !== 'librarian') {
    throw new AppError(403, 'فقط کتابدار می‌تواند وضعیت امانت را تغییر دهد');
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [loans] = await connection.execute(
      'SELECT id, book_id, student_id, status FROM loans WHERE id = ? FOR UPDATE',
      [id]
    );
    const loan = loans[0];
    if (!loan) throw new AppError(404, 'درخواست امانت پیدا نشد');
    if (action === 'cancel' && Number(loan.student_id) !== req.user.id) {
      throw new AppError(403, 'شما فقط می‌توانید درخواست خودتان را لغو کنید');
    }

    if (action === 'approve') {
      if (loan.status !== 'pending') throw new AppError(409, 'فقط درخواست در انتظار تأیید قابل تأیید است');
      const [books] = await connection.execute(
        'SELECT id, copies FROM books WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
        [loan.book_id]
      );
      if (!books.length) throw new AppError(409, 'این کتاب دیگر در فهرست کتابخانه موجود نیست');
      const [active] = await connection.execute(
        "SELECT COUNT(*) AS count FROM loans WHERE book_id = ? AND status = 'active'",
        [loan.book_id]
      );
      if (Number(books[0].copies) - Number(active[0].count) < 1) {
        throw new AppError(409, 'نسخه‌ی آزاد وجود ندارد');
      }
      const loanDays = Math.min(365, Math.max(1, Number.parseInt(process.env.LOAN_DAYS || '14', 10) || 14));
      await connection.execute(
        `UPDATE loans SET status = 'active', due_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${loanDays} DAY), reason = NULL WHERE id = ?`,
        [id]
      );
    } else if (action === 'reject') {
      if (loan.status !== 'pending') throw new AppError(409, 'فقط درخواست در انتظار قابل رد است');
      await connection.execute(
        "UPDATE loans SET status = 'rejected', reason = ? WHERE id = ?",
        [reason || null, id]
      );
    } else if (action === 'return') {
      if (loan.status !== 'active') throw new AppError(409, 'فقط امانت فعال قابل بازگشت است');
      await connection.execute(
        "UPDATE loans SET status = 'returned', returned_at = UTC_TIMESTAMP() WHERE id = ?",
        [id]
      );
    } else {
      if (loan.status !== 'pending') throw new AppError(409, 'فقط درخواست در انتظار قابل لغو است');
      await connection.execute("UPDATE loans SET status = 'cancelled' WHERE id = ?", [id]);
    }

    await connection.commit();
    res.json({ ok: 1 });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

// Members (librarian only)
router.get('/members', requireRole('librarian'), asyncRoute(async (req, res) => {
  const [rows] = await db.execute(
    'SELECT id, name, code, role, grade, active FROM members ORDER BY role ASC, name ASC'
  );
  res.json(rows.map(publicUser));
}));

router.post('/members', requireRole('librarian'), asyncRoute(async (req, res) => {
  const name = text(req.body.name);
  const code = text(req.body.code);
  const password = String(req.body.password || '');
  const grade = optionalGrade(req.body.grade);
  const role = text(req.body.role || 'student');
  if (!name || name.length > 120) throw new AppError(400, 'نام و نام خانوادگی را به‌درستی وارد کنید');
  if (!code || code.length > 50) throw new AppError(400, 'کد عضویت را به‌درستی وارد کنید');
  if (role !== 'student') throw new AppError(400, 'از این بخش فقط می‌توان حساب دانش‌آموز ساخت');
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new AppError(400, 'رمز عبور باید حداقل ۸ نویسه و حداکثر ۷۲ بایت باشد');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const [result] = await db.execute(
      `INSERT INTO members (name, code, password_hash, role, grade, active)
       VALUES (?, ?, ?, 'student', ?, 1)`,
      [name, code, passwordHash, grade]
    );
    res.status(201).json({ ok: 1, id: Number(result.insertId) });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new AppError(409, 'این کد عضویت قبلاً ثبت شده');
    throw error;
  }
}));

router.patch('/members/:id', requireRole('librarian'), asyncRoute(async (req, res) => {
  const id = positiveInt(req.params.id, 'شناسه عضو');
  if (typeof req.body.active !== 'boolean') throw new AppError(400, 'وضعیت فعال بودن باید مشخص شود');
  const [result] = await db.execute(
    "UPDATE members SET active = ? WHERE id = ? AND role = 'student'",
    [req.body.active ? 1 : 0, id]
  );
  if (!result.affectedRows) throw new AppError(404, 'دانش‌آموز پیدا نشد');
  res.json({ ok: 1 });
}));

// Dashboard statistics
router.get('/stats', requireRole('librarian'), asyncRoute(async (req, res) => {
  const [[bookStats]] = await db.execute(
    'SELECT COUNT(*) AS books, COALESCE(SUM(copies), 0) AS copies FROM books WHERE deleted_at IS NULL'
  );
  const [[loanStats]] = await db.execute(
    `SELECT
       COALESCE(SUM(status = 'active'), 0) AS active,
       COALESCE(SUM(status = 'pending'), 0) AS pending,
       COALESCE(SUM(status = 'active' AND due_at < UTC_TIMESTAMP()), 0) AS overdue
     FROM loans`
  );
  const [[memberStats]] = await db.execute(
    "SELECT COUNT(*) AS members FROM members WHERE role = 'student'"
  );
  res.json({
    books: Number(bookStats.books),
    copies: Number(bookStats.copies),
    active: Number(loanStats.active),
    pending: Number(loanStats.pending),
    overdue: Number(loanStats.overdue),
    members: Number(memberStats.members),
  });
}));

module.exports = router;

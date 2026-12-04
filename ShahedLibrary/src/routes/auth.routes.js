const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { AppError } = require('../errors');

const router = express.Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'تعداد تلاش‌های ورود بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید' },
});

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const code = String(req.body.code || '').trim();
    const password = String(req.body.password || '');
    const role = String(req.body.role || '');

    if (!code || !password || !['student', 'librarian'].includes(role)) {
      throw new AppError(400, 'کد، رمز عبور و نوع حساب را وارد کنید');
    }

    const [rows] = await db.execute(
      `SELECT id, name, code, password_hash, role, grade, active
       FROM members WHERE code = ? AND role = ? LIMIT 1`,
      [code, role]
    );
    const member = rows[0];
    const passwordMatches = member
      ? await bcrypt.compare(password, member.password_hash)
      : false;

    if (!member || !member.active || !passwordMatches) {
      throw new AppError(401, 'کد یا رمز عبور نادرست است، یا حساب غیرفعال است');
    }

    const user = {
      id: Number(member.id),
      name: member.name,
      code: member.code,
      role: member.role,
      grade: member.grade,
    };
    const token = jwt.sign(
      { sub: String(member.id), role: member.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
    );

    res.json({ token, user });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

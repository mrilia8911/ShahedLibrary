const jwt = require('jsonwebtoken');
const db = require('./db');
const { AppError } = require('./errors');

async function requireAuth(req, res, next) {
  try {
    const header = req.get('authorization') || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) throw new AppError(401, 'برای ادامه ابتدا وارد حساب خود شوید');

    let payload;
    try {
      payload = jwt.verify(match[1], process.env.JWT_SECRET);
    } catch {
      throw new AppError(401, 'نشست شما معتبر نیست؛ دوباره وارد شوید');
    }

    const [rows] = await db.execute(
      `SELECT id, name, code, role, grade, active
       FROM members WHERE id = ? LIMIT 1`,
      [payload.sub]
    );
    const member = rows[0];
    if (!member || !member.active) {
      throw new AppError(401, 'حساب کاربری غیرفعال است یا وجود ندارد');
    }

    req.user = {
      id: Number(member.id),
      name: member.name,
      code: member.code,
      role: member.role,
      grade: member.grade,
    };
    next();
  } catch (error) {
    next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError(403, 'شما اجازه دسترسی به این بخش را ندارید'));
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };

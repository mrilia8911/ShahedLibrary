/*
 * Browser-only demo API for Shahed Library.
 * Data is stored in this browser's localStorage. No Node server or MySQL is used.
 * This is for local UI/workflow testing only, not for real users or deployment.
 */
const API = { base: '/api', token: null };
const DEMO_STORAGE_KEY = 'shahedLibraryDemoDataV1';

function demoSeed() {
  const now = new Date().toISOString();
  const categories = [
    { id: 1, name: 'داستانی', icon: '📖' },
    { id: 2, name: 'ماجراجویی', icon: '⛰️' },
    { id: 3, name: 'تاریخی', icon: '🏰' },
    { id: 4, name: 'علمی', icon: '🧪' },
    { id: 5, name: 'معمایی', icon: '🔍' },
    { id: 6, name: 'فانتزی', icon: '🪄' },
  ];
  const members = [
    { id: 1, name: 'سارا احمدی', code: '1001', password: 'Student123!', role: 'student', grade: 'نهم', active: true },
    { id: 2, name: 'علی محمدی', code: '1002', password: 'Student123!', role: 'student', grade: 'هشتم', active: true },
    { id: 3, name: 'مینا رضایی', code: '1003', password: 'Student123!', role: 'student', grade: 'نهم', active: true },
    { id: 4, name: 'خانم کریمی', code: 'admin', password: 'Admin123!', role: 'librarian', grade: '', active: true },
  ];
  const books = [
    { id: 1, title: 'شازده کوچولو', author: 'آنتوان دو سنت اگزوپری', categoryId: 6, categoryName: 'فانتزی', copies: 4, rating: 4.8, loanCount: 3, cover: null, createdAt: now, deleted: false },
    { id: 2, title: 'هفت گناه', author: 'آگاتا کریستی', categoryId: 5, categoryName: 'معمایی', copies: 2, rating: 4.5, loanCount: 5, cover: null, createdAt: now, deleted: false },
    { id: 3, title: 'ملت عشق', author: 'الیف شافاک', categoryId: 1, categoryName: 'داستانی', copies: 3, rating: 4.6, loanCount: 4, cover: null, createdAt: now, deleted: false },
    { id: 4, title: 'جزیره‌ی گنج', author: 'رابرت لوئیس استیونسون', categoryId: 2, categoryName: 'ماجراجویی', copies: 3, rating: 4.3, loanCount: 2, cover: null, createdAt: now, deleted: false },
    { id: 5, title: 'سفر به مرکز زمین', author: 'ژول ورن', categoryId: 4, categoryName: 'علمی', copies: 2, rating: 4.4, loanCount: 1, cover: null, createdAt: now, deleted: false },
    { id: 6, title: 'کیمیاگر', author: 'پائولو کوئیلو', categoryId: 1, categoryName: 'داستانی', copies: 3, rating: 4.5, loanCount: 6, cover: null, createdAt: now, deleted: false },
  ];
  return { categories, members, books, loans: [], nextIds: { category: 7, member: 5, book: 7, loan: 1 } };
}

function demoLoad() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (error) {
    console.warn('Demo storage could not be read; resetting demo data.', error);
  }
  const data = demoSeed();
  demoSave(data);
  return data;
}

function demoSave(data) {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    throw new Error('ذخیره اطلاعات آزمایشی در مرورگر ناموفق بود. فضای ذخیره‌سازی مرورگر را بررسی کنید.');
  }
}

function resetDemoData() {
  if (!confirm('تمام تغییرات آزمایشی این مرورگر پاک و اطلاعات نمونه دوباره ساخته شود؟')) return;
  localStorage.removeItem(DEMO_STORAGE_KEY);
  sessionStorage.removeItem('u');
  location.href = location.pathname;
}

function demoError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function demoCurrentUser(data) {
  if (!API.token) demoError('برای ادامه ابتدا وارد حساب کاربری شوید.', 401);
  const match = /^demo-(\d+)-([a-z]+)$/.exec(API.token);
  if (!match) demoError('نشست آزمایشی معتبر نیست؛ دوباره وارد شوید.', 401);
  const member = data.members.find((x) => x.id === Number(match[1]) && x.role === match[2] && x.active);
  if (!member) demoError('حساب کاربری فعال نیست؛ دوباره وارد شوید.', 401);
  return member;
}

function demoRequireRole(user, role) {
  if (user.role !== role) demoError('شما اجازه انجام این عملیات را ندارید.', 403);
}

function demoBookView(data, book) {
  const activeLoans = data.loans.filter((x) => x.bookId === book.id && x.status === 'active').length;
  return {
    id: book.id,
    title: book.title,
    author: book.author,
    categoryId: book.categoryId,
    categoryName: data.categories.find((x) => x.id === book.categoryId)?.name || book.categoryName || '',
    copies: book.copies,
    available: Math.max(0, book.copies - activeLoans),
    rating: book.rating || 0,
    loanCount: book.loanCount || data.loans.filter((x) => x.bookId === book.id).length,
    cover: book.cover || null,
    createdAt: book.createdAt,
  };
}

function demoLoanView(data, loan) {
  const book = data.books.find((x) => x.id === loan.bookId);
  const student = data.members.find((x) => x.id === loan.studentId);
  return {
    id: loan.id,
    bookId: loan.bookId,
    bookTitle: book?.title || 'کتاب حذف‌شده',
    cover: book?.cover || null,
    studentId: loan.studentId,
    studentName: student?.name || 'دانش‌آموز',
    status: loan.status,
    createdAt: loan.createdAt,
    dueAt: loan.dueAt || null,
    returnedAt: loan.returnedAt || null,
    reason: loan.reason || null,
  };
}

function demoFileToDataUrl(file) {
  if (!file || !file.size) return Promise.resolve(null);
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    demoError('فرمت تصویر جلد باید JPG، PNG یا WebP باشد');
  }
  if (file.size > 2 * 1024 * 1024) demoError('حجم تصویر جلد نباید بیشتر از ۲ مگابایت باشد');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('خواندن تصویر انتخاب‌شده ناموفق بود'));
    reader.readAsDataURL(file);
  });
}

async function api(method, path, body) {
  const data = demoLoad();
  const [rawPath, queryString = ''] = path.split('?');
  const pathname = rawPath.replace(/^\//, '');
  const query = new URLSearchParams(queryString);
  const verb = method.toUpperCase();

  // Demo sign-in is the only public endpoint.
  if (verb === 'POST' && pathname === 'auth/login') {
    const code = String(body?.code || '').trim();
    const password = String(body?.password || '');
    const role = String(body?.role || '');
    const member = data.members.find((x) => x.code === code && x.role === role);
    if (!member || !member.active || member.password !== password) {
      demoError('کد یا رمز عبور نادرست است، یا حساب غیرفعال است', 401);
    }
    const user = { id: member.id, name: member.name, code: member.code, role: member.role, grade: member.grade || '' };
    return { token: `demo-${member.id}-${member.role}`, user };
  }

  const user = demoCurrentUser(data);

  if (verb === 'GET' && pathname === 'categories') {
    return data.categories.slice().sort((a, b) => a.name.localeCompare(b.name, 'fa'));
  }

  if (verb === 'POST' && pathname === 'categories') {
    demoRequireRole(user, 'librarian');
    const name = String(body?.name || '').trim();
    const icon = String(body?.icon || '📕').trim();
    if (!name || name.length > 100) demoError('نام دسته‌بندی را به‌درستی وارد کنید');
    if (data.categories.some((x) => x.name === name)) demoError('این دسته‌بندی قبلاً ثبت شده است', 409);
    const id = data.nextIds.category++;
    data.categories.push({ id, name, icon });
    demoSave(data);
    return { ok: 1, id };
  }

  let match = /^categories\/(\d+)$/.exec(pathname);
  if (verb === 'DELETE' && match) {
    demoRequireRole(user, 'librarian');
    const id = Number(match[1]);
    if (data.books.some((x) => x.categoryId === id && !x.deleted)) demoError('این دسته کتاب دارد و قابل حذف نیست', 409);
    const before = data.categories.length;
    data.categories = data.categories.filter((x) => x.id !== id);
    if (data.categories.length === before) demoError('دسته‌بندی پیدا نشد', 404);
    demoSave(data);
    return { ok: 1 };
  }

  if (verb === 'GET' && pathname === 'books') {
    let books = data.books.filter((x) => !x.deleted);
    const q = String(query.get('q') || '').trim().toLocaleLowerCase('fa');
    const category = query.get('category');
    if (q) books = books.filter((x) => `${x.title} ${x.author}`.toLocaleLowerCase('fa').includes(q));
    if (category) books = books.filter((x) => x.categoryId === Number(category));
    return books.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id).map((x) => demoBookView(data, x));
  }

  if ((verb === 'POST' || verb === 'PUT') && (pathname === 'books' || /^books\/\d+$/.test(pathname))) {
    demoRequireRole(user, 'librarian');
    const isEdit = verb === 'PUT';
    const id = isEdit ? Number(pathname.split('/')[1]) : null;
    const getValue = (key) => body instanceof FormData ? body.get(key) : body?.[key];
    const title = String(getValue('title') || '').trim();
    const author = String(getValue('author') || '').trim();
    const categoryId = Number(getValue('categoryId'));
    const copies = Number(getValue('copies'));
    if (!title || title.length > 200) demoError('عنوان کتاب را به‌درستی وارد کنید');
    if (!author || author.length > 160) demoError('نام نویسنده را به‌درستی وارد کنید');
    if (!Number.isSafeInteger(categoryId) || !data.categories.some((x) => x.id === categoryId)) demoError('دسته‌بندی انتخاب‌شده وجود ندارد');
    if (!Number.isSafeInteger(copies) || copies < 1 || copies > 100000) demoError('تعداد نسخه معتبر نیست');
    const book = isEdit ? data.books.find((x) => x.id === id && !x.deleted) : null;
    if (isEdit && !book) demoError('کتاب پیدا نشد', 404);
    if (isEdit && copies < data.loans.filter((x) => x.bookId === id && x.status === 'active').length) demoError('تعداد نسخه کمتر از امانت‌های فعال است', 409);
    const file = body instanceof FormData ? body.get('cover') : null;
    const cover = file && file.size ? await demoFileToDataUrl(file) : (book?.cover || null);
    const categoryName = data.categories.find((x) => x.id === categoryId).name;
    if (book) Object.assign(book, { title, author, categoryId, categoryName, copies, cover });
    else {
      const newId = data.nextIds.book++;
      data.books.push({ id: newId, title, author, categoryId, categoryName, copies, rating: 0, loanCount: 0, cover, createdAt: new Date().toISOString(), deleted: false });
    }
    demoSave(data);
    return { ok: 1, id: book?.id || data.nextIds.book - 1 };
  }

  match = /^books\/(\d+)$/.exec(pathname);
  if (verb === 'DELETE' && match) {
    demoRequireRole(user, 'librarian');
    const id = Number(match[1]);
    const book = data.books.find((x) => x.id === id && !x.deleted);
    if (!book) demoError('کتاب پیدا نشد', 404);
    if (data.loans.some((x) => x.bookId === id && ['pending', 'active'].includes(x.status))) demoError('این کتاب درخواست یا امانت باز دارد و فعلاً قابل حذف نیست', 409);
    book.deleted = true;
    demoSave(data);
    return { ok: 1 };
  }

  if (verb === 'GET' && pathname === 'loans') {
    let loans = data.loans.slice();
    if (user.role === 'student' || query.get('mine') === '1') loans = loans.filter((x) => x.studentId === user.id);
    const status = query.get('status');
    if (status) {
      const allowed = status.split(',').filter(Boolean);
      loans = loans.filter((x) => allowed.includes(x.status));
    }
    loans.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
    return loans.map((x) => demoLoanView(data, x));
  }

  if (verb === 'POST' && pathname === 'loans') {
    demoRequireRole(user, 'student');
    const bookId = Number(body?.bookId);
    const book = data.books.find((x) => x.id === bookId && !x.deleted);
    if (!book) demoError('کتاب پیدا نشد', 404);
    const openMine = data.loans.filter((x) => x.studentId === user.id && ['pending', 'active'].includes(x.status));
    if (openMine.length >= 3) demoError('حداکثر ۳ کتاب هم‌زمان قابل درخواست است', 409);
    if (openMine.some((x) => x.bookId === bookId)) demoError('این کتاب را قبلاً درخواست کرده‌ای', 409);
    const activeCount = data.loans.filter((x) => x.bookId === bookId && x.status === 'active').length;
    if (book.copies - activeCount < 1) demoError('این کتاب فعلاً موجود نیست', 409);
    const id = data.nextIds.loan++;
    data.loans.push({ id, bookId, studentId: user.id, status: 'pending', createdAt: new Date().toISOString(), dueAt: null, returnedAt: null, reason: null });
    book.loanCount = (book.loanCount || 0) + 1;
    demoSave(data);
    return { ok: 1, id };
  }

  match = /^loans\/(\d+)$/.exec(pathname);
  if (verb === 'PATCH' && match) {
    const id = Number(match[1]);
    const loan = data.loans.find((x) => x.id === id);
    if (!loan) demoError('درخواست امانت پیدا نشد', 404);
    const action = String(body?.action || '');
    const reason = String(body?.reason || '').trim();
    if (action === 'cancel') {
      demoRequireRole(user, 'student');
      if (loan.studentId !== user.id) demoError('شما فقط می‌توانید درخواست خودتان را لغو کنید', 403);
      if (loan.status !== 'pending') demoError('فقط درخواست در انتظار قابل لغو است', 409);
      loan.status = 'cancelled';
    } else {
      demoRequireRole(user, 'librarian');
      if (action === 'approve') {
        if (loan.status !== 'pending') demoError('فقط درخواست در انتظار تأیید قابل تأیید است', 409);
        const book = data.books.find((x) => x.id === loan.bookId && !x.deleted);
        if (!book) demoError('این کتاب دیگر در فهرست کتابخانه موجود نیست', 409);
        const activeCount = data.loans.filter((x) => x.bookId === loan.bookId && x.status === 'active').length;
        if (book.copies - activeCount < 1) demoError('نسخه آزاد وجود ندارد', 409);
        loan.status = 'active';
        loan.dueAt = new Date(Date.now() + 14 * 86400000).toISOString();
        loan.reason = null;
      } else if (action === 'reject') {
        if (loan.status !== 'pending') demoError('فقط درخواست در انتظار قابل رد است', 409);
        if (reason.length > 500) demoError('دلیل بیش از حد طولانی است');
        loan.status = 'rejected';
        loan.reason = reason || null;
      } else if (action === 'return') {
        if (loan.status !== 'active') demoError('فقط امانت فعال قابل بازگشت است', 409);
        loan.status = 'returned';
        loan.returnedAt = new Date().toISOString();
      } else demoError('عملیات امانت معتبر نیست');
    }
    demoSave(data);
    return { ok: 1 };
  }

  if (verb === 'GET' && pathname === 'members') {
    demoRequireRole(user, 'librarian');
    return data.members.map(({ id, name, code, role, grade, active }) => ({ id, name, code, role, grade, active }));
  }

  if (verb === 'POST' && pathname === 'members') {
    demoRequireRole(user, 'librarian');
    const name = String(body?.name || '').trim();
    const code = String(body?.code || '').trim();
    const password = String(body?.password || '');
    const grade = String(body?.grade || '').trim();
    if (!name || name.length > 120) demoError('نام و نام خانوادگی را به‌درستی وارد کنید');
    if (!code || code.length > 50) demoError('کد عضویت را به‌درستی وارد کنید');
    if (data.members.some((x) => x.code === code)) demoError('این کد عضویت قبلاً ثبت شده', 409);
    if (password.length < 8) demoError('رمز عبور باید حداقل ۸ نویسه باشد');
    const id = data.nextIds.member++;
    data.members.push({ id, name, code, password, role: 'student', grade, active: true });
    demoSave(data);
    return { ok: 1, id };
  }

  match = /^members\/(\d+)$/.exec(pathname);
  if (verb === 'PATCH' && match) {
    demoRequireRole(user, 'librarian');
    const member = data.members.find((x) => x.id === Number(match[1]) && x.role === 'student');
    if (!member) demoError('دانش‌آموز پیدا نشد', 404);
    if (typeof body?.active !== 'boolean') demoError('وضعیت فعال بودن باید مشخص شود');
    member.active = body.active;
    demoSave(data);
    return { ok: 1 };
  }

  if (verb === 'GET' && pathname === 'stats') {
    demoRequireRole(user, 'librarian');
    const books = data.books.filter((x) => !x.deleted);
    const active = data.loans.filter((x) => x.status === 'active');
    const pending = data.loans.filter((x) => x.status === 'pending');
    return {
      books: books.length,
      copies: books.reduce((total, x) => total + x.copies, 0),
      active: active.length,
      pending: pending.length,
      overdue: active.filter((x) => x.dueAt && new Date(x.dueAt) < new Date()).length,
      members: data.members.filter((x) => x.role === 'student').length,
    };
  }

  demoError('مسیر آزمایشی شناخته نشد: ' + verb + ' /' + pathname, 404);
}

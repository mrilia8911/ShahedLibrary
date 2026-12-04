/* All browser/server communication goes through this helper. */
const API = {
  base: '/api',
  token: null,
};

async function api(method, path, body) {
  const headers = {};
  if (API.token) headers.Authorization = 'Bearer ' + API.token;

  const options = { method, headers };
  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(API.base + path, options);
  } catch {
    throw new Error('ارتباط با سرور برقرار نشد. اتصال و روشن بودن سرور را بررسی کنید.');
  }

  const payload = response.status === 204
    ? {}
    : await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') {
      API.token = null;
      try { sessionStorage.removeItem('u'); } catch {}
    }
    const error = new Error(payload.message || 'خطا در ارتباط با سرور');
    error.status = response.status;
    throw error;
  }

  return payload;
}

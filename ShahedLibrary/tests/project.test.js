const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('production frontend uses the real API and does not load the browser mock', () => {
  const html = read('public/index.html');
  const api = read('public/js/api.js');
  assert.match(html, /js\/api\.js/);
  assert.match(html, /js\/app\.js/);
  assert.doesNotMatch(html, /mock\.js/);
  assert.doesNotMatch(api, /mock/);
  assert.match(api, /fetch\(API\.base \+ path, options\)/);
});

test('frontend member form collects a password for newly created student accounts', () => {
  const app = read('public/js/app.js');
  assert.match(app, /name="password" type="password" minlength="8" required/);
  assert.match(app, /password:\s*f\.password\.value/);
});

test('database schema contains the entities and loan states required by the README contract', () => {
  const schema = read('db/schema.sql');
  for (const table of ['members', 'categories', 'books', 'loans']) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\s*\\(`));
  }
  for (const state of ['pending', 'active', 'rejected', 'returned', 'cancelled']) {
    assert.ok(schema.includes(`'${state}'`), `missing loan status ${state}`);
  }
});

test('API routes cover the front-end resource groups', () => {
  const routes = read('src/routes/index.js');
  for (const group of ['/categories', '/books', '/loans', '/members', '/stats']) {
    assert.ok(routes.includes(`'${group}'`) || routes.includes(`"${group}"`), `missing route group ${group}`);
  }
  assert.match(routes, /حداکثر ۳ کتاب هم‌زمان/);
});

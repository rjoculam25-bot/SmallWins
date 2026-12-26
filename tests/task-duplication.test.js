const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('task creation contains a database duplicate guard', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'routes', 'tasks.js'), 'utf8');
  assert.match(source, /WHERE NOT EXISTS/);
  assert.match(source, /AND scheduled_time IS NOT DISTINCT FROM \$7::time/);
});

test('task form disables repeated submissions while creating', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'pages', 'tasks.js'), 'utf8');
  assert.match(source, /form\.dataset\.submitting === '1'/);
  assert.match(source, /submitButton\.disabled = true/);
});

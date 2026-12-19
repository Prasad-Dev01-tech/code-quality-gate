const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { scanProject } = require('../scan');

let temporaryDirectory;
after(async () => { if (temporaryDirectory) await fs.rm(temporaryDirectory, { recursive: true, force: true }); });

test('finds project checks and secret hygiene signals without printing secret values', async () => {
  temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'quality-gate-'));
  await fs.writeFile(path.join(temporaryDirectory, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  await fs.writeFile(path.join(temporaryDirectory, '.gitignore'), '.env\nnode_modules/\n');
  await fs.writeFile(path.join(temporaryDirectory, 'app.js'), 'const api_key = "very-secret-value-123";\nconsole.log("debug");\n');
  const result = await scanProject(temporaryDirectory);
  assert.equal(result.filesScanned, 1);
  assert.ok(result.findings.some((item) => item.level === 'pass' && item.message.includes('Test script')));
  assert.ok(result.findings.some((item) => item.level === 'pass' && item.message.includes('.env')));
  assert.ok(result.findings.some((item) => item.level === 'warning' && item.message.includes('credential')));
  assert.ok(!JSON.stringify(result).includes('very-secret-value-123'));
});

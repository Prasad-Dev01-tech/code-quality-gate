const fs = require('node:fs/promises');
const path = require('node:path');

const ignoredDirectories = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.next']);
const sourceExtensions = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx']);
const secretPattern = /(?:api[_-]?key|secret|password|access[_-]?token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i;

async function walk(directory) {
  const found = [];
  let entries;
  try { entries = await fs.readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return found; throw error; }

  for (const entry of entries) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await walk(fullPath));
    else if (sourceExtensions.has(path.extname(entry.name).toLowerCase())) found.push(fullPath);
  }
  return found;
}

async function scanProject(projectPath) {
  const root = path.resolve(projectPath);
  const findings = [];
  const packagePath = path.join(root, 'package.json');
  let manifest;

  try { manifest = JSON.parse(await fs.readFile(packagePath, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') findings.push({ level: 'info', file: 'package.json', message: 'No Node package manifest found.' });
    else findings.push({ level: 'error', file: 'package.json', message: 'Could not parse package.json as JSON.' });
  }

  if (manifest) {
    const scripts = manifest.scripts || {};
    if (scripts.test) findings.push({ level: 'pass', file: 'package.json', message: `Test script found: ${scripts.test}` });
    else findings.push({ level: 'warning', file: 'package.json', message: 'No test script is defined.' });
    if (scripts.lint) findings.push({ level: 'pass', file: 'package.json', message: `Lint script found: ${scripts.lint}` });
    else findings.push({ level: 'warning', file: 'package.json', message: 'No lint script is defined.' });
  }

  let gitignore = '';
  try { gitignore = await fs.readFile(path.join(root, '.gitignore'), 'utf8'); }
  catch { findings.push({ level: 'warning', file: '.gitignore', message: 'No .gitignore found; local secrets and generated files may be committed by mistake.' }); }
  const envIgnored = gitignore.split(/\r?\n/).some((line) => line.trim() === '.env' || line.trim() === '.env*');
  if (envIgnored) findings.push({ level: 'pass', file: '.gitignore', message: '.env is listed as ignored.' });
  else findings.push({ level: 'warning', file: '.gitignore', message: '.env is not listed as ignored.' });

  let envFiles = [];
  try { envFiles = (await fs.readdir(root)).filter((name) => name === '.env' || name.startsWith('.env.')); }
  catch { /* The directory error is reported by the caller. */ }
  if (envFiles.length && !envIgnored) findings.push({ level: 'warning', file: envFiles.join(', '), message: 'Environment file(s) exist while .env is not ignored.' });

  const files = await walk(root);
  for (const file of files) {
    const relative = path.relative(root, file);
    let contents;
    try { contents = await fs.readFile(file, 'utf8'); }
    catch { findings.push({ level: 'warning', file: relative, message: 'Could not read this file as text.' }); continue; }
    if (secretPattern.test(contents)) findings.push({ level: 'warning', file: relative, message: 'Possible hard-coded credential pattern found. Review it without sharing the value.' });
    if (/\bconsole\.log\s*\(/.test(contents)) findings.push({ level: 'info', file: relative, message: 'console.log found; remove or replace temporary debugging output before release.' });
    if (/\b(TODO|FIXME)\b/.test(contents)) findings.push({ level: 'info', file: relative, message: 'TODO/FIXME marker found; check whether it should be completed.' });
  }

  const counts = { pass: 0, warning: 0, error: 0, info: 0 };
  for (const item of findings) counts[item.level] = (counts[item.level] || 0) + 1;
  return { project: path.basename(root), root, filesScanned: files.length, counts, findings };
}

function printReport(report) {
  console.log(`\nCode Quality Gate — ${report.project}`);
  console.log(`${report.filesScanned} source files scanned · ${report.counts.pass} checks passed · ${report.counts.warning} warnings · ${report.counts.error} errors\n`);
  for (const item of report.findings) {
    const mark = { pass: '✓', warning: '!', error: '×', info: '·' }[item.level] || '·';
    console.log(`${mark} [${item.level.toUpperCase()}] ${item.file}: ${item.message}`);
  }
  if (!report.findings.length) console.log('No checks were available for this folder.');
  console.log('\nThese are lightweight signals, not a complete security audit.');
}

if (require.main === module) {
  const target = process.argv[2] || '.';
  scanProject(target).then((report) => {
    if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else printReport(report);
    if (report.counts.error) process.exitCode = 1;
  }).catch((error) => {
    console.error(`Could not scan that folder: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { scanProject };

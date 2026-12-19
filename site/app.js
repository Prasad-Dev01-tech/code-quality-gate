const input = document.querySelector('#project-files');
const scanButton = document.querySelector('#scan-button');
const sampleButton = document.querySelector('#sample-button');
const dropZone = document.querySelector('#drop-zone');
const fileHint = document.querySelector('#file-hint');
const scanError = document.querySelector('#scan-error');
const report = document.querySelector('#report');
const secretPattern = /(?:api[_-]?key|secret|password|access[_-]?token)\s*[:=]\s*['\"][^'\"\s]{8,}['\"]/i;
const sourceExtensions = /\.(?:[cm]?js|jsx|tsx?)$/i;
let selectedFiles = [];

function collectFiles(files) {
  const relevant = Array.from(files).filter((file) => {
    const name = file.webkitRelativePath || file.name;
    return sourceExtensions.test(name) || /(?:^|\/)(?:package\.json|\.gitignore|\.env(?:\..*)?)$/i.test(name);
  });
  if (relevant.length > 100) throw new Error('Choose a smaller folder: up to 100 relevant files are supported.');
  if (relevant.reduce((sum, file) => sum + file.size, 0) > 1024 * 1024) {
    throw new Error('Choose a smaller folder: up to 1 MB of relevant files are supported.');
  }
  return relevant;
}

function acceptFiles(files) {
  scanError.textContent = '';
  try {
    selectedFiles = collectFiles(files);
    fileHint.textContent = selectedFiles.length
      ? selectedFiles.length + ' relevant file(s) selected. Ready to scan in this browser.'
      : 'No supported project files found. Choose a JavaScript / TypeScript project folder.';
    scanButton.disabled = !selectedFiles.length;
  } catch (error) {
    selectedFiles = [];
    fileHint.textContent = 'No project selected.';
    scanButton.disabled = true;
    scanError.textContent = error.message;
  }
}

function scanRecords(records) {
  const findings = [];
  const packageFile = records.find((file) => file.name.split('/').pop() === 'package.json');
  if (packageFile) {
    try {
      const manifest = JSON.parse(packageFile.text);
      const scripts = manifest.scripts || {};
      findings.push(scripts.test
        ? { level: 'pass', file: packageFile.name, message: 'Test script found: ' + scripts.test }
        : { level: 'warning', file: packageFile.name, message: 'No test script is defined.' });
      findings.push(scripts.lint
        ? { level: 'pass', file: packageFile.name, message: 'Lint script found: ' + scripts.lint }
        : { level: 'warning', file: packageFile.name, message: 'No lint script is defined.' });
    } catch {
      findings.push({ level: 'error', file: packageFile.name, message: 'Could not parse package.json as JSON.' });
    }
  } else findings.push({ level: 'info', file: 'package.json', message: 'No Node package manifest was selected.' });

  const ignoreFile = records.find((file) => file.name.split('/').pop() === '.gitignore');
  const envIgnored = Boolean(ignoreFile && ignoreFile.text.split(/\r?\n/).some((line) => ['.env', '.env*'].includes(line.trim())));
  findings.push(envIgnored
    ? { level: 'pass', file: ignoreFile.name, message: '.env is listed as ignored.' }
    : { level: 'warning', file: ignoreFile ? ignoreFile.name : '.gitignore', message: '.env is not listed as ignored in the selected .gitignore.' });

  const envFiles = records.filter((file) => /(?:^|\/)\.env(?:\..*)?$/i.test(file.name));
  if (envFiles.length) findings.push({
    level: 'warning',
    file: envFiles.map((file) => file.name).join(', '),
    message: 'Environment file(s) selected. Check that secret values are not committed.'
  });

  const sourceFiles = records.filter((file) => sourceExtensions.test(file.name));
  sourceFiles.forEach((file) => {
    if (secretPattern.test(file.text)) findings.push({
      level: 'warning', file: file.name,
      message: 'Possible hard-coded credential pattern found. The matching value is not displayed.'
    });
    if (/\bconsole\.log\s*\(/.test(file.text)) findings.push({
      level: 'info', file: file.name,
      message: 'console.log found; check whether it is temporary debugging output.'
    });
    if (/\b(TODO|FIXME)\b/.test(file.text)) findings.push({
      level: 'info', file: file.name,
      message: 'TODO/FIXME marker found; check whether the work should be completed.'
    });
  });

  const counts = { pass: 0, warning: 0, error: 0, info: 0 };
  findings.forEach((item) => { counts[item.level] += 1; });
  return { findings: findings, counts: counts, filesScanned: sourceFiles.length };
}

function renderReport(result, title) {
  document.querySelector('#report-title').textContent = title;
  document.querySelector('#report-subtitle').textContent = result.filesScanned + ' source file(s) scanned · browser only';
  const summary = document.querySelector('#summary');
  summary.replaceChildren();
  ['pass', 'warning', 'error', 'info'].forEach((level) => {
    const card = document.createElement('div');
    card.className = 'summary-card ' + level;
    const count = document.createElement('strong');
    count.textContent = result.counts[level];
    const label = document.createElement('small');
    label.textContent = { pass: 'PASSES', warning: 'WARNINGS', error: 'ERRORS', info: 'INFO ITEMS' }[level];
    card.append(count, label);
    summary.append(card);
  });

  const list = document.querySelector('#finding-list');
  list.replaceChildren();
  if (!result.findings.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-report';
    empty.textContent = 'No findings were available for the selected files.';
    list.append(empty);
  }
  result.findings.forEach((finding) => {
    const row = document.createElement('article');
    row.className = 'finding';
    const level = document.createElement('span');
    level.className = 'finding-level ' + finding.level;
    level.textContent = finding.level.toUpperCase();
    const file = document.createElement('span');
    file.className = 'finding-file';
    file.textContent = finding.file;
    const message = document.createElement('span');
    message.className = 'finding-message';
    message.textContent = finding.message;
    row.append(level, file, message);
    list.append(row);
  });
  report.hidden = false;
}

input.addEventListener('change', () => acceptFiles(input.files));
scanButton.addEventListener('click', async () => {
  scanButton.disabled = true;
  scanError.textContent = '';
  try {
    const records = await Promise.all(selectedFiles.map(async (file) => ({
      name: file.webkitRelativePath || file.name,
      text: await file.text()
    })));
    renderReport(scanRecords(records), 'Your project review');
  } catch {
    scanError.textContent = 'The selected files could not be read. Please select the project folder again.';
  } finally {
    scanButton.disabled = selectedFiles.length === 0;
  }
});

sampleButton.addEventListener('click', () => {
  const sample = [
    { name: 'package.json', text: JSON.stringify({ scripts: { test: 'node --test' } }) },
    { name: '.gitignore', text: 'node_modules\n.env\n' },
    { name: 'src/app.js', text: 'const apiKey = "sample-placeholder-secret-value";\nconsole.log("debug");\n// TODO: remove demo marker\n' }
  ];
  renderReport(scanRecords(sample), 'Sample project review');
});
if (new URLSearchParams(window.location.search).get('demo') === 'sample') sampleButton.click();

document.querySelector('#clear-button').addEventListener('click', () => { report.hidden = true; });
['dragenter', 'dragover'].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
  event.preventDefault();
  dropZone.classList.add('dragging');
}));
['dragleave', 'drop'].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
  event.preventDefault();
  dropZone.classList.remove('dragging');
}));
dropZone.addEventListener('drop', (event) => acceptFiles(event.dataTransfer.files));

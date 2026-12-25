import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { demoExam } from '../server/sample/demo-exam.mjs';
import { sixByQuestion, q1Note, solutionAnswer } from './fixtures/workbook-attempts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = path.join(ROOT, 'tests', 'fixtures');
const distIndex = path.join(ROOT, 'dist', 'index.html');
if (!fs.existsSync(distIndex)) {
  console.error('缺少 dist/index.html。请先运行 npm run build，再运行 npm run test:e2e。');
  process.exit(1);
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wenjing-e2e-'));
const dataDir = path.join(tempDir, 'data');
const exportPath = path.join(tempDir, 'exported-record.json');
const offlinePath = path.join(tempDir, 'offline-workbook.html');
const children = [];
let browser;
let passed = false;
let appPort = 0;
let mockPort = 0;
let base = '';
let mockBase = '';
let stderr = '';

function log(message) { console.log(`\n▸ ${message}`); }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}
async function waitForHttp(url, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await sleep(180);
  }
  throw new Error(`服务没有在 ${timeout}ms 内就绪：${url}\n${stderr}`);
}
function startChild(args, env) {
  const proc = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
  children.push(proc);
  proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  return proc;
}
async function getJson(url, init) {
  const response = await fetch(url, init);
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  return { status: response.status, data, text };
}
function rulePaper() {
  const lines = [demoExam.title, ''];
  demoExam.questions.forEach((question, index) => {
    lines.push(`${index + 1}. ${question.stem}`);
    if (question.options.length) lines.push(question.options.map((option) => `${option.label}. ${option.text}`).join('\n'));
    lines.push('');
  });
  return lines.join('\n');
}
async function upload(name, mime) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(path.join(FIXTURES, name))], { type: mime }), name);
  const response = await fetch(`${base}/api/import/file`, { method: 'POST', body: form });
  let data = null;
  try { data = await response.json(); } catch {}
  return { status: response.status, data };
}
async function fillSix(page, values) {
  for (let index = 0; index < 6; index += 1) await page.locator(`#sixField${index}`).fill(values[index]);
  await page.click('#sixContinueButton');
  await page.waitForSelector('#submitAnswerButton');
}
async function submitChoice(page, label) {
  await page.locator(`.wj-option-button[data-choice="${label}"]`).click();
  await page.click('#submitAnswerButton');
  await page.waitForSelector('#resultTop');
}
async function goNext(page, expectedNumber) {
  await page.click('#nextQuestionButton');
  await page.waitForFunction((number) => document.querySelector('.wj-q-number')?.textContent?.trim() === 'Q' + String(number).padStart(2, '0'), expectedNumber);
  await page.waitForSelector('#sixField0');
}

try {
  appPort = await freePort();
  mockPort = await freePort();
  base = `http://127.0.0.1:${appPort}`;
  mockBase = `http://127.0.0.1:${mockPort}`;
  log(`启动隔离测试服务：${base}（数据目录 ${dataDir}）`);
  startChild(['server/index.mjs'], { PORT: String(appPort), HOST: '127.0.0.1', NODE_ENV: 'production', WENJING_DATA_DIR: dataDir });
  startChild(['tests/mock-ai.mjs'], { MOCK_AI_PORT: String(mockPort) });
  await waitForHttp(`${base}/api/health`);
  await waitForHttp(`${mockBase}/health`);

  log('1/7 基础 API、规则拆分与文件上传');
  let result = await getJson(`${base}/api/health`);
  assert.equal(result.data.ok, true);
  assert.equal(result.data.aiConfigured, false);
  const initialSettings = await getJson(`${base}/api/settings`);
  assert.equal(initialSettings.data.configured, false);

  const paperText = rulePaper();
  const answerKey = '1. B\n2. A\n3. y=x\n4. (1) a=1，x=1 为极小值；(2) a≥1\n5. C';
  result = await getJson(`${base}/api/import/extract`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: paperText, answerText: answerKey, meta: { title: '规则拆分测试', subject: '数学', grade: '高二', durationMinutes: 25 } }) });
  assert.equal(result.status, 200);
  assert.equal(result.data.mode, 'rule');
  assert.equal(result.data.exam.questions.length, 5);
  assert.equal(result.data.exam.questions[0].answer, 'B');
  assert.equal(result.data.exam.questions[3].type, 'solution');
  assert.ok(result.data.warnings.length >= 2);

  let pdf = await upload('upload-sample.pdf', 'application/pdf');
  assert.equal(pdf.status, 200);
  assert.equal(pdf.data.kind, 'pdf');
  assert.ok(pdf.data.text.includes('一元二次方程小测'), 'PDF 文字应经过兼容字形归一并保留中文');
  assert.ok(pdf.data.text.includes('x²−5x+6=0'));
  let docx = await upload('upload-sample.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(docx.status, 200);
  assert.ok(docx.data.text.includes('一元二次方程小测'));
  let image = await upload('upload-sample.png', 'image/png');
  assert.equal(image.status, 422, '未配置 AI 时，图片应给出可理解的提示');
  assert.ok(image.data.error.includes('图片'));

  log('2/7 通过界面配置 AI 设置并测试连接');
  browser = await chromium.launch({ headless: true });
  const settingsContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const settingsPage = await settingsContext.newPage();
  const pageErrors = [];
  settingsPage.on('pageerror', (error) => pageErrors.push(error.message));
  await settingsPage.goto(`${base}/settings`, { waitUntil: 'networkidle' });
  await settingsPage.fill('#baseUrl', `${mockBase}/v1`);
  await settingsPage.fill('#model', 'mock-model');
  await settingsPage.fill('#visionModel', 'mock-vision');
  await settingsPage.fill('#apiKey', 'e2e-secret-key-never-export');
  await settingsPage.getByRole('button', { name: /保存设置/ }).click();
  await settingsPage.waitForFunction(() => document.querySelector('.notice')?.textContent?.includes('设置已保存'));
  assert.equal(await settingsPage.locator('#apiKey').inputValue(), '');
  assert.ok((await settingsPage.locator('.inline-status').innerText()).includes('mock-model'));
  await settingsPage.getByRole('button', { name: /测试连接/ }).click();
  await settingsPage.waitForFunction(() => document.querySelector('.notice')?.textContent?.includes('连接成功'));
  const rawSettings = await (await fetch(`${base}/api/settings`)).text();
  assert.ok(!rawSettings.includes('e2e-secret-key-never-export'), '设置接口不能回传明文 Key');
  image = await upload('upload-sample.png', 'image/png');
  assert.equal(image.status, 200);
  assert.ok(image.data.text.includes('单调递减区间'));
  assert.ok(image.data.warning.includes('视觉模型'));

  log('3/7 通过界面用 AI 拆题、保存并编辑试卷');
  await settingsPage.goto(`${base}/import`, { waitUntil: 'networkidle' });
  await settingsPage.locator('.mode-tabs button').filter({ hasText: '粘贴文字' }).click();
  await settingsPage.locator('#pastedExam').fill(paperText);
  await settingsPage.getByRole('button', { name: /下一步：核对原文/ }).click();
  await settingsPage.waitForSelector('#examTitle');
  await settingsPage.locator('#examTitle').fill('端到端 AI 测试卷');
  await settingsPage.locator('#examSubject').fill('数学');
  await settingsPage.locator('#examGrade').fill('高二');
  await settingsPage.locator('#examDuration').fill('25');
  await settingsPage.getByRole('button', { name: /用 AI 拆题/ }).click();
  await settingsPage.waitForSelector('.editor-question', { timeout: 45000 });
  assert.ok((await settingsPage.locator('.review-mode-badge').innerText()).includes('AI 拆题'));
  assert.equal(await settingsPage.locator('.editor-question').count(), 5);
  await settingsPage.getByRole('button', { name: /生成离线练习册/ }).click();
  await settingsPage.waitForURL(/\/exam\/exam-/, { timeout: 30000 });
  await settingsPage.waitForSelector('.created-notice');
  const examId = new URL(settingsPage.url()).pathname.split('/').pop();
  assert.equal(await settingsPage.locator('h1').innerText(), '端到端 AI 测试卷');
  const workbookResponse = await settingsContext.request.get(`${base}/api/exams/${examId}/workbook`);
  const workbookHtml = await workbookResponse.text();
  assert.ok(workbookHtml.includes('标准答案'));
  assert.ok(!workbookHtml.includes('e2e-secret-key-never-export'), '导出的 HTML 不得包含 API Key');
  assert.ok(!workbookHtml.includes('mock-vision'), '导出的 HTML 不得包含模型配置');
  await settingsPage.getByRole('link', { name: /编辑试卷/ }).click();
  await settingsPage.waitForSelector('.editor-question');
  await settingsPage.locator('.editor-meta input.input-title').fill('端到端 AI 测试卷 · 修订');
  await settingsPage.getByRole('button', { name: /保存修改并重新生成/ }).click();
  await settingsPage.waitForURL(new RegExp(`/exam/${examId}$`), { timeout: 30000 });
  await settingsPage.waitForTimeout(350);
  assert.equal(await settingsPage.locator('h1').innerText(), '端到端 AI 测试卷 · 修订');
  assert.deepEqual(pageErrors, [], '设置/导入流程不应有页面错误');

  log('4/7 打开示例卷，验证「六个问题」门禁与持久化');
  const wbContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const page = await wbContext.newPage();
  const wbErrors = [];
  page.on('pageerror', (error) => wbErrors.push(error.message));
  await page.goto(`${base}/api/exams/demo-derivative-diagnostic/workbook`, { waitUntil: 'networkidle' });
  await page.click('#coverPrimaryButton');
  await page.waitForSelector('#sixField0');
  await page.click('#sixContinueButton');
  assert.ok((await page.locator('#sixError').innerText()).includes('6 个'));
  for (let i = 0; i < 5; i += 1) await page.locator(`#sixField${i}`).fill(sixByQuestion[0][i]);
  await page.click('#sixContinueButton');
  assert.ok((await page.locator('#sixError').innerText()).includes('1 个'));
  await page.locator('#sixField5').fill(sixByQuestion[0][0]);
  await page.click('#sixContinueButton');
  assert.ok((await page.locator('#sixError').innerText()).includes('重复'));
  await page.locator('#sixField5').fill(sixByQuestion[0][5]);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#sixField0');
  assert.equal((await page.locator('#sixField0').inputValue()).slice(0, 8), 'f(x)=x³−');
  await page.click('#sixContinueButton');
  await page.waitForSelector('#submitAnswerButton');
  await page.click('#submitAnswerButton');
  assert.ok((await page.locator('#answerError').innerText()).includes('选择'));
  await page.locator('.wj-option-button[data-choice="B"]').click();
  await page.locator('#answerNote').fill(q1Note);
  await page.click('#submitAnswerButton');
  await page.waitForSelector('#resultTop');
  assert.ok((await page.locator('.wj-result-verdict').innerText()).includes('正确'));
  assert.ok((await page.locator('.wj-answer-text').first().innerText()).includes('B. (−1,1)'));
  assert.equal(await page.locator('.wj-map-card').count(), 6);

  log('5/7 逐题完成五道题，并生成单题 AI 精评与整卷报告');
  await page.locator('#aiFeedbackButton').click();
  await page.waitForSelector('.wj-ai-feedback', { timeout: 30000 });
  assert.ok((await page.locator('.wj-ai-summary').innerText()).length > 20);

  for (let qIndex = 1; qIndex < 5; qIndex += 1) {
    await goNext(page, qIndex + 1);
    await fillSix(page, sixByQuestion[qIndex]);
    if (qIndex === 1) await submitChoice(page, 'A');
    else if (qIndex === 2) {
      await page.locator('#answerInput').fill('y=x');
      await page.click('#submitAnswerButton');
      await page.waitForSelector('#resultTop');
    } else if (qIndex === 3) {
      await page.locator('#answerInput').fill(solutionAnswer);
      await page.click('#submitAnswerButton');
      await page.waitForSelector('#resultTop');
      assert.ok((await page.locator('.wj-result-verdict').innerText()).includes('待自评'));
      assert.equal(await page.locator('#nextQuestionButton').isDisabled(), true);
      await page.locator('[data-self-rating="full"]').click();
      await page.waitForFunction(() => !document.querySelector('#nextQuestionButton')?.disabled);
    } else {
      await submitChoice(page, 'C');
    }
  }
  await page.waitForTimeout(300);
  assert.ok((await page.locator('#nextQuestionButton').innerText()).includes('查看整卷学习报告'));
  await page.click('#nextQuestionButton');
  await page.waitForSelector('.wj-report');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.wj-report-hero h1').innerText(), '导数与单调性 · 诊断卷');
  assert.ok((await page.locator('.wj-report-lede').innerText()).includes('均衡'));
  assert.equal(await page.locator('.wj-radar').count(), 1);
  assert.ok(await page.locator('.wj-kp-map-card').count() >= 10);
  assert.ok(await page.locator('.wj-priority-card').count() >= 1);
  assert.equal(await page.locator('.wj-review-plan li').count(), 4);
  await page.locator('#aiReportButton').scrollIntoViewIfNeeded();
  await page.click('#aiReportButton');
  await page.waitForSelector('.wj-ai-report-card', { timeout: 30000 });
  assert.ok((await page.locator('.wj-ai-report-card h3').innerText()).length > 4);
  assert.equal(await page.locator('.wj-ai-error').count(), 0);

  log('6/7 导出记录、清空后导入恢复');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportReportRecordButton')]);
  await download.saveAs(exportPath);
  const exported = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
  assert.equal(exported.examId, 'demo-derivative-diagnostic');
  assert.equal(Object.keys(exported.record.attempts).length, 5);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#coverPrimaryButton');
  await page.click('#settingsButton');
  await page.waitForSelector('#settingsDialog[open]');
  page.once('dialog', (dialog) => dialog.accept());
  await page.setInputFiles('#importRecordInput', exportPath);
  await page.waitForSelector('.wj-report', { timeout: 20000 });
  assert.equal(await page.locator('.wj-report-hero h1').innerText(), '导数与单调性 · 诊断卷');
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.locator('.wj-report').count(), 1);
  assert.deepEqual(wbErrors, [], '离线练习册不应有页面错误');

  log('7/7 下载单文件 HTML，在断网 file:// 下验证');
  const html = await (await fetch(`${base}/api/exams/demo-derivative-diagnostic/workbook?download=1`)).text();
  assert.ok(html.includes('<title>导数与单调性 · 诊断卷 · 离线练习册 | 问径</title>'), '下载文件名/标题应正确');
  assert.ok(!html.includes('e2e-secret-key-never-export'));
  fs.writeFileSync(offlinePath, html);
  const offlineContext = await browser.newContext({ offline: true, viewport: { width: 1100, height: 850 } });
  const offline = await offlineContext.newPage();
  const offlineErrors = [];
  offline.on('pageerror', (error) => offlineErrors.push(error.message));
  await offline.goto(`file://${offlinePath}`);
  await offline.waitForSelector('#coverPrimaryButton');
  assert.ok((await offline.title()).includes('离线练习册'));
  await offline.click('#coverPrimaryButton');
  await offline.waitForSelector('#sixField0');
  await offline.locator('#sixField0').fill('断网时，我写下的问题还在吗？');
  await offline.reload();
  await offline.waitForSelector('#sixField0');
  assert.equal(await offline.locator('#sixField0').inputValue(), '断网时，我写下的问题还在吗？');
  assert.deepEqual(offlineErrors, [], 'file:// 离线页面不应有脚本错误');

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mobile = await mobileContext.newPage();
  await mobile.goto(`${base}/`, { waitUntil: 'networkidle' });
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflow, false, '手机首页不应横向溢出');
  await mobile.locator('.mobile-menu-button').click();
  await mobile.waitForSelector('.sidebar.is-open');
  await mobileContext.close();

  await settingsContext.close();
  await wbContext.close();
  await offlineContext.close();
  passed = true;
  console.log('\n✅ 端到端测试全部通过。');
} catch (error) {
  console.error('\n❌ 端到端测试失败：');
  console.error(error);
  if (stderr) console.error('\n服务端 stderr：\n' + stderr.slice(-3000));
  console.error(`\n调试数据保留在：${tempDir}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  for (const child of children) {
    try { child.kill('SIGTERM'); } catch {}
  }
  if (passed && !process.env.E2E_KEEP) {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
  }
}

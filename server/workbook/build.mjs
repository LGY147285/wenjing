import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function read(relative) {
  return fs.readFileSync(path.join(here, relative), 'utf8');
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function assets() {
  return { template: read('template.html'), css: read('workbook.css'), js: read('workbook.js') };
}

export function buildWorkbook(exam, { platformUrl = '', generatedAt = new Date().toISOString() } = {}) {
  const { template, css, js } = assets();
  const runtime = {
    platformUrl: String(platformUrl || '').replace(/\/+$/, ''),
    generatedAt,
    formatVersion: 1
  };
  const data = safeJson({ exam, runtime });
  const title = `${exam.title} · 离线练习册 | 问径`;
  return template.replace(/__(TITLE|STYLES|DATA|SCRIPT)__/g, (match, key) => {
    if (key === 'TITLE') return escapeHtml(title);
    if (key === 'STYLES') return css;
    if (key === 'DATA') return data;
    if (key === 'SCRIPT') return js;
    return match;
  });
}

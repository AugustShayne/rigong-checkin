#!/usr/bin/env node
/*
 * 日拱 · 零依赖本地静态服务器
 * 用法：npm start        （默认 http://localhost:4173）
 *      PORT=8080 npm start
 */

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 4173);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function send(res, statusCode, body, headers = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

function getLanAddresses() {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        addresses.push(entry.address);
      }
    }
  }
  return [...new Set(addresses)];
}

const server = http.createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    send(response, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch (error) {
    send(response, 400, 'Bad Request');
    return;
  }

  if (pathname.endsWith('/')) {
    pathname += 'index.html';
  }

  const target = path.resolve(ROOT, `.${pathname}`);
  if (target !== ROOT && !target.startsWith(`${ROOT}${path.sep}`)) {
    send(response, 403, 'Forbidden');
    return;
  }

  const relative = path.relative(ROOT, target);
  if (relative.split(path.sep).some((segment) => segment.startsWith('.'))) {
    send(response, 403, 'Forbidden');
    return;
  }

  try {
    const info = await stat(target);
    if (!info.isFile()) {
      send(response, 404, 'Not Found');
      return;
    }
    const data = await readFile(target);
    const extension = path.extname(target).toLowerCase();
    response.writeHead(200, {
      'Content-Type': MIME_TYPES[extension] || 'application/octet-stream',
      'Content-Length': data.byteLength,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      send(response, 404, 'Not Found');
    } else {
      console.error(error);
      send(response, 500, 'Internal Server Error');
    }
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用，请设置 PORT 环境变量后重试。`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log('日拱 · 本地服务已启动');
  console.log(`  本机：http://localhost:${PORT}`);
  const addresses = getLanAddresses();
  for (const address of addresses) {
    console.log(`  局域网：http://${address}:${PORT}`);
  }
  console.log('  iPhone 使用提示：添加到主屏幕和离线能力需要 HTTPS 部署。');
});

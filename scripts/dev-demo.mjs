/**
 * TrustPay Escrow — One-Command Local Demo Runner
 *
 * Starts both the Express API backend (http://localhost:3001) and the
 * Next.js frontend (http://localhost:3000) in a single command.
 *
 * Usage:
 *   npm run demo
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const isWindows = process.platform === 'win32';
const npmCmd = isWindows ? 'npm.cmd' : 'npm';

const backendDir = path.join(repoRoot, 'backend');
const frontendDir = path.join(repoRoot, 'frontend');

if (!fs.existsSync(path.join(backendDir, 'node_modules')) || !fs.existsSync(path.join(frontendDir, 'node_modules'))) {
  console.error('❌ Dependencies are not installed yet. Run `npm run setup` first.');
  process.exit(1);
}

console.log('\n============================================================');
console.log('   🛡️  TrustPay Escrow — Full Orbit Demo Launcher');
console.log('============================================================');
console.log('   • Frontend UI:      http://localhost:3000');
console.log('   • Backend API:      http://localhost:3001');
console.log('   • Interactive Docs: http://localhost:3001/api/docs');
console.log('   • Press Ctrl+C to stop both services cleanly.\n');

const children = [];

function startService(name, cwd, args, envOverrides = {}) {
  const child = spawn(npmCmd, args, {
    cwd,
    env: { ...process.env, ...envOverrides },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWindows,
  });

  const prefix = `[${name}] `;
  child.stdout?.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.length > 0) process.stdout.write(`${prefix}${line}\n`);
    }
  });
  child.stderr?.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.length > 0) process.stderr.write(`${prefix}${line}\n`);
    }
  });

  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`${prefix}exited with code ${code}`);
    }
  });

  children.push(child);
  return child;
}

startService('backend ', backendDir, ['run', 'dev'], { PORT: process.env.PORT || '3001' });
startService('frontend', frontendDir, ['run', 'dev'], {
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001',
});

function shutdown() {
  console.log('\nShutting down TrustPay Escrow demo services...');
  for (const child of children) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore already-exited child
    }
  }
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

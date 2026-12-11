import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { DATA_DIR, db, isAdminInitialized } from '../db.js';
import {
  hashPassword,
  validateEmail,
  validatePasswordStrength,
  validateUsername
} from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

async function main() {
  if (isAdminInitialized()) {
    console.error('[拒绝初始化] 系统已存在管理员账号，一次性初始化入口已永久关闭。');
    process.exit(1);
  }

  let username = process.env.INIT_ADMIN_USERNAME || '';
  let email = process.env.INIT_ADMIN_EMAIL || '';
  let password = process.env.INIT_ADMIN_PASSWORD || '';

  if (!username || !email || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      console.log('=== 闪电空间 · 首次管理员安全初始化 ===');
      if (!username) username = (await rl.question('请输入管理员用户名 (3-32位): ')).trim();
      if (!email) email = (await rl.question('请输入管理员邮箱: ')).trim();
      if (!password) {
        password = (
          await rl.question('请输入强密码 (至少8位，含大小写/数字/符号中至少3种): ')
        ).trim();
      }
    } finally {
      rl.close();
    }
  }

  const uCheck = validateUsername(username);
  if (!uCheck.valid) {
    console.error(`[校验失败] ${uCheck.message}`);
    process.exit(1);
  }
  const eCheck = validateEmail(email);
  if (!eCheck.valid) {
    console.error(`[校验失败] ${eCheck.message}`);
    process.exit(1);
  }
  const pCheck = validatePasswordStrength(password, {
    username: uCheck.value,
    email: eCheck.value
  });
  if (!pCheck.valid) {
    console.error(`[校验失败] ${pCheck.message}`);
    process.exit(1);
  }

  const conflict = db
    .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .get(uCheck.value, eCheck.value);
  if (conflict) {
    console.error('[校验失败] 该用户名或邮箱已被占用');
    process.exit(1);
  }

  const id = `user-${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (id, username, email, display_name, password_hash, role, status, email_verified)
    VALUES (?, ?, ?, ?, ?, 'admin', 'active', 1)
  `).run(id, uCheck.value, eCheck.value, uCheck.value, passwordHash);

  // Remove one-time setup token file if present
  const setupFile = path.join(DATA_DIR, '.setup-token');
  if (fs.existsSync(setupFile)) {
    try {
      fs.unlinkSync(setupFile);
    } catch {
      // ignore
    }
  }

  writeAuditLog({
    level: 'security',
    category: 'auth',
    action: 'admin_initialized_cli',
    actorUser: { id, username: uCheck.value },
    targetType: 'user',
    targetId: id,
    details: { method: 'cli', username: uCheck.value }
  });

  console.log(`[初始化成功] 管理员账号「${uCheck.value}」已创建，一次性初始化入口已永久关闭。`);
}

main();

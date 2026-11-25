// Tests the account rules against a local test database.  Run:  npm run test:core
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { rows, exec } from '../src/lib/db';
import { checkLogin, registerStudent, issueOtp, checkOtp, setNewPassword, hashPassword } from '../src/lib/auth-core';
import { normalizePhone, validNic } from '../src/lib/validation';

async function main() {
  // validation helpers
  assert.equal(normalizePhone('+94 77 123 4567'), '0771234567');
  assert.equal(normalizePhone('0094771234567'), '0771234567');
  assert.equal(normalizePhone('0771234567'), '0771234567');
  assert.ok(validNic('200012345678') && validNic('912345678V') && !validNic('91234567V'));

  // a PHP-style ($2y$) hash must still log in
  const phpHash = (await bcrypt.hash('secret1', 10)).replace(/^\$2b\$/, '$2y$');
  await exec("DELETE FROM users WHERE email IN ('t1@test.lk','t2@test.lk')");
  await exec("INSERT INTO users(name,email,phone,school,password,role) VALUES('T One','t1@test.lk','0770000001','S',?, 'student')", [phpHash]);
  assert.ok(await checkLogin('t1@test.lk', 'secret1'), 'php hash login');
  assert.equal(await checkLogin('t1@test.lk', 'wrong'), null);
  assert.equal(await checkLogin('nobody@test.lk', 'secret1'), null);

  // register
  const base = { name: 'T Two', email: 't2@test.lk', phone: '+94 77 000 0002', school: 'S', nic: '200012345678', batch: 2028, password: 'abcdef', confirm: 'abcdef' };
  const bad = await registerStudent({ ...base, nic: '123' });
  assert.ok(!bad.ok && /valid NIC/.test(bad.error));
  const ok = await registerStudent(base);
  assert.ok(ok.ok, 'register ok');
  const [d] = await rows<{ nic: string; al_batch: number }>('SELECT nic, al_batch FROM la_student_details WHERE user_id = ?', [(ok as { userId: number }).userId]);
  assert.equal(d.nic, '200012345678'); assert.equal(d.al_batch, 2028);
  const [u2] = await rows<{ phone: string; password: string }>("SELECT phone, password FROM users WHERE email='t2@test.lk'");
  assert.equal(u2.phone, '0770000002'); assert.ok(u2.password.startsWith('$2y$'));
  const dup = await registerStudent(base);
  assert.ok(!dup.ok && /already/.test(dup.error));
  assert.ok(await checkLogin('t2@test.lk', 'abcdef'));

  // forgot password -> otp -> new password
  assert.equal((await issueOtp('nobody@test.lk')).status, 'unknown');
  const o = await issueOtp('t2@test.lk');
  assert.equal(o.status, 'issued');
  assert.equal((await issueOtp('t2@test.lk')).status, 'cooldown');
  const code = (o as { otp: string }).otp;
  assert.equal((await checkOtp('t2@test.lk', '000000')).ok, code === '000000');
  const good = await checkOtp('t2@test.lk', code);
  assert.ok(good.ok, 'otp ok');
  // expired code
  await exec("UPDATE users SET otp_expires = '2000-01-01 00:00:00' WHERE email='t2@test.lk'");
  const exp = await checkOtp('t2@test.lk', code);
  assert.ok(!exp.ok && exp.reason === 'expired');
  await setNewPassword((good as { userId: number }).userId, 'newpass1');
  assert.ok(await checkLogin('t2@test.lk', 'newpass1'));
  assert.equal(await checkLogin('t2@test.lk', 'abcdef'), null);
  const [c] = await rows<{ otp_code: string | null }>("SELECT otp_code FROM users WHERE email='t2@test.lk'");
  assert.equal(c.otp_code, null);

  // clean up
  await exec("DELETE FROM la_student_details WHERE user_id IN (SELECT id FROM users WHERE email IN ('t1@test.lk','t2@test.lk'))");
  await exec("DELETE FROM users WHERE email IN ('t1@test.lk','t2@test.lk')");
  console.log('ALL CORE TESTS PASSED');
  process.exit(0);
}
main().catch((e) => { console.error('TEST FAILED:', e); process.exit(1); });

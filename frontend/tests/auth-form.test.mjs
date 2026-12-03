import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  PUBLIC_REGISTRATION_ROLES,
  ALLOWED_PUBLIC_ROLE_CODES,
  validateLoginForm,
  validateRegistrationForm,
} from '../lib/authValidation.js';

describe('Authentication Form Validation & Role Security', () => {
  it('allows only Student in public registration roles', () => {
    assert.deepStrictEqual(ALLOWED_PUBLIC_ROLE_CODES, ['student']);
    const restricted = ['faculty', 'teacher', 'admin', 'administrator', 'superuser', 'dept_head', 'facility_mgr', 'custodian'];
    for (const badRole of restricted) {
      assert.strictEqual(ALLOWED_PUBLIC_ROLE_CODES.includes(badRole), false);
    }
    assert.strictEqual(PUBLIC_REGISTRATION_ROLES.length, 1);
  });

  it('validates Student registration without trusting client role selection', () => {
    const res = validateRegistrationForm({
      fullName: 'Aarav Sharma',
      username: 'aarav_stu',
      email: 'aarav@campus.edu',
      department: 'Computer Science',
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.strictEqual(res.valid, true);
    assert.strictEqual('role' in res.payload, false);
    assert.strictEqual(res.payload.full_name, 'Aarav Sharma');
  });

  it('rejects Teacher, Admin, privileged role spoofing, and mismatched passwords', () => {
    for (const badRole of ['faculty', 'teacher', 'admin', 'dept_head', 'superuser']) {
      const attempt = validateRegistrationForm({
        fullName: 'Test User',
        username: `bad_${badRole}`,
        email: 'bad@campus.edu',
        role: badRole,
        department: 'IT',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      });
      assert.strictEqual(attempt.valid, false);
    }

    const mismatch = validateRegistrationForm({
      fullName: 'Test User',
      username: 'test_u',
      email: 't@campus.edu',
      role: 'student',
      department: 'IT',
      password: 'Password123!',
      confirmPassword: 'DifferentPassword!',
    });
    assert.strictEqual(mismatch.valid, false);
  });

  it('validates login without any role parameter using username or email', () => {
    const byUsername = validateLoginForm({ username: 'sunny', password: 'sunny1234' });
    assert.strictEqual(byUsername.valid, true);
    assert.deepStrictEqual(byUsername.payload, { username: 'sunny', password: 'sunny1234' });
    assert.strictEqual('role' in byUsername.payload, false);

    const byEmail = validateLoginForm({ username: 'demo_admin@campus.edu', password: 'DemoPass123!' });
    assert.strictEqual(byEmail.valid, true);
    assert.strictEqual(byEmail.payload.username, 'demo_admin@campus.edu');
    assert.strictEqual('role' in byEmail.payload, false);

    const empty = validateLoginForm({ username: '', password: '' });
    assert.strictEqual(empty.valid, false);
  });
});

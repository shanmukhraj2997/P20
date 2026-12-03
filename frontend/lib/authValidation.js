export const PUBLIC_REGISTRATION_ROLES = [
  { code: 'student', label: 'Student' },
];

export const ALLOWED_PUBLIC_ROLE_CODES = PUBLIC_REGISTRATION_ROLES.map((r) => r.code);

export function validateLoginForm({ username, password }) {
  const identifier = (username || '').trim();
  if (!identifier || !password) {
    return { valid: false, error: 'Please enter your username or email and password.' };
  }
  return {
    valid: true,
    payload: {
      username: identifier,
      password,
    },
  };
}

export function validateRegistrationForm({
  fullName,
  username,
  email,
  role,
  department,
  password,
  confirmPassword,
}) {
  const cleanFullName = (fullName || '').trim();
  const cleanUsername = (username || '').trim();
  const cleanEmail = (email || '').trim();
  const cleanRole = (role || 'student').trim().toLowerCase();
  const cleanDepartment = (department || '').trim();

  if (!cleanFullName) {
    return { valid: false, error: 'Please enter your full name.' };
  }
  if (!cleanUsername) {
    return { valid: false, error: 'Please enter a username.' };
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (!ALLOWED_PUBLIC_ROLE_CODES.includes(cleanRole)) {
    return {
      valid: false,
      error: 'Public registration is restricted to Student accounts only. Faculty and Administrator roles require Administrator assignment.',
    };
  }
  if (!password || password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters long.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Password and Confirm Password do not match.' };
  }

  return {
    valid: true,
    payload: {
      full_name: cleanFullName,
      username: cleanUsername,
      email: cleanEmail,
      department: cleanDepartment,
      password,
      confirm_password: confirmPassword,
    },
  };
}

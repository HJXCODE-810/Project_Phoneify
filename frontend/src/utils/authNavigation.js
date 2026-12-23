export function getAccountHome(role) {
  if (role === 'admin') return '/admin';
  if (role === 'executive') return '/executive/dashboard';
  return '/dashboard';
}

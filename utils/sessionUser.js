export function buildSessionUser(user) {
  return {
    id: user._id,
    email: user.email,
    username: user.username,
    role: user.role || 'user',
  };
}
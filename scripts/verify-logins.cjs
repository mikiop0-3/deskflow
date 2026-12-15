// Run on stdin inside the disposable clone's migrate container.
const api = 'http://backend:4000/api';

async function checkLogin(role) {
  const email = process.env[`SEED_${role}_EMAIL`];
  const password = process.env[`SEED_${role}_PASSWORD`];
  const response = await fetch(api + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error();
  const { accessToken } = await response.json();
  const profile = await fetch(api + '/users/me', {
    headers: { Authorization: 'Bearer ' + accessToken },
    signal: AbortSignal.timeout(10000),
  });
  if (!profile.ok || (await profile.json()).role !== role) throw new Error();
}

(async () => {
  for (const role of ['EMPLOYEE', 'AGENT', 'ADMIN']) await checkLogin(role);
})().catch(() => {
  console.error('Seed login or role check failed.');
  process.exitCode = 1;
});

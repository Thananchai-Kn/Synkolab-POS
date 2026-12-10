const baseUrl = process.env.POS_LOCAL_API_URL || 'http://127.0.0.1:5174/api';
const exerciseCash = process.argv.includes('--exercise-cash');

async function request(path, options) {
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, options);
  } catch (error) {
    throw new Error(`cannot reach ${baseUrl}; start the local API with npm run local:db (${error instanceof Error ? error.message : String(error)})`);
  }
  let body = null;
  try { body = await response.json(); } catch { /* health checks still report status */ }
  if (!response.ok) throw new Error(`${options?.method ?? 'GET'} ${path} -> ${response.status} ${JSON.stringify(body)}`);
  return body;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const health = await request('/health');
  assert(health?.ok === true, 'health response is not ok');
  assert(health.engine === 'postgresql', `expected PostgreSQL, received ${health.engine}`);

  const checks = [
    ['/products', 'products'],
    ['/modifiers', 'modifier catalog'],
    ['/inventory', 'inventory'],
    ['/summary', 'operations summary'],
    ['/suppliers', 'suppliers'],
    ['/purchases', 'purchases'],
    ['/expenses', 'expenses'],
    ['/cash-session', 'cash session'],
  ];
  for (const [path, label] of checks) {
    const result = await request(path);
    assert(Array.isArray(result) || result !== null, `${label} response is empty`);
    console.log(`PASS ${label}`);
  }

  if (!exerciseCash) {
    console.log('PASS health');
    console.log('SKIP cash mutation (use --exercise-cash on a disposable local database)');
    return;
  }

  const current = await request('/cash-session');
  assert(!current.session, 'cannot exercise cash while an open session already exists');
  const openingCash = 123.45;
  const opened = await request('/cash-sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ openingCash }) });
  assert(opened.id, 'cash session was not created');
  const duplicate = await fetch(`${baseUrl}/cash-sessions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ openingCash }) });
  assert(duplicate.status === 409, `duplicate cash session returned ${duplicate.status}`);
  await request(`/cash-sessions/${opened.id}/movements`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: 23.45, movementType: 'withdrawal', direction: 'out', note: 'automated local verification' }) });
  const closed = await request(`/cash-sessions/${opened.id}/close`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ closingCash: 100 }) });
  assert(Number(closed.expectedCash) === 100, `expected cash should be 100, received ${closed.expectedCash}`);
  assert(Number(closed.difference) === 0, `cash difference should be 0, received ${closed.difference}`);
  console.log('PASS cash open / duplicate guard / movement / close');
}

main().catch((error) => {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

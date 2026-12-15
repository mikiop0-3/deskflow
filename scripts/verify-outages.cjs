// Intentionally stops dependencies ONLY in a disposable deskflow-verify-* clone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { execFileSync } = require('node:child_process');
const [directory, api, mailpit, output] = process.argv.slice(2);
assert.ok(directory && api && mailpit && output, 'Supply clone directory, API origin, Mailpit origin and output path.');
const cwd = fs.realpathSync(directory);
const env = parseEnv(fs.readFileSync(path.join(cwd, '.env'), 'utf8'));
const override = fs.readFileSync(path.join(cwd, 'docker-compose.override.yml'), 'utf8');
const project = /^name: (deskflow-verify-[a-z0-9-]+)$/m.exec(override)?.[1];
assert.ok(project, 'Use only a disposable clone from verify-fresh-clone.ps1');
for (const value of [api, mailpit]) assert.ok(['localhost','127.0.0.1'].includes(new URL(value).hostname));
const composeArgs = ['compose','-f','docker-compose.yml','-f','docker-compose.override.yml'];
function compose(...args) { return execFileSync('docker', [...composeArgs,...args], { cwd, encoding:'utf8', timeout:90000, stdio:['pipe','pipe','pipe'] }); }
const config = JSON.parse(compose('config','--format','json'));
assert.equal(config.name, project);
assert.equal(new URL(api).port, String(config.services.backend.ports[0].published));
assert.equal(new URL(mailpit).port, String(config.services.mailpit.ports[0].published));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, seconds=60) {
  const deadline=Date.now()+seconds*1000;
  while (Date.now()<deadline) { try { if (await check()) return; } catch {} await sleep(1000); }
  throw new Error('Dependency recovery condition timed out.');
}
async function call(method, route, token, body) {
  // Synchronous Docker commands can outlast the HTTP keep-alive window.
  const response=await fetch(`${api}${route}`,{method,headers:{Connection:'close','Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  return {status:response.status,body:response.status===204?null:await response.json()};
}
function jobState(id) {
  const code="const {createNotificationQueue}=require('./apps/backend/dist/notifications/notification.queue');const q=createNotificationQueue();q.on('error',()=>{});(async()=>{try{const j=await q.getJob(process.argv[1]);console.log(JSON.stringify({state:await j.getState(),attemptsMade:j.attemptsMade}))}finally{await q.close()}})().catch(()=>process.exit(1));";
  return JSON.parse(compose('exec','-T','backend','node','-e',code,id));
}
function workerHealth() {
  return Number(compose('exec','-T','worker','node','-e',"fetch('http://127.0.0.1:4001/health',{signal:AbortSignal.timeout(3000)}).then(r=>console.log(r.status)).catch(()=>console.log(0))").trim());
}
const stopped=new Set(); const tokens={};
(async()=>{
  try {
    for(const role of ['EMPLOYEE','AGENT']) {
      const key = `SEED_${role}_PASSWORD`;
      const password = env[key] || compose('run','--rm','--no-deps','-T','migrate','printenv',key).trim();
      const result=await call('POST','/api/auth/login',null,{email:env[`SEED_${role}_EMAIL`],password});
      assert.equal(result.status,200); tokens[role]=result.body.accessToken;
    }
    const agent=(await call('GET','/api/users/me',tokens.AGENT)).body;
    const categories=(await call('GET','/api/categories',tokens.EMPLOYEE)).body;
    const created=await call('POST','/api/tickets',tokens.EMPLOYEE,{title:'Final audit SMTP recovery',description:'Disposable-project outage verification.',categoryId:categories[0].id,priority:'MEDIUM'});
    assert.equal(created.status,201); const id=created.body.id;
    stopped.add('mailpit'); compose('stop','mailpit');
    const assigned=await call('PATCH',`/api/tickets/${id}`,tokens.AGENT,{assigneeId:agent.id,status:'IN_PROGRESS'});
    assert.equal(assigned.status,200);
    const history=(await call('GET',`/api/tickets/${id}/history`,tokens.AGENT)).body;
    assert.equal(history.total,2); const event=history.items.find(row=>row.field==='assigneeId');
    const jobId=`assignment-${event.id}`;
    await until(()=>jobState(jobId).attemptsMade>=1);
    const failure=jobState(jobId); assert.equal((await call('GET','/health')).status,200);
    assert.equal((await call('GET',`/api/tickets/${id}`,tokens.AGENT)).body.assigneeId,agent.id);
    compose('start','mailpit'); stopped.delete('mailpit');
    await until(()=>jobState(jobId).state==='completed');
    const recovered=jobState(jobId); assert.ok(recovered.attemptsMade>=2 && recovered.attemptsMade<=4);
    let email;
    await until(async()=>{ const inbox=await(await fetch(`${mailpit}/api/v1/messages`)).json();
      for(const item of inbox.messages.filter(m=>m.Subject==='[DeskFlow] Assigned: Final audit SMTP recovery')) {
        const message=await(await fetch(`${mailpit}/api/v1/message/${item.ID}`)).json();
        if(message.Text.includes(id)) { email=item.ID; return true; }
      } return false; });
    stopped.add('postgres'); compose('stop','postgres');
    const databaseDown=await call('GET','/health'); assert.equal(databaseDown.status,503); assert.equal(databaseDown.body.database,'down');
    compose('start','postgres'); stopped.delete('postgres');
    await until(async()=> (await call('GET','/health')).status===200);
    stopped.add('redis'); compose('stop','redis');
    assert.equal((await call('GET','/api/users/me',tokens.AGENT)).status,503);
    assert.equal(workerHealth(),503);
    compose('start','redis'); stopped.delete('redis');
    await until(async()=> (await call('GET','/api/users/me',tokens.AGENT)).status===200 && workerHealth()===200);
    assert.equal((await call('GET',`/api/tickets/${id}`,tokens.AGENT)).body.assigneeId,agent.id);
    const result={project,ticketId:id,assignmentJob:jobId,mailpitMessage:email,
      smtpFailure:failure,smtpRecovery:recovered,assignmentAndHistoryPreserved:true,
      postgresHealthDuringOutage:503,postgresRecovered:true,redisProtectedRequestDuringOutage:503,
      workerHealthDuringRedisOutage:503,redisAndWorkerRecovered:true};
    fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n'); console.log(JSON.stringify(result));
  } finally {
    for(const service of stopped) compose('start',service);
    for(const token of Object.values(tokens)) await call('POST','/api/auth/logout',token).catch(()=>undefined);
  }
})().catch(error=>{
  const line = error.stack?.match(/verify-outages\.cjs:(\d+)/)?.[1] ?? 'unknown';
  console.error(`Isolated outage check failed at line ${line}. Credentials and token values withheld.`);
  process.exitCode=1;
});

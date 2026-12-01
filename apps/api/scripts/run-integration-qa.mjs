import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const api = resolve(dirname(fileURLToPath(import.meta.url)),"..");
const root = resolve(api,"../..");
const admin = resolve(root,"apps/admin");
const folder = process.env.INTEGRATION_QA_DIR ?? resolve(root,"work",`integration-qa-${Date.now()}`);
const agent = resolve(process.env.SCHEDULED_LIVE_AGENT_BIN ?? resolve(root,"work/scheduled-live-proof/print-agent"));
if (!existsSync(agent)) throw new Error("Set SCHEDULED_LIVE_AGENT_BIN to a locally built Go print agent");
const lock = "/tmp/a7-scheduled-live-db.lock";
const identity = `integration-qa:${process.pid}`;
const fd = openSync(lock,"wx",0o600);
writeFileSync(fd,identity); closeSync(fd);
const env = { ...process.env };
let child;
const run = (command,args,cwd,variables=env) => new Promise((done,fail)=>{
  child=spawn(command,args,{cwd,env:variables,stdio:"inherit"});
  child.once("error",fail);
  child.once("exit",code=>code===0?done():fail(new Error(`${command} exited ${code}`)));
});
const freePort = () => new Promise((done,fail)=>{
  const server=createServer();server.once("error",fail);
  server.listen(0,"127.0.0.1",()=>{const port=server.address().port;server.close(()=>done(port));});
});
process.once("SIGINT",()=>child?.kill("SIGINT"));
process.once("SIGTERM",()=>child?.kill("SIGTERM"));
try {
  env.TEST_DATABASE_URL ??= "postgresql://alofood:alofood@localhost:5432/alofood_test";
  env.TEST_DATABASE_ADMIN_URL ??= "postgresql://alofood:alofood@localhost:5432/alofood";
  env.TEST_REDIS_URL ??= "redis://localhost:6379/15";
  for (const [key,path] of [["TEST_DATABASE_URL","/alofood_test"],["TEST_DATABASE_ADMIN_URL","/alofood"],["TEST_REDIS_URL","/15"]]) {
    const url=new URL(env[key]);
    if(!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!==path) throw new Error(`Unsafe ${key}; isolated local services are required`);
  }
  mkdirSync(folder,{recursive:true,mode:0o700});
  const browserPort=await freePort(), agentPort=await freePort();
  Object.assign(env,{RATING_FLUTTER_QA_ENABLED:"1",SCHEDULED_LIVE_QA_ENABLED:"1",SCHEDULED_LIVE_QA_DIR:folder,SCHEDULED_LIVE_AGENT_BIN:agent,SCHEDULED_LIVE_BROWSER_PORT:String(browserPort),SCHEDULED_LIVE_AGENT_LISTEN:`127.0.0.1:${agentPort}`});
  console.log(`Isolated integration QA: ${folder}`);
  await run("flutter",["--version"],root);
  await run("npm",["run","typecheck"],admin);
  await run("npm",["exec","--","vite","build","--outDir",resolve(folder,"admin-build")],admin,{...env,VITE_API_URL:"/api/v1",VITE_RECEIPT_PRINT_AGENT_URL:`http://127.0.0.1:${agentPort}`});
  const filters=process.argv.slice(2);
  await run(process.execPath,[resolve(api,"node_modules/vitest/vitest.mjs"),"run",...(filters.length?[]:["--coverage"]),...filters],api);
} finally {
  if(existsSync(lock)&&readFileSync(lock,"utf8")===identity) rmSync(lock);
}

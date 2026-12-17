const enc=new TextEncoder();const COOKIE="sgc_session";const TTL=43200;
const j=(d,s=200,h={})=>new Response(JSON.stringify(d),{status:s,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","access-control-allow-origin":"https://sougo-connect.pages.dev","access-control-allow-credentials":"true","vary":"Origin",...h}});
const err=(m,s=400)=>j({error:m},s);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const un64=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")+"===".slice((s.length+3)%4)),c=>c.charCodeAt(0));
async function mac(v,k){const key=await crypto.subtle.importKey("raw",enc.encode(k),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return b64(await crypto.subtle.sign("HMAC",key,enc.encode(v)))}
async function hash(p,s=crypto.getRandomValues(new Uint8Array(16))){const k=await crypto.subtle.importKey("raw",enc.encode(p),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:s,iterations:100000,hash:"SHA-256"},k,256);return "pbkdf2$100000$"+b64(s)+"$"+b64(bits)}
const eq=(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0};
async function verify(p,s){const [kind,n,salt,expected]=(s||"").split("$");if(kind!=="pbkdf2"||n!=="100000")return false;return eq((await hash(p,un64(salt))).split("$")[3],expected)}
async function session(user,e){const p=b64(enc.encode(JSON.stringify({sub:user.id,role:user.role,exp:Math.floor(Date.now()/1000)+TTL,nonce:crypto.randomUUID()})));return p+"."+await mac(p,e.SESSION_SECRET)}
const getCookie=(r)=>{for(const part of (r.headers.get("cookie")||"").split(";")){const [key,...value]=part.trim().split("=");if(key==="sgc_session")return value.join("=")}return null};
async function auth(r,e){const header=r.headers.get("authorization")||"";const t=header.startsWith("Bearer ")?header.slice(7):getCookie(r);if(!t||!e.SESSION_SECRET)return null;const [p,s]=t.split(".");if(!p||!s||!eq(await mac(p,e.SESSION_SECRET),s))return null;try{const x=JSON.parse(new TextDecoder().decode(un64(p)));if(x.exp<Math.floor(Date.now()/1000))return null;const u=await e.DB.prepare("SELECT id,email,name,role,status FROM users WHERE id=?").bind(x.sub).first();if(!u||u.status!=="active"||u.role!==x.role)return null;const m=await e.DB.prepare("SELECT tenant_id,role FROM memberships WHERE user_id=? AND status='active' ORDER BY created_at ASC LIMIT 1").bind(u.id).first();return {...u,tenantId:m?.tenant_id||null,tenantRole:m?.role||null}}catch{return null}}
async function body(r){if(!(r.headers.get("content-type")||"").includes("application/json"))throw Error("JSON required");const t=await r.text();if(t.length>20000)throw Error("Request too large");return JSON.parse(t||"{}")}
const emailOk=v=>typeof v==="string"&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)&&v.length<255;
async function runAutomationEvent(e,tenantId,triggerType,eventRef,context={}){
 const workflows=await e.DB.prepare("SELECT id,action_type,config_json,name FROM automation_workflows WHERE tenant_id=? AND trigger_type=? AND status='active' ORDER BY created_at ASC LIMIT 50").bind(tenantId,triggerType).all();
 const outcomes=[];
 for(const wf of workflows.results||[]){
  const runId=crypto.randomUUID();
  try{
   const prior=await e.DB.prepare("SELECT id FROM automation_runs WHERE tenant_id=? AND workflow_id=? AND trigger_type=? AND event_ref=?").bind(tenantId,wf.id,triggerType,eventRef).first();
   if(prior){outcomes.push({workflowId:wf.id,status:"duplicate"});continue}
   await e.DB.prepare("INSERT INTO automation_runs(id,tenant_id,workflow_id,trigger_type,event_ref,status) VALUES(?,?,?,?,?,'running')").bind(runId,tenantId,wf.id,triggerType,eventRef).run();
   let cfg={};try{cfg=JSON.parse(wf.config_json||"{}")}catch{}
   let leadContext=null;
   if(context.leadId){leadContext=await e.DB.prepare("SELECT id,status,source,label,name,email,phone FROM leads WHERE id=? AND tenant_id=?").bind(context.leadId,tenantId).first();if(!leadContext)throw Error("Trigger lead no longer exists");}
   const cond=cfg.condition||{};
   if(cond.field&&leadContext){const actual=String(leadContext[cond.field]??"");const expected=String(cond.value??"");const pass=cond.operator==="contains"?actual.toLowerCase().includes(expected.toLowerCase()):cond.operator==="not_equals"?actual!==expected:actual===expected;if(!pass){await e.DB.prepare("UPDATE automation_runs SET status='skipped',result_json=?,finished_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(JSON.stringify({reason:"Condition did not match",field:cond.field}),runId,tenantId).run();outcomes.push({workflowId:wf.id,status:"skipped"});continue}}
   let result={};
   if(wf.action_type==="create_task"){
    const title=String(cfg.taskTitle||"").trim();if(!title)throw Error("Task title is missing");
    const assigned=cfg.assigneeId?String(cfg.assigneeId):null;
    if(assigned&&!await e.DB.prepare("SELECT user_id FROM memberships WHERE tenant_id=? AND user_id=? AND status='active'").bind(tenantId,assigned).first())throw Error("Configured assignee is no longer an active workspace member");
    const leadId=context.leadId||null,id=crypto.randomUUID();
    await e.DB.prepare("INSERT INTO tasks(id,tenant_id,title,description,status,priority,assigned_user_id,related_lead_id) VALUES(?,?,?,?,'open','normal',?,?)").bind(id,tenantId,title,"Created by automation: "+wf.name,assigned,leadId).run();
    result={taskId:id,action:"task_created"};
   }else if(wf.action_type==="assign_lead"){
    if(!context.leadId)throw Error("This trigger did not provide a lead to assign");
    const assigned=String(cfg.assigneeId||"");if(!assigned)throw Error("Choose a team member in the workflow");
    if(!await e.DB.prepare("SELECT user_id FROM memberships WHERE tenant_id=? AND user_id=? AND status='active'").bind(tenantId,assigned).first())throw Error("Configured assignee is no longer active");
    const q=await e.DB.prepare("UPDATE leads SET assigned_user_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(assigned,context.leadId,tenantId).run();if(!q.meta.changes)throw Error("Lead was not found");
    result={leadId:context.leadId,assignedUserId:assigned,action:"lead_assigned"};
   }else if(wf.action_type==="add_lead_label"){
    if(!context.leadId)throw Error("This trigger did not provide a lead to label");
    const label=String(cfg.label||"").trim();if(!label)throw Error("Lead label is missing");
    const q=await e.DB.prepare("UPDATE leads SET label=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(label,context.leadId,tenantId).run();if(!q.meta.changes)throw Error("Lead was not found");
    result={leadId:context.leadId,label,action:"lead_labeled"};
   }else throw Error("Unsupported action for live automation");
   await e.DB.prepare("UPDATE automation_runs SET status='success',result_json=?,finished_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(JSON.stringify(result),runId,tenantId).run();
   outcomes.push({workflowId:wf.id,status:"success"});
  }catch(ex){
   const exists=await e.DB.prepare("SELECT id FROM automation_runs WHERE id=?").bind(runId).first();
   if(!exists)await e.DB.prepare("INSERT INTO automation_runs(id,tenant_id,workflow_id,trigger_type,event_ref,status,error_message,finished_at) VALUES(?,?,?,?,?,'failed',?,CURRENT_TIMESTAMP)").bind(runId,tenantId,wf.id,triggerType,eventRef,String(ex.message||ex).slice(0,500)).run();
   else await e.DB.prepare("UPDATE automation_runs SET status='failed',error_message=?,finished_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(String(ex.message||ex).slice(0,500),runId,tenantId).run();
   outcomes.push({workflowId:wf.id,status:"failed",error:String(ex.message||ex)});
  }
 }
 return outcomes;
}
export default {async fetch(r,env){try{const u=new URL(r.url),p=u.pathname;const e={...env,DB:env.DB.withSession("first-primary")};if(r.method==="OPTIONS")return new Response(null,{status:204,headers:{"access-control-allow-origin":e.APP_ORIGIN||u.origin,"access-control-allow-credentials":"true","access-control-allow-methods":"GET,POST,PATCH,OPTIONS","access-control-allow-headers":"Content-Type"}});if(p.startsWith("/api/")&&r.method!=="GET"){const o=r.headers.get("origin");if(o&&o!==(e.APP_ORIGIN||u.origin))return err("Origin denied",403)}if(p==="/health"&&r.method==="GET"){const check=await e.DB.prepare("SELECT 1 AS ok").run();return j({ok:check.results?.[0]?.ok===1,service:"sougo-connect-api",database:"reachable",region:check.meta?.served_by_region||null,servedByPrimary:check.meta?.served_by_primary??null})}

// Public Meta WhatsApp webhook: verification + signed event ingestion.
if(p==="/webhooks/whatsapp"&&r.method==="GET"){
 const mode=u.searchParams.get("hub.mode"),token=u.searchParams.get("hub.verify_token"),challenge=u.searchParams.get("hub.challenge");
 if(mode==="subscribe"&&e.WHATSAPP_VERIFY_TOKEN&&eq(token||"",e.WHATSAPP_VERIFY_TOKEN)&&challenge)return new Response(challenge,{status:200,headers:{"content-type":"text/plain","cache-control":"no-store"}});
 return new Response("Webhook verification failed",{status:403});
}
if(p==="/webhooks/whatsapp"&&r.method==="POST"){
 if(!e.WHATSAPP_APP_SECRET)return err("Webhook app secret is not configured",503);
 const raw=await r.text();if(raw.length>1000000)return err("Webhook payload too large",413);
 const signature=r.headers.get("x-hub-signature-256")||"";
 const key=await crypto.subtle.importKey("raw",enc.encode(e.WHATSAPP_APP_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(raw)));
 const expected="sha256="+Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("");
 if(!eq(signature,expected))return err("Invalid webhook signature",401);
 let payload;try{payload=JSON.parse(raw)}catch{return err("Invalid JSON payload")}
 if(payload.object!=="whatsapp_business_account")return j({ok:true,ignored:true});
 for(const entry of payload.entry||[]){
  for(const change of entry.changes||[]){
   if(change.field!=="messages")continue;
   const value=change.value||{},phoneId=String(value.metadata?.phone_number_id||"");
   if(!phoneId)continue;
   const channel=await e.DB.prepare("SELECT tenant_id FROM whatsapp_channels WHERE phone_number_id=? AND status='active'").bind(phoneId).first();
   if(!channel)continue;
   const tid=channel.tenant_id;
   for(const msg of value.messages||[]){
    const waId=String(msg.from||"");if(!waId||!msg.id)continue;
    const exists=await e.DB.prepare("SELECT id FROM messages WHERE provider_message_id=? AND tenant_id=?").bind(msg.id,tid).first();if(exists)continue;
    const profile=(value.contacts||[]).find(c=>String(c.wa_id||"")===waId)?.profile?.name||null;
    await e.DB.prepare("INSERT INTO whatsapp_customer_profiles(id,tenant_id,wa_id,profile_name) VALUES(?,?,?,?) ON CONFLICT(tenant_id,wa_id) DO UPDATE SET profile_name=COALESCE(excluded.profile_name,whatsapp_customer_profiles.profile_name),updated_at=CURRENT_TIMESTAMP").bind(crypto.randomUUID(),tid,waId,profile).run();
    let conversation=await e.DB.prepare("SELECT id FROM conversations WHERE tenant_id=? AND provider='whatsapp' AND external_contact_id=? LIMIT 1").bind(tid,waId).first();
    if(!conversation){const cid=crypto.randomUUID();await e.DB.prepare("INSERT INTO conversations(id,tenant_id,provider,external_contact_id,contact_name,status,last_message_at) VALUES(?,?,'whatsapp',?,?,'open',CURRENT_TIMESTAMP)").bind(cid,tid,waId,profile).run();conversation={id:cid}}
    const bodyText=msg.text?.body||msg.button?.text||msg.interactive?.button_reply?.title||msg.interactive?.list_reply?.title||("["+String(msg.type||"message")+"]");
    await e.DB.prepare("INSERT INTO messages(id,tenant_id,conversation_id,direction,body,provider_message_id,delivery_status) VALUES(?,?,?,'inbound',?,?,'received')").bind(crypto.randomUUID(),tid,conversation.id,String(bodyText).slice(0,4000),String(msg.id)).run();
    await e.DB.prepare("UPDATE conversations SET contact_name=COALESCE(?,contact_name),last_message_at=CURRENT_TIMESTAMP,status='open' WHERE id=? AND tenant_id=?").bind(profile,conversation.id,tid).run();
    await runAutomationEvent(e,tid,"whatsapp_inbound",String(msg.id),{conversationId:conversation.id,waId});
   }
   for(const status of value.statuses||[]){
    if(status.id)await e.DB.prepare("UPDATE messages SET delivery_status=? WHERE provider_message_id=?").bind(String(status.status||"unknown"),String(status.id)).run();
   }
  }
 }
 return j({ok:true});
}

if(p==="/api/health")return j({ok:true,service:"SouGo Connect API"});
if(p==="/api/auth/bootstrap"&&r.method==="POST"){if(!e.BOOTSTRAP_SECRET||!e.SESSION_SECRET)return err("Server secrets not configured",503);const x=await body(r);if(!eq(String(x.bootstrapSecret||""),e.BOOTSTRAP_SECRET))return err("Invalid bootstrap secret",403);if(!emailOk(x.email)||typeof x.password!=="string"||x.password.length<14||typeof x.name!=="string"||x.name.trim().length<2)return err("Use valid details and a password of at least 14 characters");if(await e.DB.prepare("SELECT id FROM users WHERE role='super_admin' LIMIT 1").first())return err("Bootstrap already completed",409);const id=crypto.randomUUID();await e.DB.prepare("INSERT INTO users(id,email,name,password_hash,role,status) VALUES(?,?,?,?, 'super_admin','active')").bind(id,x.email.toLowerCase().trim(),x.name.trim(),await hash(x.password)).run();return j({ok:true,token:await session({id,role:"super_admin"},e)},201)}
if(p==="/api/auth/login"&&r.method==="POST"){const x=await body(r);if(!emailOk(x.email)||typeof x.password!=="string")return err("Invalid email or password",401);const u=await e.DB.prepare("SELECT id,email,name,password_hash,role,status FROM users WHERE email=?").bind(x.email.toLowerCase().trim()).first();if(!u||u.status!=="active"||!await verify(x.password,u.password_hash))return err("Invalid email or password",401);return j({ok:true,token:await session(u,e)})}
if(p==="/api/auth/logout"&&r.method==="POST")return j({ok:true});
if(p==="/api/auth/me"){const u=await auth(r,e);return u?j({user:u}):err("Authentication required",401)}
if(p.startsWith("/api/admin/")){const u=await auth(r,e);if(!u)return err("Authentication required",401);if(u.role!=="super_admin")return err("Forbidden",403);
if(p==="/api/admin/overview"){const [a,b,c]=await Promise.all([e.DB.prepare("SELECT COUNT(*) n FROM tenants").first(),e.DB.prepare("SELECT COUNT(*) n FROM tenants WHERE status='active'").first(),e.DB.prepare("SELECT COUNT(*) n FROM users").first()]);return j({metrics:{tenants:a.n,activeTenants:b.n,users:c.n}})}
if(p==="/api/admin/tenants"&&r.method==="GET"){const q=await e.DB.prepare("SELECT t.id,t.name,t.slug,t.status,t.brand_mode,t.created_at,COUNT(DISTINCT m.user_id) members FROM tenants t LEFT JOIN memberships m ON m.tenant_id=t.id GROUP BY t.id ORDER BY t.created_at DESC LIMIT 100").all();return j({tenants:q.results||[]})}
if(p==="/api/admin/tenants"&&r.method==="POST"){const x=await body(r),name=String(x.name||"").trim(),slug=String(x.slug||"").toLowerCase().trim();if(name.length<2||name.length>100||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))return err("Valid business name and slug required");const id=crypto.randomUUID();try{await e.DB.batch([e.DB.prepare("INSERT INTO tenants(id,name,slug,status,brand_mode) VALUES(?,?,?,'active',?)").bind(id,name,slug,x.brandMode==="white_label"?"white_label":"sougo"),...["crm","whatsapp","automation","team","analytics","billing","integrations"].map(k=>e.DB.prepare("INSERT INTO tenant_modules(tenant_id,module_key,enabled) VALUES(?,?,?)").bind(id,k,k==="crm"||k==="team"?1:0))]);}catch{return err("Workspace could not be created; slug may already exist",409)}return j({ok:true,tenant:{id,name,slug,status:"active"}},201)}
const m=p.match(/^\/api\/admin\/tenants\/([0-9a-f-]+)\/status$/i);if(m&&r.method==="PATCH"){const x=await body(r);if(!["active","suspended"].includes(x.status))return err("Invalid status");const q=await e.DB.prepare("UPDATE tenants SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(x.status,m[1]).run();return q.meta.changes?j({ok:true}):err("Tenant not found",404)}}


if(p.startsWith("/api/automation/")){
 const u=await auth(r,e);if(!u)return err("Authentication required",401);
 if(u.role!=="super_admin"&&!["tenant_admin","manager"].includes(u.tenantRole))return err("Workspace Admin or Manager access required",403);
 const url=new URL(r.url),x=(r.method==="POST"||r.method==="PATCH")?await body(r):{};
 const tid=u.role==="super_admin"?String(url.searchParams.get("tenantId")||x.tenantId||""):u.tenantId;
 if(!tid||(u.role!=="super_admin"&&tid!==u.tenantId))return err("Workspace access denied",403);
 const tenant=await e.DB.prepare("SELECT id FROM tenants WHERE id=? AND status='active'").bind(tid).first();if(!tenant)return err("Workspace not found",404);
 const enabled=await e.DB.prepare("SELECT enabled FROM tenant_modules WHERE tenant_id=? AND module_key='automation'").bind(tid).first();if(enabled?.enabled!==1)return err("Automation module is disabled for this workspace",403);
 if(p.startsWith("/api/automation/runs/")&&p.endsWith("/retry")&&r.method==="POST"){const rm=p.match(/^\/api\/automation\/runs\/([0-9a-f-]+)\/retry$/i);if(!rm)return err("Invalid run ID");const failed=await e.DB.prepare("SELECT id,workflow_id,trigger_type,event_ref,status FROM automation_runs WHERE id=? AND tenant_id=?").bind(rm[1],tid).first();if(!failed)return err("Run not found",404);if(failed.status!=="failed")return err("Only failed runs can be retried");const wf=await e.DB.prepare("SELECT id FROM automation_workflows WHERE id=? AND tenant_id=? AND status='active'").bind(failed.workflow_id,tid).first();if(!wf)return err("Activate the workflow before retrying");await e.DB.prepare("DELETE FROM automation_runs WHERE id=? AND tenant_id=?").bind(failed.id,tid).run();let ctx={};if(failed.trigger_type==="lead_created")ctx={leadId:failed.event_ref};else if(failed.trigger_type==="lead_stage_changed")ctx={leadId:String(failed.event_ref||"").split(":")[0]};else if(failed.trigger_type==="whatsapp_inbound"){const msg=await e.DB.prepare("SELECT conversation_id FROM messages WHERE provider_message_id=? AND tenant_id=?").bind(failed.event_ref,tid).first();if(!msg)return err("Original WhatsApp event is no longer available");ctx={conversationId:msg.conversation_id}}const result=await runAutomationEvent(e,tid,failed.trigger_type,failed.event_ref,ctx);return j({ok:true,result})}
 if(p==="/api/automation/runs"&&r.method==="GET"){const q=await e.DB.prepare("SELECT r.id,r.workflow_id,w.name AS workflow_name,r.trigger_type,r.event_ref,r.status,r.result_json,r.error_message,r.started_at,r.finished_at FROM automation_runs r JOIN automation_workflows w ON w.id=r.workflow_id WHERE r.tenant_id=? ORDER BY r.started_at DESC LIMIT 100").bind(tid).all();return j({runs:q.results||[]})}
 if(p==="/api/automation/workflows"&&r.method==="GET"){const q=await e.DB.prepare("SELECT id,name,description,trigger_type,action_type,config_json,status,created_at,updated_at FROM automation_workflows WHERE tenant_id=? ORDER BY created_at DESC LIMIT 100").bind(tid).all();return j({workflows:q.results||[]})}
 if(p==="/api/automation/workflows"&&r.method==="POST"){
  const name=String(x.name||"").trim(),description=String(x.description||"").trim(),trigger=String(x.triggerType||""),action=String(x.actionType||"");
  if(name.length<3||name.length>100)return err("Workflow name must be 3–100 characters");
  if(!["lead_created","lead_stage_changed","whatsapp_inbound","task_due"].includes(trigger))return err("Choose a supported trigger");
  if(!["create_task","assign_lead","send_whatsapp_template","add_lead_label"].includes(action))return err("Choose a supported action");
  const config={assigneeId:x.assigneeId?String(x.assigneeId):null,taskTitle:String(x.taskTitle||"").slice(0,120),messageTemplate:String(x.messageTemplate||"").slice(0,1000),label:String(x.label||"").slice(0,40)};
  const conditionField=String(x.conditionField||"");const conditionOperator=String(x.conditionOperator||"equals");const conditionValue=String(x.conditionValue||"").slice(0,120);if(conditionField&&!["status","source","label"].includes(conditionField))return err("Invalid condition field");if(conditionField&&!["equals","not_equals","contains"].includes(conditionOperator))return err("Invalid condition operator");if(conditionField&&!conditionValue)return err("Enter a value for the condition");config.condition=conditionField?{field:conditionField,operator:conditionOperator,value:conditionValue}:null;if(conditionField&&!["lead_created","lead_stage_changed"].includes(trigger))return err("Lead-field conditions require a lead trigger");
  if(action==="create_task"&&!config.taskTitle)return err("Enter a task title for the create-task action");
  if(action==="send_whatsapp_template"&&!config.messageTemplate)return err("Add a message template before saving");
  const id=crypto.randomUUID();await e.DB.prepare("INSERT INTO automation_workflows(id,tenant_id,name,description,trigger_type,action_type,config_json,status,created_by) VALUES(?,?,?,?,?,?,?,'draft',?)").bind(id,tid,name,description||null,trigger,action,JSON.stringify(config),u.id).run();return j({ok:true,workflow:{id,name,description,trigger_type:trigger,action_type:action,config_json:JSON.stringify(config),status:"draft"}},201)
 }
 const wm=p.match(/^\/api\/automation\/workflows\/([0-9a-f-]+)$/i);
 if(wm&&r.method==="PATCH"){
  const status=String(x.status||"");if(!["draft","paused","active"].includes(status))return err("Invalid workflow status");
  if(status==="active"){const wf=await e.DB.prepare("SELECT trigger_type,action_type,config_json FROM automation_workflows WHERE id=? AND tenant_id=?").bind(wm[1],tid).first();if(!wf)return err("Workflow not found",404);if(!["lead_created","lead_stage_changed","whatsapp_inbound"].includes(wf.trigger_type))return err("This trigger is not supported by the live runner yet");if(!["create_task","assign_lead","add_lead_label"].includes(wf.action_type))return err("This action is not supported by the live runner yet");let c={};try{c=JSON.parse(wf.config_json||"{}")}catch{}if(wf.action_type==="create_task"&&!String(c.taskTitle||"").trim())return err("Task title is required");if(wf.action_type==="assign_lead"&&(!c.assigneeId||!await e.DB.prepare("SELECT user_id FROM memberships WHERE tenant_id=? AND user_id=? AND status='active'").bind(tid,String(c.assigneeId)).first()))return err("Choose an active workspace assignee");if(wf.action_type==="add_lead_label"&&!String(c.label||"").trim())return err("Lead label is required");}
  const q=await e.DB.prepare("UPDATE automation_workflows SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(status,wm[1],tid).run();return q.meta.changes?j({ok:true}):err("Workflow not found",404)
  
 }
 if(wm&&r.method==="DELETE"){const q=await e.DB.prepare("DELETE FROM automation_workflows WHERE id=? AND tenant_id=?").bind(wm[1],tid).run();return q.meta.changes?j({ok:true}):err("Workflow not found",404)}
 return err("Automation endpoint not found",404);
}

if(p.startsWith("/api/team/")){
 const u=await auth(r,e);if(!u)return err("Authentication required",401);
 if(u.role!=="super_admin")return err("Super Admin access required",403);
 const url=new URL(r.url),tid=String(url.searchParams.get("tenantId")||"");
 if(!tid)return err("Select a workspace",400);
 const tenant=await e.DB.prepare("SELECT id FROM tenants WHERE id=? AND status='active'").bind(tid).first();if(!tenant)return err("Workspace not found",404);
 const enabled=await e.DB.prepare("SELECT enabled FROM tenant_modules WHERE tenant_id=? AND module_key='team'").bind(tid).first();
 if(enabled?.enabled!==1)return err("Team module is disabled for this workspace",403);
 if(p==="/api/team/members"&&r.method==="GET"){
  const q=await e.DB.prepare("SELECT m.id AS membership_id,u.id AS user_id,u.name,u.email,u.status AS account_status,m.role AS team_role,m.status AS membership_status,m.created_at FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.tenant_id=? ORDER BY m.created_at DESC").bind(tid).all();
  return j({members:q.results||[]});
 }
 if(p==="/api/team/members"&&r.method==="POST"){
  const x=await body(r),name=String(x.name||"").trim(),email=String(x.email||"").trim().toLowerCase(),password=String(x.password||""),role=String(x.role||"agent");
  if(name.length<2||name.length>120||!emailOk(email))return err("Enter a valid name and email");
  if(password.length<14||password.length>200)return err("Password must be at least 14 characters");
  if(!["tenant_admin","manager","agent"].includes(role))return err("Choose a valid team role");
  const existing=await e.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();if(existing)return err("An account with this email already exists",409);
  const uid=crypto.randomUUID(),mid=crypto.randomUUID();
  try{await e.DB.batch([
   e.DB.prepare("INSERT INTO users(id,email,name,password_hash,role,status) VALUES(?,?,?,?, 'agent','active')").bind(uid,email,name,await hash(password)),
   e.DB.prepare("INSERT INTO memberships(id,tenant_id,user_id,role,status) VALUES(?,?,?,?,'active')").bind(mid,tid,uid,role),
   e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'team.member.created','user',?)").bind(crypto.randomUUID(),u.id,tid,uid)
  ])}catch{return err("Could not add team member. Check whether the email is already in use.",409)}
  return j({ok:true,member:{membership_id:mid,user_id:uid,name,email,team_role:role,membership_status:"active",account_status:"active"}},201);
 }
 const mm=p.match(/^\/api\/team\/members\/([0-9a-f-]+)$/i);
 if(mm&&r.method==="PATCH"){
  const x=await body(r),role=String(x.role||""),status=String(x.status||"");
  const found=await e.DB.prepare("SELECT m.id,m.user_id FROM memberships m WHERE m.id=? AND m.tenant_id=?").bind(mm[1],tid).first();if(!found)return err("Team member not found",404);
  if(role&&!["tenant_admin","manager","agent"].includes(role))return err("Invalid team role");
  if(status&&!["active","suspended"].includes(status))return err("Invalid member status");
  if(role)await e.DB.prepare("UPDATE memberships SET role=? WHERE id=? AND tenant_id=?").bind(role,mm[1],tid).run();
  if(status){await e.DB.prepare("UPDATE memberships SET status=? WHERE id=? AND tenant_id=?").bind(status,mm[1],tid).run();const other=await e.DB.prepare("SELECT COUNT(*) n FROM memberships WHERE user_id=? AND status='active'").bind(found.user_id).first();if(other.n===0)await e.DB.prepare("UPDATE users SET status=? WHERE id=? AND role!='super_admin'").bind(status,found.user_id).run();else await e.DB.prepare("UPDATE users SET status='active' WHERE id=? AND role!='super_admin'").bind(found.user_id).run()}
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'team.member.updated','user',?)").bind(crypto.randomUUID(),u.id,tid,found.user_id).run();
  return j({ok:true});
 }
 if(mm&&r.method==="DELETE"){
  const found=await e.DB.prepare("SELECT user_id FROM memberships WHERE id=? AND tenant_id=?").bind(mm[1],tid).first();if(!found)return err("Team member not found",404);
  await e.DB.prepare("DELETE FROM memberships WHERE id=? AND tenant_id=?").bind(mm[1],tid).run();
  const remaining=await e.DB.prepare("SELECT COUNT(*) n FROM memberships WHERE user_id=? AND status='active'").bind(found.user_id).first();
  if(remaining.n===0)await e.DB.prepare("UPDATE users SET status='suspended' WHERE id=? AND role!='super_admin'").bind(found.user_id).run();
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'team.member.removed','user',?)").bind(crypto.randomUUID(),u.id,tid,found.user_id).run();return j({ok:true});
 }
 return err("Not found",404);
}


if(p.startsWith("/api/tasks")){
 const u=await auth(r,e);if(!u)return err("Authentication required",401);
 const url=new URL(r.url),x=(r.method==="GET"||r.method==="DELETE")?{}:await body(r);
 const tid=u.role==="super_admin"?String(x.tenantId||url.searchParams.get("tenantId")||""):u.tenantId;
 if(!tid)return err("Select a workspace",400);
 if(u.role!=="super_admin"&&tid!==u.tenantId)return err("Workspace access denied",403);
 const tenant=await e.DB.prepare("SELECT id FROM tenants WHERE id=? AND status='active'").bind(tid).first();if(!tenant)return err("Workspace not found",404);
 const mod=await e.DB.prepare("SELECT enabled FROM tenant_modules WHERE tenant_id=? AND module_key='crm'").bind(tid).first();if(mod?.enabled!==1)return err("CRM module is disabled",403);
 const canWrite=u.role==="super_admin"||u.tenantRole==="tenant_admin"||u.tenantRole==="manager";
 if(p==="/api/tasks/assignees"&&r.method==="GET"){const q=await e.DB.prepare("SELECT u.id AS user_id,u.name,m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.tenant_id=? AND m.status='active' AND u.status='active' ORDER BY u.name").bind(tid).all();return j({members:q.results||[]})}
 if(p==="/api/tasks"&&r.method==="GET"){
  const status=url.searchParams.get("status")||"all",mine=url.searchParams.get("mine")==="1";
  const clauses=["t.tenant_id=?"],args=[tid];
  if(status!=="all"){clauses.push("t.status=?");args.push(status)}
  if(mine&&u.role!=="super_admin"){clauses.push("t.assigned_user_id=?");args.push(u.id)}
  const q=await e.DB.prepare("SELECT t.id,t.tenant_id,t.title,t.description,t.status,t.priority,t.due_at,t.assigned_user_id,t.related_lead_id,t.created_by,t.created_at,t.updated_at,u.name AS assigned_name,creator.name AS created_by_name,l.name AS lead_name FROM tasks t LEFT JOIN users u ON u.id=t.assigned_user_id LEFT JOIN users creator ON creator.id=t.created_by LEFT JOIN leads l ON l.id=t.related_lead_id WHERE "+clauses.join(" AND ")+" ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, t.due_at IS NULL, t.due_at ASC LIMIT 200").bind(...args).all();
  return j({tasks:q.results||[]});
 }
 if(p==="/api/tasks"&&r.method==="POST"){
  if(!canWrite)return err("Only Managers and Workspace Admins can create tasks",403);
  const title=String(x.title||"").trim(),description=String(x.description||"").trim(),priority=String(x.priority||"normal"),status="open",due=x.dueAt?new Date(x.dueAt):null;
  if(title.length<2||title.length>180)return err("Task title must be 2–180 characters");
  if(!["low","normal","high","urgent"].includes(priority))return err("Invalid priority");
  if(due&&Number.isNaN(due.getTime()))return err("Enter a valid due date");
  const assigned=x.assignedUserId?String(x.assignedUserId):null;
  if(assigned){const m=await e.DB.prepare("SELECT user_id FROM memberships WHERE tenant_id=? AND user_id=? AND status='active'").bind(tid,assigned).first();if(!m)return err("Assigned team member is not active in this workspace")}
  const lead=x.relatedLeadId?String(x.relatedLeadId):null;
  if(lead){const l=await e.DB.prepare("SELECT id FROM leads WHERE id=? AND tenant_id=?").bind(lead,tid).first();if(!l)return err("Related lead not found")}
  const id=crypto.randomUUID();
  await e.DB.prepare("INSERT INTO tasks(id,tenant_id,title,description,status,priority,due_at,assigned_user_id,related_lead_id,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id,tid,title,description||null,status,priority,due?due.toISOString():null,assigned,lead,u.id).run();
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'task.created','task',?)").bind(crypto.randomUUID(),u.id,tid,id).run();
  return j({ok:true,id},201);
 }
 const mt=p.match(/^\/api\/tasks\/([0-9a-f-]+)$/i);
 if(mt&&r.method==="PATCH"){
  const found=await e.DB.prepare("SELECT id,assigned_user_id FROM tasks WHERE id=? AND tenant_id=?").bind(mt[1],tid).first();if(!found)return err("Task not found",404);
  if(x.status!==undefined&&Object.keys(x).every(k=>["tenantId","status"].includes(k))){if(!["open","in_progress","completed","cancelled"].includes(x.status))return err("Invalid task status");if(!canWrite&&found.assigned_user_id!==u.id)return err("You can only update tasks assigned to you",403);await e.DB.prepare("UPDATE tasks SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(x.status,mt[1],tid).run();return j({ok:true});}
  if(!canWrite){
   if(found.assigned_user_id!==u.id||Object.keys(x).some(k=>k!=="status")||!["open","in_progress","completed"].includes(x.status))return err("You can only update the status of tasks assigned to you",403);
   await e.DB.prepare("UPDATE tasks SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(x.status,mt[1],tid).run();
  }else{
   const title=x.title===undefined?undefined:String(x.title).trim(),status=x.status===undefined?undefined:String(x.status),priority=x.priority===undefined?undefined:String(x.priority),due=x.dueAt===undefined?undefined:(x.dueAt?new Date(x.dueAt):null),assigned=x.assignedUserId===undefined?undefined:(x.assignedUserId?String(x.assignedUserId):null);
   if(title!==undefined&&(title.length<2||title.length>180))return err("Task title must be 2–180 characters");
   if(status!==undefined&&!["open","in_progress","completed","cancelled"].includes(status))return err("Invalid task status");
   if(priority!==undefined&&!["low","normal","high","urgent"].includes(priority))return err("Invalid priority");
   if(due instanceof Date&&Number.isNaN(due.getTime()))return err("Enter a valid due date");
   if(assigned){const m=await e.DB.prepare("SELECT user_id FROM memberships WHERE tenant_id=? AND user_id=? AND status='active'").bind(tid,assigned).first();if(!m)return err("Assigned team member is not active in this workspace")}
   const lead=x.relatedLeadId?String(x.relatedLeadId):null;if(lead&&!await e.DB.prepare("SELECT id FROM leads WHERE id=? AND tenant_id=?").bind(lead,tid).first())return err("Related lead not found");
   await e.DB.prepare("UPDATE tasks SET title=COALESCE(?,title),description=COALESCE(?,description),status=COALESCE(?,status),priority=COALESCE(?,priority),due_at=CASE WHEN ?=1 THEN ? ELSE due_at END,assigned_user_id=CASE WHEN ?=1 THEN ? ELSE assigned_user_id END,related_lead_id=CASE WHEN ?=1 THEN ? ELSE related_lead_id END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(title??null,x.description===undefined?null:String(x.description).slice(0,3000)||null,status??null,priority??null,x.dueAt===undefined?0:1,due?due.toISOString():null,x.assignedUserId===undefined?0:1,assigned,x.relatedLeadId===undefined?0:1,lead,mt[1],tid).run();
  }
  return j({ok:true});
 }
 if(mt&&r.method==="DELETE"){
  if(u.role!=="super_admin"&&u.tenantRole!=="tenant_admin")return err("Workspace Admin access required to delete tasks",403);
  await e.DB.prepare("DELETE FROM tasks WHERE id=? AND tenant_id=?").bind(mt[1],tid).run();return j({ok:true});
 }
 return err("Not found",404);
}

if(p.startsWith("/api/crm/")){
 const u=await auth(r,e);if(!u)return err("Authentication required",401);
 const resolveTenant=async supplied=>{let tid=u.role==="super_admin"?String(supplied||""):u.tenantId;if(!tid)return null;const t=await e.DB.prepare("SELECT id,status FROM tenants WHERE id=?").bind(tid).first();if(!t||t.status!=="active")return null;if(u.role!=="super_admin"&&tid!==u.tenantId)return null;const mod=await e.DB.prepare("SELECT enabled FROM tenant_modules WHERE tenant_id=? AND module_key='crm'").bind(tid).first();return mod?.enabled===1?tid:null};
 const url=new URL(r.url);
 const canWrite=u.role==="super_admin"||u.tenantRole==="tenant_admin"||u.tenantRole==="manager";
 const canDelete=u.role==="super_admin"||u.tenantRole==="tenant_admin";
 if(p==="/api/crm/leads"&&r.method==="GET"){
  const tid=await resolveTenant(url.searchParams.get("tenantId"));if(!tid)return err("CRM workspace unavailable or disabled",403);
  const status=url.searchParams.get("status")||"all",q=(url.searchParams.get("q")||"").trim().slice(0,100);
  const limit=Math.min(100,Math.max(1,Number(url.searchParams.get("limit")||50)));
  const rows=await e.DB.prepare("SELECT id,name,email,phone,source,service_key,status,assigned_user_id,notes,follow_up_at,created_at,updated_at FROM leads WHERE tenant_id=? AND (?='all' OR status=?) AND (?='' OR name LIKE '%'||?||'%' OR email LIKE '%'||?||'%' OR phone LIKE '%'||?||'%') ORDER BY created_at DESC LIMIT ?").bind(tid,status,status,q,q,q,q,limit).all();
  return j({leads:rows.results||[]});
 }
 if(p==="/api/crm/summary"&&r.method==="GET"){
  const tid=await resolveTenant(url.searchParams.get("tenantId"));if(!tid)return err("CRM workspace unavailable or disabled",403);
  const rows=await e.DB.prepare("SELECT status,COUNT(*) AS total FROM leads WHERE tenant_id=? GROUP BY status").bind(tid).all();
  const counts={new:0,contacted:0,qualified:0,converted:0,lost:0};for(const x of rows.results||[])if(Object.hasOwn(counts,x.status))counts[x.status]=x.total;
  return j({counts,total:Object.values(counts).reduce((a,b)=>a+b,0)});
 }
 if(p==="/api/crm/leads"&&r.method==="POST"){
  if(!canWrite)return err("Your workspace role is read-only for CRM changes",403);
  const x=await body(r),tid=await resolveTenant(x.tenantId);if(!tid)return err("CRM workspace unavailable or disabled",403);
  const name=String(x.name||"").trim(),email=x.email?String(x.email).trim().toLowerCase():null,phone=x.phone?String(x.phone).trim():null,status=x.status||"new";
  if(name.length<2||name.length>120)return err("Lead name must be 2–120 characters");
  if(email&&!emailOk(email))return err("Enter a valid email address");
  if(phone&&phone.length>40)return err("Phone number is too long");
  if(!["new","contacted","qualified","converted","lost"].includes(status))return err("Invalid lead status");
  const id=crypto.randomUUID();
  await e.DB.prepare("INSERT INTO leads(id,tenant_id,name,email,phone,source,service_key,status,notes,follow_up_at) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id,tid,name,email,phone,String(x.source||"").slice(0,80)||null,String(x.service||"").slice(0,100)||null,status,String(x.notes||"").slice(0,3000)||null,x.followUpAt?new Date(x.followUpAt).toISOString():null).run();
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'crm.lead.created','lead',?)").bind(crypto.randomUUID(),u.id,tid,id).run();
  await runAutomationEvent(e,tid,"lead_created",id,{leadId:id});
  return j({ok:true,lead:{id,name,email,phone,status}},201);
 }

 if(p==="/api/crm/contacts"&&r.method==="GET"){
  const tid=await resolveTenant(url.searchParams.get("tenantId"));if(!tid)return err("CRM workspace unavailable or disabled",403);
  const q=(url.searchParams.get("q")||"").trim().slice(0,100);
  const rows=await e.DB.prepare("SELECT c.id,c.name,c.email,c.phone,c.company,c.notes,c.source_lead_id,c.created_at,c.updated_at,(SELECT COUNT(*) FROM contact_activities a WHERE a.tenant_id=c.tenant_id AND a.contact_id=c.id) AS activity_count FROM contacts c WHERE c.tenant_id=? AND (?='' OR c.name LIKE '%'||?||'%' OR c.email LIKE '%'||?||'%' OR c.phone LIKE '%'||?||'%' OR c.company LIKE '%'||?||'%') ORDER BY c.name COLLATE NOCASE LIMIT 200").bind(tid,q,q,q,q,q).all();
  return j({contacts:rows.results||[]});
 }
 if(p==="/api/crm/contacts"&&r.method==="POST"){
  if(!canWrite)return err("Your workspace role is read-only for CRM changes",403);
  const x=await body(r),tid=await resolveTenant(x.tenantId);if(!tid)return err("CRM workspace unavailable or disabled",403);
  const name=String(x.name||"").trim(),email=x.email?String(x.email).trim().toLowerCase():null,phone=String(x.phone||"").trim()||null;
  if(name.length<2||name.length>120)return err("Contact name must be 2–120 characters");
  if(email&&!emailOk(email))return err("Enter a valid email address");
  if(phone&&phone.length>40)return err("Phone number is too long");
  const id=crypto.randomUUID();
  await e.DB.prepare("INSERT INTO contacts(id,tenant_id,name,email,phone,company,notes) VALUES(?,?,?,?,?,?,?)").bind(id,tid,name,email,phone,String(x.company||"").slice(0,120)||null,String(x.notes||"").slice(0,3000)||null).run();
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'crm.contact.created','contact',?)").bind(crypto.randomUUID(),u.id,tid,id).run();
  return j({ok:true,contact:{id,name,email,phone}},201);
 }
 const contactMatch=p.match(new RegExp("^/api/crm/contacts/([0-9a-f-]+)$","i"));
 if(contactMatch&&(r.method==="PATCH"||r.method==="DELETE")){
  if(r.method==="DELETE"&&!canDelete)return err("Only Workspace Admins can delete CRM records",403);
  if(r.method==="PATCH"&&!canWrite)return err("Your workspace role is read-only for CRM changes",403);
  const id=contactMatch[1],x=r.method==="PATCH"?await body(r):{},tid=await resolveTenant(x.tenantId||url.searchParams.get("tenantId"));if(!tid)return err("CRM workspace unavailable or disabled",403);
  const found=await e.DB.prepare("SELECT id FROM contacts WHERE id=? AND tenant_id=?").bind(id,tid).first();if(!found)return err("Contact not found",404);
  if(r.method==="DELETE"){await e.DB.prepare("DELETE FROM contacts WHERE id=? AND tenant_id=?").bind(id,tid).run();await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'crm.contact.deleted','contact',?)").bind(crypto.randomUUID(),u.id,tid,id).run();return j({ok:true})}
  const name=String(x.name||"").trim(),email=x.email?String(x.email).trim().toLowerCase():null;if(name.length<2||name.length>120)return err("Contact name must be 2–120 characters");if(email&&!emailOk(email))return err("Enter a valid email address");
  await e.DB.prepare("UPDATE contacts SET name=?,email=?,phone=?,company=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(name,email,String(x.phone||"").slice(0,40)||null,String(x.company||"").slice(0,120)||null,String(x.notes||"").slice(0,3000)||null,id,tid).run();
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'crm.contact.updated','contact',?)").bind(crypto.randomUUID(),u.id,tid,id).run();return j({ok:true});
 }
 const activityMatch=p.match(new RegExp("^/api/crm/contacts/([0-9a-f-]+)/activities$","i"));
 if(activityMatch){
  const id=activityMatch[1],x=r.method==="POST"?await body(r):{},tid=await resolveTenant(x.tenantId||url.searchParams.get("tenantId"));if(!tid)return err("CRM workspace unavailable or disabled",403);
  const found=await e.DB.prepare("SELECT id FROM contacts WHERE id=? AND tenant_id=?").bind(id,tid).first();if(!found)return err("Contact not found",404);
  if(r.method==="GET"){const rows=await e.DB.prepare("SELECT id,activity_type,body,created_at,created_by FROM contact_activities WHERE tenant_id=? AND contact_id=? ORDER BY created_at DESC LIMIT 100").bind(tid,id).all();return j({activities:rows.results||[]})}
  if(r.method==="POST"){
   if(!canWrite)return err("Your workspace role is read-only for CRM changes",403);
   const bodyText=String(x.body||"").trim(),type=String(x.type||"note");if(!bodyText||bodyText.length>3000)return err("Activity must be 1–3000 characters");if(!["note","call","email","meeting","whatsapp"].includes(type))return err("Invalid activity type");const aid=crypto.randomUUID();await e.DB.prepare("INSERT INTO contact_activities(id,tenant_id,contact_id,activity_type,body,created_by) VALUES(?,?,?,?,?,?)").bind(aid,tid,id,type,bodyText,u.id).run();return j({ok:true,id:aid},201)}
 }
 const convertMatch=p.match(new RegExp("^/api/crm/leads/([0-9a-f-]+)/convert$","i"));
 if(convertMatch&&r.method==="POST"){
  if(!canWrite)return err("Your workspace role is read-only for CRM changes",403);
  const x=await body(r),tid=await resolveTenant(x.tenantId);if(!tid)return err("CRM workspace unavailable or disabled",403);
  const lead=await e.DB.prepare("SELECT id,name,email,phone,source,notes,status FROM leads WHERE id=? AND tenant_id=?").bind(convertMatch[1],tid).first();if(!lead)return err("Lead not found",404);
  const existing=await e.DB.prepare("SELECT id FROM contacts WHERE tenant_id=? AND ((email IS NOT NULL AND email=?) OR (phone IS NOT NULL AND phone=?)) LIMIT 1").bind(tid,lead.email||"",lead.phone||"").first();
  if(existing)return err("A contact with this email or phone already exists",409);
  const id=crypto.randomUUID();await e.DB.prepare("INSERT INTO contacts(id,tenant_id,name,email,phone,notes,source_lead_id) VALUES(?,?,?,?,?,?,?)").bind(id,tid,lead.name,lead.email,lead.phone,lead.notes,lead.id).run();
  await e.DB.prepare("UPDATE leads SET status='converted',updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(lead.id,tid).run();
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'crm.lead.converted','contact',?)").bind(crypto.randomUUID(),u.id,tid,id).run();return j({ok:true,contactId:id},201);
 }
 const match=p.match(/^\/api\/crm\/leads\/([0-9a-f-]+)$/i);
 if(match&&(r.method==="PATCH"||r.method==="DELETE")){
  if(r.method==="DELETE"&&!canDelete)return err("Only Workspace Admins can delete CRM records",403);
  if(r.method==="PATCH"&&!canWrite)return err("Your workspace role is read-only for CRM changes",403);
  const x=r.method==="PATCH"?await body(r):{},tid=await resolveTenant(x.tenantId||url.searchParams.get("tenantId"));if(!tid)return err("CRM workspace unavailable or disabled",403);
  const id=match[1],existing=await e.DB.prepare("SELECT id FROM leads WHERE id=? AND tenant_id=?").bind(id,tid).first();if(!existing)return err("Lead not found",404);
  if(r.method==="DELETE"){await e.DB.prepare("DELETE FROM leads WHERE id=? AND tenant_id=?").bind(id,tid).run();await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'crm.lead.deleted','lead',?)").bind(crypto.randomUUID(),u.id,tid,id).run();return j({ok:true})}
  const allowed=["new","contacted","qualified","converted","lost"];const status=x.status;if(!allowed.includes(status))return err("Choose a valid lead status");
  const name=String(x.name||"").trim();if(name.length<2||name.length>120)return err("Lead name must be 2–120 characters");
  const email=x.email?String(x.email).trim().toLowerCase():null;if(email&&!emailOk(email))return err("Enter a valid email address");
  const oldLead=await e.DB.prepare("SELECT status FROM leads WHERE id=? AND tenant_id=?").bind(id,tid).first();
  await e.DB.prepare("UPDATE leads SET name=?,email=?,phone=?,source=?,service_key=?,status=?,notes=?,follow_up_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(name,email,String(x.phone||"").slice(0,40)||null,String(x.source||"").slice(0,80)||null,String(x.service||"").slice(0,100)||null,status,String(x.notes||"").slice(0,3000)||null,x.followUpAt?new Date(x.followUpAt).toISOString():null,id,tid).run();
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id) VALUES(?,?,?,'crm.lead.updated','lead',?)").bind(crypto.randomUUID(),u.id,tid,id).run();
  if(oldLead&&oldLead.status!==status)await runAutomationEvent(e,tid,"lead_stage_changed",id+":"+status,{leadId:id,newStatus:status});
  return j({ok:true});
 }
 return err("Not found",404);
}

if(p.startsWith("/api/whatsapp/")){
 const u=await auth(r,e);if(!u)return err("Authentication required",401);
 const url=new URL(r.url),x=(r.method==="POST"||r.method==="PATCH"||r.method==="PUT")?await body(r):{};
 const tid=u.role==="super_admin"?String(url.searchParams.get("tenantId")||x.tenantId||""):u.tenantId;
 if(!tid||(u.role!=="super_admin"&&tid!==u.tenantId))return err("Workspace access denied",403);
 const tenant=await e.DB.prepare("SELECT id FROM tenants WHERE id=? AND status='active'").bind(tid).first();if(!tenant)return err("Workspace not found",404);
 const mod=await e.DB.prepare("SELECT enabled FROM tenant_modules WHERE tenant_id=? AND module_key='whatsapp'").bind(tid).first();if(mod?.enabled!==1)return err("WhatsApp module is disabled",403);
 if(p==="/api/whatsapp/conversations"&&r.method==="GET"){
  const assignedOnly=u.role!=="super_admin"&&u.tenantRole==="agent";
  const rows=await e.DB.prepare("SELECT c.id,c.external_contact_id,c.contact_name,c.status,c.priority,c.label,c.assigned_user_id,au.name AS assigned_name,c.last_message_at,wp.display_name,wp.email AS customer_email,wp.company AS customer_company,wp.notes AS customer_notes,wp.profile_name,(SELECT body FROM messages m WHERE m.conversation_id=c.id AND m.tenant_id=c.tenant_id ORDER BY m.created_at DESC LIMIT 1) last_message,(SELECT direction FROM messages m WHERE m.conversation_id=c.id AND m.tenant_id=c.tenant_id ORDER BY m.created_at DESC LIMIT 1) last_direction FROM conversations c LEFT JOIN users au ON au.id=c.assigned_user_id LEFT JOIN whatsapp_customer_profiles wp ON wp.tenant_id=c.tenant_id AND wp.wa_id=c.external_contact_id WHERE c.tenant_id=? AND c.provider='whatsapp' AND (?=0 OR c.assigned_user_id=?) ORDER BY COALESCE(c.last_message_at,c.created_at) DESC LIMIT 200").bind(tid,assignedOnly?1:0,u.id).all();
  return j({conversations:rows.results||[]});
 }
 const profileMatch=p.match(/^\/api\/whatsapp\/conversations\/([0-9a-f-]+)$/i);
 if(profileMatch&&r.method==="PATCH"){
  const isAssignedAgent=u.role!=="super_admin"&&u.tenantRole==="agent";
  const conv=await e.DB.prepare("SELECT id,external_contact_id,assigned_user_id FROM conversations WHERE id=? AND tenant_id=? AND provider='whatsapp'").bind(profileMatch[1],tid).first();if(!conv)return err("Conversation not found",404);if(isAssignedAgent&&conv.assigned_user_id!==u.id)return err("You can update only conversations assigned to you",403);
  if(isAssignedAgent&&Object.keys(x).some(k=>!["priority","label"].includes(k)))return err("Agents can update only priority and label",403);
  const assigned=Object.prototype.hasOwnProperty.call(x,"assignedUserId")?(x.assignedUserId?String(x.assignedUserId):null):undefined;
  if(assigned!==undefined&&assigned){const member=await e.DB.prepare("SELECT user_id FROM memberships WHERE tenant_id=? AND user_id=? AND status='active'").bind(tid,assigned).first();if(!member)return err("Assigned team member is not active in this workspace")}
  if(assigned!==undefined)await e.DB.prepare("UPDATE conversations SET assigned_user_id=? WHERE id=? AND tenant_id=?").bind(assigned,conv.id,tid).run();
  const fields=["displayName","email","company","notes"],values={};
  const priority=Object.prototype.hasOwnProperty.call(x,"priority")?String(x.priority):undefined;
  const label=Object.prototype.hasOwnProperty.call(x,"label")?String(x.label):undefined;
  if(priority!==undefined&&!["low","normal","high","urgent"].includes(priority))return err("Invalid conversation priority");
  if(label!==undefined&&!["new_lead","interested","follow_up","customer","resolved"].includes(label))return err("Invalid conversation label");
  if(priority!==undefined||label!==undefined)await e.DB.prepare("UPDATE conversations SET priority=COALESCE(?,priority),label=COALESCE(?,label) WHERE id=? AND tenant_id=?").bind(priority||null,label||null,conv.id,tid).run();
  for(const field of fields)if(Object.prototype.hasOwnProperty.call(x,field)){const value=x[field]===null?"":String(x[field]).trim();if(value.length>(field==="notes"?3000:field==="email"?254:120))return err("Customer profile field is too long");values[field]=value||null}
  if(Object.keys(values).length){await e.DB.prepare("INSERT INTO whatsapp_customer_profiles(id,tenant_id,wa_id,display_name,email,company,notes) VALUES(?,?,?,?,?,?,?) ON CONFLICT(tenant_id,wa_id) DO UPDATE SET display_name=COALESCE(excluded.display_name,whatsapp_customer_profiles.display_name),email=COALESCE(excluded.email,whatsapp_customer_profiles.email),company=COALESCE(excluded.company,whatsapp_customer_profiles.company),notes=COALESCE(excluded.notes,whatsapp_customer_profiles.notes),updated_at=CURRENT_TIMESTAMP").bind(crypto.randomUUID(),tid,conv.external_contact_id,values.displayName||null,values.email||null,values.company||null,values.notes||null).run()}
  await e.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,tenant_id,action,target_type,target_id,metadata_json) VALUES(?,?,?,'whatsapp.conversation.updated','whatsapp_conversation',?,?)").bind(crypto.randomUUID(),u.id,tid,conv.id,JSON.stringify({assignedUserId:assigned===undefined?null:assigned,profileUpdated:Object.keys(values).length>0})).run();
  return j({ok:true});
 }
 if(p==="/api/whatsapp/quick-replies"&&r.method==="GET"){
  const q=await e.DB.prepare("SELECT id,title,body,created_at FROM whatsapp_quick_replies WHERE tenant_id=? ORDER BY title COLLATE NOCASE").bind(tid).all();return j({quickReplies:q.results||[]});
 }
 if(p==="/api/whatsapp/quick-replies"&&r.method==="POST"){
  if(u.role!=="super_admin"&&!["tenant_admin","manager"].includes(u.tenantRole))return err("Only Workspace Admins and Managers can create quick replies",403);
  const title=String(x.title||"").trim(),text=String(x.body||"").trim();if(title.length<2||title.length>80||!text||text.length>1000)return err("Enter a title and a reply of up to 1,000 characters");
  const id=crypto.randomUUID();await e.DB.prepare("INSERT INTO whatsapp_quick_replies(id,tenant_id,title,body,created_by) VALUES(?,?,?,?,?)").bind(id,tid,title,text,u.id).run();return j({ok:true,quickReply:{id,title,body:text}},201);
 }
 const quickReplyMatch=p.match(/^\/api\/whatsapp\/quick-replies\/([0-9a-f-]+)$/i);
 if(quickReplyMatch&&r.method==="DELETE"){
  if(u.role!=="super_admin"&&!["tenant_admin","manager"].includes(u.tenantRole))return err("Only Workspace Admins and Managers can delete quick replies",403);
  const q=await e.DB.prepare("DELETE FROM whatsapp_quick_replies WHERE id=? AND tenant_id=?").bind(quickReplyMatch[1],tid).run();return q.meta.changes?j({ok:true}):err("Quick reply not found",404);
 }
 if(p==="/api/whatsapp/assignees"&&r.method==="GET"){
  const q=await e.DB.prepare("SELECT u.id AS user_id,u.name,m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.tenant_id=? AND m.status='active' AND u.status='active' ORDER BY u.name").bind(tid).all();return j({members:q.results||[]});
 }
 const cm=p.match(/^\/api\/whatsapp\/conversations\/([0-9a-f-]+)\/messages$/i);
 if(cm&&r.method==="GET"){
  const conv=await e.DB.prepare("SELECT id,assigned_user_id FROM conversations WHERE id=? AND tenant_id=? AND provider='whatsapp'").bind(cm[1],tid).first();if(!conv)return err("Conversation not found",404);
  if(u.role!=="super_admin"&&u.tenantRole==="agent"&&conv.assigned_user_id!==u.id)return err("This conversation is not assigned to you",403);
  const rows=await e.DB.prepare("SELECT id,direction,body,provider_message_id,delivery_status,created_at FROM messages WHERE tenant_id=? AND conversation_id=? ORDER BY created_at ASC LIMIT 500").bind(tid,cm[1]).all();
  return j({messages:rows.results||[]});
 }
 if(cm&&r.method==="POST"){
  const assignedConv=await e.DB.prepare("SELECT id,assigned_user_id FROM conversations WHERE id=? AND tenant_id=? AND provider='whatsapp'").bind(cm[1],tid).first();if(!assignedConv)return err("Conversation not found",404);
  if(u.role!=="super_admin"&&u.tenantRole==="agent"&&assignedConv.assigned_user_id!==u.id)return err("You can reply only to conversations assigned to you",403);
  const text=String(x.text||"").trim();if(!text||text.length>4000)return err("Message must be 1–4000 characters");
  if(!e.WHATSAPP_ACCESS_TOKEN)return err("WhatsApp API access token is not configured in Worker secrets",503);
  const channel=await e.DB.prepare("SELECT phone_number_id FROM whatsapp_channels WHERE tenant_id=? AND status='active' ORDER BY created_at DESC LIMIT 1").bind(tid).first();if(!channel)return err("WhatsApp phone number is not configured",503);
  const conv=await e.DB.prepare("SELECT id,external_contact_id FROM conversations WHERE id=? AND tenant_id=? AND provider='whatsapp'").bind(cm[1],tid).first();if(!conv)return err("Conversation not found",404);
  const response=await fetch("https://graph.facebook.com/v22.0/"+encodeURIComponent(channel.phone_number_id)+"/messages",{method:"POST",headers:{"Authorization":"Bearer "+e.WHATSAPP_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:conv.external_contact_id,type:"text",text:{preview_url:false,body:text}})});
  const data=await response.json();if(!response.ok)return j({error:data.error?.message||"WhatsApp send failed",provider:data},502);
  const mid=data.messages?.[0]?.id||null;
  await e.DB.prepare("INSERT INTO messages(id,tenant_id,conversation_id,direction,body,provider_message_id,delivery_status) VALUES(?,?,?,'outbound',?,?,'sent')").bind(crypto.randomUUID(),tid,conv.id,text,mid).run();
  await e.DB.prepare("UPDATE conversations SET last_message_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(conv.id,tid).run();
  return j({ok:true,messageId:mid},201);
 }
 return err("Not found",404);
}
if(p==="/api/workspace/me"){const u=await auth(r,e);if(!u)return err("Authentication required",401);if(u.role==="super_admin")return err("Super Admin uses the platform control center",403);if(!u.tenantId||!u.tenantRole)return err("Active workspace membership required",403);const t=await e.DB.prepare("SELECT id,name,slug,brand_mode,logo_url,primary_color FROM tenants WHERE id=? AND status='active'").bind(u.tenantId).first();if(!t)return err("Workspace unavailable",403);const mods=await e.DB.prepare("SELECT module_key,enabled FROM tenant_modules WHERE tenant_id=?").bind(t.id).all();return j({user:{id:u.id,name:u.name,email:u.email,role:u.tenantRole},tenant:t,modules:mods.results||[]})}
if(p==="/api/tenant/modules"){const u=await auth(r,e);if(!u)return err("Authentication required",401);if(!u.tenantId)return err("Tenant membership missing",403);const q=await e.DB.prepare("SELECT module_key,enabled FROM tenant_modules WHERE tenant_id=?").bind(u.tenantId).all();return j({modules:q.results||[]})}
return err("Not found",404)}catch(ex){console.error("API error details",JSON.stringify({name:ex?.name||"Error",message:ex?.message||String(ex),stack:ex?.stack||null}));return err("Internal server error",500)}}};

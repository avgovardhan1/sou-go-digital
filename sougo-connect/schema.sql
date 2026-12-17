PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE COLLATE NOCASE,name TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('super_admin','tenant_admin','agent')),status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','invited')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS tenants (id TEXT PRIMARY KEY,name TEXT NOT NULL,slug TEXT NOT NULL UNIQUE,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','trial')),brand_mode TEXT NOT NULL DEFAULT 'sougo' CHECK(brand_mode IN ('sougo','white_label')),logo_url TEXT,primary_color TEXT DEFAULT '#145B45',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS memberships (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,role TEXT NOT NULL CHECK(role IN ('tenant_admin','manager','agent')),status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','invited','suspended')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(tenant_id,user_id));
CREATE TABLE IF NOT EXISTS tenant_modules (tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,module_key TEXT NOT NULL CHECK(module_key IN ('crm','whatsapp','automation','team','analytics','billing','integrations')),enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),config_json TEXT NOT NULL DEFAULT '{}',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(tenant_id,module_key));
CREATE TABLE IF NOT EXISTS leads (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,name TEXT NOT NULL,email TEXT,phone TEXT,source TEXT,service_key TEXT,status TEXT NOT NULL DEFAULT 'new',assigned_user_id TEXT REFERENCES users(id),notes TEXT,label TEXT,follow_up_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,provider TEXT NOT NULL DEFAULT 'whatsapp',external_contact_id TEXT,contact_name TEXT,status TEXT NOT NULL DEFAULT 'open',assigned_user_id TEXT REFERENCES users(id),last_message_at TEXT,priority TEXT NOT NULL DEFAULT 'normal',label TEXT NOT NULL DEFAULT 'new_lead',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,direction TEXT NOT NULL CHECK(direction IN ('inbound','outbound')),body TEXT,provider_message_id TEXT,delivery_status TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY,actor_user_id TEXT REFERENCES users(id),tenant_id TEXT REFERENCES tenants(id) ON DELETE SET NULL,action TEXT NOT NULL,target_type TEXT,target_id TEXT,metadata_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS subscriptions (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,plan_key TEXT NOT NULL DEFAULT 'starter',status TEXT NOT NULL DEFAULT 'trial',current_period_start TEXT,current_period_end TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS integrations (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,provider TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'disconnected',external_account_id TEXT,secret_ref TEXT,config_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(tenant_id,provider));
CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_leads_tenant_created ON leads(tenant_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_tenant_last ON conversations(tenant_id,last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_tenant_conversation ON messages(tenant_id,conversation_id,created_at);

CREATE TABLE IF NOT EXISTS contacts (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 name TEXT NOT NULL, email TEXT, phone TEXT, company TEXT, notes TEXT,
 source_lead_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_contacts_tenant_name ON contacts(tenant_id,name);
CREATE TABLE IF NOT EXISTS contact_activities (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 activity_type TEXT NOT NULL DEFAULT 'note', body TEXT NOT NULL,
 created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_contact_activities_contact ON contact_activities(tenant_id,contact_id,created_at DESC);


CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,title TEXT NOT NULL,description TEXT,status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','completed','cancelled')),priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),due_at TEXT,assigned_user_id TEXT REFERENCES users(id),related_lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,created_by TEXT REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_tasks_tenant_due ON tasks(tenant_id,status,due_at);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(tenant_id,assigned_user_id,status);


CREATE TABLE IF NOT EXISTS whatsapp_channels (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,phone_number_id TEXT NOT NULL UNIQUE,waba_id TEXT,display_phone_number TEXT,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_whatsapp_channels_tenant ON whatsapp_channels(tenant_id);


CREATE TABLE IF NOT EXISTS whatsapp_customer_profiles (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,wa_id TEXT NOT NULL,profile_name TEXT,display_name TEXT,email TEXT,company TEXT,notes TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(tenant_id,wa_id));
CREATE INDEX IF NOT EXISTS idx_wa_profiles_tenant ON whatsapp_customer_profiles(tenant_id,display_name);

CREATE TABLE IF NOT EXISTS whatsapp_quick_replies (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,title TEXT NOT NULL,body TEXT NOT NULL,created_by TEXT REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(tenant_id,title));
CREATE INDEX IF NOT EXISTS idx_wa_quick_replies_tenant ON whatsapp_quick_replies(tenant_id,title);


CREATE TABLE IF NOT EXISTS automation_workflows (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 name TEXT NOT NULL, description TEXT, trigger_type TEXT NOT NULL, action_type TEXT NOT NULL,
 config_json TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'draft',
 created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_automation_workflows_tenant ON automation_workflows(tenant_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS automation_runs (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,workflow_id TEXT NOT NULL REFERENCES automation_workflows(id) ON DELETE CASCADE,trigger_type TEXT NOT NULL,event_ref TEXT,status TEXT NOT NULL,result_json TEXT,error_message TEXT,started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,finished_at TEXT);
CREATE INDEX IF NOT EXISTS idx_automation_runs_tenant ON automation_runs(tenant_id,started_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_automation_runs_event ON automation_runs(tenant_id,workflow_id,trigger_type,event_ref);

CREATE INDEX IF NOT EXISTS idx_memberships_user_status_created ON memberships(user_id,status,created_at ASC);
CREATE INDEX IF NOT EXISTS idx_memberships_tenant_status_created ON memberships(tenant_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_tenant_status_created ON leads(tenant_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_tenant_followup ON leads(tenant_id,follow_up_at) WHERE follow_up_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_leads_tenant_assigned_status ON leads(tenant_id,assigned_user_id,status);
CREATE INDEX IF NOT EXISTS idx_contacts_tenant_email ON contacts(tenant_id,email) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_tenant_phone ON contacts(tenant_id,phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_conversations_tenant_provider_external ON conversations(tenant_id,provider,external_contact_id);
CREATE INDEX IF NOT EXISTS idx_conversations_tenant_assigned_last ON conversations(tenant_id,assigned_user_id,last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_tenant_status_last ON conversations(tenant_id,status,last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_tenant_conversation_created_desc ON messages(tenant_id,conversation_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_provider_tenant ON messages(provider_message_id,tenant_id);
CREATE INDEX IF NOT EXISTS idx_tasks_tenant_status_created ON tasks(tenant_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created ON audit_logs(tenant_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_runs_tenant_status_started ON automation_runs(tenant_id,status,started_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_runs_workflow_started ON automation_runs(tenant_id,workflow_id,started_at DESC);
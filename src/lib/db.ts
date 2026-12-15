import { createClient, type Client as LibSQLClient } from '@libsql/client';
import path from 'path';

let _client: LibSQLClient | null = null;

export function getDb(): LibSQLClient {
  if (!_client) {
    const url = process.env.TURSO_DATABASE_URL ?? `file:${path.join(process.cwd(), 'data/database.db')}`;
    const authToken = process.env.TURSO_AUTH_TOKEN;
    _client = createClient({ url, authToken });
  }
  return _client;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE,
    opted_out_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS vendor_lists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS vendors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vendor_list_id INTEGER NOT NULL REFERENCES vendor_lists(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    trade TEXT,
    phone TEXT,
    email TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS email_campaigns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vendor_list_id INTEGER REFERENCES vendor_lists(id),
    vendor_list_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT,
    sent_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS email_sends (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    campaign_id INTEGER NOT NULL REFERENCES email_campaigns(id),
    client_id INTEGER NOT NULL REFERENCES clients(id),
    client_name TEXT NOT NULL,
    client_email TEXT NOT NULL,
    resend_message_id TEXT,
    opened_at TEXT,
    opted_out_at TEXT,
    unsubscribe_token TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS open_houses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    address TEXT NOT NULL,
    neighborhood TEXT,
    city TEXT NOT NULL,
    time_of_day TEXT,
    total_attendees INTEGER NOT NULL DEFAULT 0,
    neighbors INTEGER NOT NULL DEFAULT 0,
    represented_buyers INTEGER NOT NULL DEFAULT 0,
    unrepresented_buyers INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS market_stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    neighborhood TEXT NOT NULL,
    zip_code TEXT,
    month TEXT NOT NULL,
    median_price INTEGER,
    price_per_sqft REAL,
    avg_days_on_market REAL,
    homes_sold INTEGER,
    active_listings INTEGER,
    list_to_sale_ratio REAL,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS door_knocking (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    area TEXT NOT NULL,
    total_doors INTEGER NOT NULL DEFAULT 0,
    answered INTEGER NOT NULL DEFAULT 0,
    left_at_door INTEGER NOT NULL DEFAULT 0,
    gave_flyer INTEGER NOT NULL DEFAULT 0,
    gave_my_info INTEGER NOT NULL DEFAULT 0,
    gave_vendor_list INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS contact_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL DEFAULT 'call',
    outcome TEXT NOT NULL DEFAULT 'no_answer',
    notes TEXT,
    logged_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS neighbor_canvass (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    open_house_id INTEGER NOT NULL UNIQUE REFERENCES open_houses(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    total_called INTEGER NOT NULL DEFAULT 0,
    total_answered INTEGER NOT NULL DEFAULT 0,
    total_engaged INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS monthly_summaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    data_json TEXT NOT NULL,
    email_sent_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, month)
  );

  CREATE TABLE IF NOT EXISTS checklist_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'daily_leadgen',
    label TEXT NOT NULL,
    description TEXT,
    is_dynamic INTEGER NOT NULL DEFAULT 0,
    dynamic_key TEXT,
    frequency TEXT NOT NULL DEFAULT 'daily',
    day_of_week TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS checklist_completions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    checklist_item_id INTEGER NOT NULL REFERENCES checklist_items(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 1,
    completed_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, checklist_item_id, date)
  );

  CREATE TABLE IF NOT EXISTS user_crm_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    crm_type TEXT NOT NULL DEFAULT 'none',
    api_key TEXT,
    location_id TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS raffle_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS raffle_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL REFERENCES raffle_events(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    heard_from TEXT,
    excluded INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS google_calendar_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    cold_lead_days INTEGER NOT NULL DEFAULT 7,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS briefing_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    data_json TEXT NOT NULL,
    generated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS vault_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    blob_url TEXT NOT NULL,
    blob_pathname TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    file_size INTEGER NOT NULL DEFAULT 0,
    folder TEXT NOT NULL DEFAULT 'Contracts',
    extracted_text TEXT,
    property_address TEXT,
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS vault_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER NOT NULL REFERENCES vault_documents(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    UNIQUE(document_id, tag)
  );

  CREATE TABLE IF NOT EXISTS open_house_signins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    open_house_id INTEGER NOT NULL REFERENCES open_houses(id) ON DELETE CASCADE,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    has_home_to_buy INTEGER NOT NULL DEFAULT 0,
    has_home_to_sell INTEGER NOT NULL DEFAULT 0,
    is_pre_approved INTEGER NOT NULL DEFAULT 0,
    working_with_agent INTEGER NOT NULL DEFAULT 0,
    agent_name TEXT,
    agent_phone TEXT,
    agent_email TEXT,
    agent_brokerage TEXT,
    ghl_contact_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

let _migrated = false;
export async function ensureSchema(): Promise<void> {
  if (_migrated) return;
  const db = getDb();
  // Run each CREATE TABLE statement
  const statements = SCHEMA.split(';').map((s) => s.trim()).filter((s) => s.length > 0);
  for (const sql of statements) {
    await db.execute(sql);
  }
  // Run migrations for new columns (safe to re-run — errors are caught)
  const migrations = [
    'ALTER TABLE open_houses ADD COLUMN start_time TEXT',
    'ALTER TABLE open_houses ADD COLUMN end_time TEXT',
    'ALTER TABLE open_houses ADD COLUMN summary_sent_at TEXT',
    'ALTER TABLE clients ADD COLUMN phone TEXT',
    'ALTER TABLE clients ADD COLUMN source TEXT',
    'ALTER TABLE clients ADD COLUMN open_house_id INTEGER',
    'ALTER TABLE clients ADD COLUMN agent_name TEXT',
    'ALTER TABLE clients ADD COLUMN agent_phone TEXT',
    'ALTER TABLE clients ADD COLUMN agent_email TEXT',
    'ALTER TABLE clients ADD COLUMN agent_brokerage TEXT',
    'ALTER TABLE clients ADD COLUMN working_with_agent INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE clients ADD COLUMN status TEXT',
    'ALTER TABLE clients ADD COLUMN user_id INTEGER',
    'ALTER TABLE open_houses ADD COLUMN user_id INTEGER',
    'ALTER TABLE open_houses ADD COLUMN price INTEGER',
    'ALTER TABLE open_houses ADD COLUMN beds INTEGER',
    'ALTER TABLE open_houses ADD COLUMN baths REAL',
    'ALTER TABLE open_houses ADD COLUMN sqft INTEGER',
    'ALTER TABLE open_houses ADD COLUMN description TEXT',
    'ALTER TABLE open_house_signins ADD COLUMN lead_score INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE vendor_lists ADD COLUMN user_id INTEGER',
    'ALTER TABLE door_knocking ADD COLUMN user_id INTEGER',
    'ALTER TABLE market_stats ADD COLUMN user_id INTEGER',
    'ALTER TABLE email_campaigns ADD COLUMN user_id INTEGER',
    // Lead tracking extensions
    'ALTER TABLE clients ADD COLUMN contact_count INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE clients ADD COLUMN last_contacted_at TEXT',
    'ALTER TABLE clients ADD COLUMN met_in_person INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE clients ADD COLUMN met_date TEXT',
    'ALTER TABLE clients ADD COLUMN homes_shown_count INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE clients ADD COLUMN temperature TEXT',
    'ALTER TABLE clients ADD COLUMN temperature_override INTEGER NOT NULL DEFAULT 0',
    // Sign-in lead source
    'ALTER TABLE open_house_signins ADD COLUMN lead_source TEXT',
    // Open house list date for DOM
    'ALTER TABLE open_houses ADD COLUMN list_date TEXT',
    // Client notes (preferences, appearance, conversation notes)
    'ALTER TABLE clients ADD COLUMN notes TEXT',
    // Star rating 0-5 replacing hot/warm/cold
    'ALTER TABLE clients ADD COLUMN lead_stars INTEGER',
    // Buyer intent (collected at sign-in)
    'ALTER TABLE open_house_signins ADD COLUMN buy_timeline TEXT',
    'ALTER TABLE open_house_signins ADD COLUMN budget_range TEXT',
    'ALTER TABLE clients ADD COLUMN buy_timeline TEXT',
    'ALTER TABLE clients ADD COLUMN budget_range TEXT',
    // How they found the open house (Zillow/Sign/Flyer etc.) stored on client record
    'ALTER TABLE clients ADD COLUMN signin_source TEXT',
    // Google Calendar integration
    'ALTER TABLE open_houses ADD COLUMN google_event_id TEXT',
    'ALTER TABLE open_houses ADD COLUMN walkin_represented INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE open_houses ADD COLUMN walkin_unrepresented INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE user_settings ADD COLUMN auto_followup INTEGER NOT NULL DEFAULT 0',
  ];
  for (const sql of migrations) {
    try { await db.execute(sql); } catch { /* column already exists */ }
  }
  await relaxNullEmailsAndPhones(db);
  await clearPlaceholderContacts(db);
  _migrated = true;
}

/** Existing databases were created with NOT NULL email/phone. Rebuild those tables so a missing email is NULL, which SQLite unique-indexes allow more than once. */
async function relaxNullEmailsAndPhones(db: LibSQLClient): Promise<void> {
  await rebuildIfNotNull(db, 'clients', CLIENTS_REBUILD, ['email']);
  await rebuildIfNotNull(db, 'open_house_signins', SIGNINS_REBUILD, ['email', 'phone']);
}

const CLIENTS_REBUILD = `CREATE TABLE clients__new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  opted_out_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  phone TEXT,
  source TEXT,
  open_house_id INTEGER,
  agent_name TEXT,
  agent_phone TEXT,
  agent_email TEXT,
  agent_brokerage TEXT,
  working_with_agent INTEGER NOT NULL DEFAULT 0,
  status TEXT,
  user_id INTEGER,
  contact_count INTEGER NOT NULL DEFAULT 0,
  last_contacted_at TEXT,
  met_in_person INTEGER NOT NULL DEFAULT 0,
  met_date TEXT,
  homes_shown_count INTEGER NOT NULL DEFAULT 0,
  temperature TEXT,
  temperature_override INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  lead_stars INTEGER,
  buy_timeline TEXT,
  budget_range TEXT,
  signin_source TEXT
)`;

const SIGNINS_REBUILD = `CREATE TABLE open_house_signins__new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  open_house_id INTEGER NOT NULL REFERENCES open_houses(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  has_home_to_buy INTEGER NOT NULL DEFAULT 0,
  has_home_to_sell INTEGER NOT NULL DEFAULT 0,
  is_pre_approved INTEGER NOT NULL DEFAULT 0,
  working_with_agent INTEGER NOT NULL DEFAULT 0,
  agent_name TEXT,
  agent_phone TEXT,
  agent_email TEXT,
  agent_brokerage TEXT,
  ghl_contact_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  lead_score INTEGER NOT NULL DEFAULT 0,
  lead_source TEXT,
  buy_timeline TEXT,
  budget_range TEXT
)`;

async function rebuildIfNotNull(db: LibSQLClient, table: string, createSql: string, nullableCols: string[]): Promise<void> {
  const { rows } = await db.execute(`PRAGMA table_info(${table})`);
  const cols = rows as unknown as { name: string; notnull: number }[];
  const needs = nullableCols.some((name) => {
    const col = cols.find((c) => c.name === name);
    return col && Number(col.notnull) === 1;
  });
  if (!needs) return;

  const newName = `${table}__new`;
  await db.execute(`DROP TABLE IF EXISTS ${newName}`);
  await db.execute(createSql);
  const { rows: newInfo } = await db.execute(`PRAGMA table_info(${newName})`);
  const newCols = new Set((newInfo as unknown as { name: string }[]).map((c) => c.name));
  const shared = cols.map((c) => c.name).filter((name) => newCols.has(name) && /^[a-z_]+$/.test(name));
  const list = shared.join(', ');
  const before = await db.execute(`SELECT COUNT(*) AS n FROM ${table}`);
  await db.execute(`INSERT INTO ${newName} (${list}) SELECT ${list} FROM ${table}`);
  const after = await db.execute(`SELECT COUNT(*) AS n FROM ${newName}`);
  const beforeN = Number((before.rows[0] as unknown as { n: number }).n);
  const afterN = Number((after.rows[0] as unknown as { n: number }).n);
  if (beforeN !== afterN) {
    await db.execute(`DROP TABLE ${newName}`);
    throw new Error(`Refusing to rebuild ${table}: row count ${beforeN} -> ${afterN}`);
  }
  // One batch so foreign_keys=OFF applies to the DROP on Turso, where each
  // execute can land on a different connection.
  await db.batch([
    'PRAGMA foreign_keys = OFF',
    `DROP TABLE ${table}`,
    `ALTER TABLE ${newName} RENAME TO ${table}`,
    'PRAGMA foreign_keys = ON',
  ], 'write');
}

async function clearPlaceholderContacts(db: LibSQLClient): Promise<void> {
  await db.execute(`UPDATE clients SET email = NULL WHERE email IS NOT NULL AND (trim(email) = '' OR lower(email) LIKE '%@placeholder.local')`);
  await db.execute(`UPDATE clients SET phone = NULL WHERE phone IS NOT NULL AND lower(trim(phone)) IN ('', 'n/a', 'na', 'none', 'null', '-')`);
  await db.execute(`UPDATE open_house_signins SET email = NULL WHERE email IS NOT NULL AND (trim(email) = '' OR lower(email) LIKE '%@placeholder.local')`);
  await db.execute(`UPDATE open_house_signins SET phone = NULL WHERE phone IS NOT NULL AND lower(trim(phone)) IN ('', 'n/a', 'na', 'none', 'null', '-')`);
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type Client = {
  id: number;
  name: string;
  email: string;
  opted_out_at: string | null;
  created_at: string;
};

export type VendorList = {
  id: number;
  name: string;
  created_at: string;
};

export type Vendor = {
  id: number;
  vendor_list_id: number;
  name: string;
  trade: string | null;
  phone: string | null;
  email: string | null;
  created_at: string;
};

export type EmailCampaign = {
  id: number;
  vendor_list_id: number | null;
  vendor_list_name: string;
  subject: string;
  message: string | null;
  sent_at: string;
};

export type EmailSend = {
  id: number;
  campaign_id: number;
  client_id: number;
  client_name: string;
  client_email: string;
  resend_message_id: string | null;
  opened_at: string | null;
  opted_out_at: string | null;
  unsubscribe_token: string;
  created_at: string;
};

export type DoorKnocking = {
  id: number;
  date: string;
  area: string;
  total_doors: number;
  answered: number;
  left_at_door: number;
  gave_flyer: number;
  gave_my_info: number;
  gave_vendor_list: number;
  notes: string | null;
  created_at: string;
};

export type OpenHouse = {
  id: number;
  date: string;
  address: string;
  neighborhood: string | null;
  city: string;
  time_of_day: string | null;
  total_attendees: number;
  neighbors: number;
  represented_buyers: number;
  unrepresented_buyers: number;
  notes: string | null;
  created_at: string;
};

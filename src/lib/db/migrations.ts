import type { SqlDb } from './sql';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * Append-only list. Never edit a shipped migration: add a new one.
 * Money is INTEGER paise, rates INTEGER basis points, dates TEXT YYYY-MM-DD,
 * timestamps TEXT ISO-8601, ids TEXT UUID.
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'init',
    sql: `
CREATE TABLE loans (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  lender                TEXT NOT NULL,
  category              TEXT NOT NULL CHECK (category IN ('personal','credit_card','consumer','other')),
  original_amount_paise INTEGER NOT NULL CHECK (original_amount_paise > 0),
  principal_paise       INTEGER NOT NULL CHECK (principal_paise > 0),
  annual_rate_bp        INTEGER NOT NULL CHECK (annual_rate_bp BETWEEN 0 AND 10000),
  interest_type         TEXT NOT NULL CHECK (interest_type IN ('reducing','flat')),
  tenure_months         INTEGER NOT NULL CHECK (tenure_months BETWEEN 1 AND 480),
  emi_paise             INTEGER NOT NULL CHECK (emi_paise > 0),
  emi_day               INTEGER NOT NULL CHECK (emi_day BETWEEN 1 AND 31),
  start_date            TEXT NOT NULL,
  first_emi_date        TEXT NOT NULL CHECK (first_emi_date > start_date),
  emi_rounding          TEXT NOT NULL DEFAULT 'rupee' CHECK (emi_rounding IN ('rupee','paise')),
  prepay_accrual        TEXT NOT NULL DEFAULT 'daily' CHECK (prepay_accrual IN ('daily','next_cycle')),
  broken_period         TEXT NOT NULL DEFAULT 'none' CHECK (broken_period IN ('none','added_to_first_emi','paid_upfront')),
  status                TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed','archived')),
  closed_on             TEXT,
  closure_kind          TEXT CHECK (closure_kind IN ('natural','foreclosure','settlement','manual')),
  notes                 TEXT,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL,
  CHECK ((status = 'closed') = (closed_on IS NOT NULL))
);
CREATE INDEX idx_loans_status ON loans(status);

CREATE TABLE installments (
  loan_id         TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  seq             INTEGER NOT NULL CHECK (seq >= 1),
  due_date        TEXT NOT NULL,
  opening_paise   INTEGER NOT NULL,
  emi_paise       INTEGER NOT NULL,
  interest_paise  INTEGER NOT NULL,
  principal_paise INTEGER NOT NULL,
  prepaid_paise   INTEGER NOT NULL DEFAULT 0,
  adjustment_paise INTEGER NOT NULL DEFAULT 0,
  closing_paise   INTEGER NOT NULL,
  is_final        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (loan_id, seq)
);
CREATE INDEX idx_inst_due ON installments(due_date);

CREATE TABLE emi_payments (
  id              TEXT PRIMARY KEY,
  loan_id         TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  installment_seq INTEGER NOT NULL CHECK (installment_seq >= 1),
  paid_on         TEXT NOT NULL,
  amount_paise    INTEGER NOT NULL CHECK (amount_paise > 0),
  charges_paise   INTEGER NOT NULL DEFAULT 0 CHECK (charges_paise >= 0),
  mode            TEXT NOT NULL CHECK (mode IN ('auto_debit','upi','bank_transfer','cash','other')),
  reference       TEXT,
  notes           TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT
);
CREATE INDEX idx_pay_loan_seq ON emi_payments(loan_id, installment_seq) WHERE deleted_at IS NULL;
CREATE INDEX idx_pay_date ON emi_payments(paid_on);
CREATE UNIQUE INDEX uq_pay_ref ON emi_payments(loan_id, reference)
  WHERE reference IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE prepayments (
  id              TEXT PRIMARY KEY,
  loan_id         TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  effective_date  TEXT NOT NULL,
  amount_paise    INTEGER NOT NULL CHECK (amount_paise > 0),
  fee_paise       INTEGER NOT NULL DEFAULT 0 CHECK (fee_paise >= 0),
  strategy        TEXT NOT NULL CHECK (strategy IN ('reduce_emi','reduce_tenure')),
  mode            TEXT NOT NULL CHECK (mode IN ('upi','bank_transfer','cash','other')),
  reference       TEXT,
  notes           TEXT,
  principal_before_paise INTEGER,
  principal_after_paise  INTEGER,
  emi_before_paise       INTEGER,
  emi_after_paise        INTEGER,
  remaining_before       INTEGER,
  remaining_after        INTEGER,
  interest_saved_paise   INTEGER,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT
);
CREATE INDEX idx_prepay_loan_date ON prepayments(loan_id, effective_date) WHERE deleted_at IS NULL;

CREATE TABLE balance_adjustments (
  id               TEXT PRIMARY KEY,
  loan_id          TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  as_of_date       TEXT NOT NULL,
  calculated_paise INTEGER NOT NULL,
  lender_paise     INTEGER NOT NULL CHECK (lender_paise >= 0),
  then_keep        TEXT NOT NULL CHECK (then_keep IN ('emi','end_date')),
  source           TEXT NOT NULL CHECK (source IN ('statement','app_screenshot','foreclosure_letter','other')),
  reason           TEXT,
  created_at       TEXT NOT NULL
);
CREATE INDEX idx_adj_loan_date ON balance_adjustments(loan_id, as_of_date);

CREATE TABLE terms_changes (
  id             TEXT PRIMARY KEY,
  loan_id        TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  effective_date TEXT NOT NULL,
  new_rate_bp    INTEGER CHECK (new_rate_bp BETWEEN 0 AND 10000),
  new_emi_paise  INTEGER CHECK (new_emi_paise > 0),
  reason         TEXT,
  created_at     TEXT NOT NULL,
  CHECK (new_rate_bp IS NOT NULL OR new_emi_paise IS NOT NULL)
);
CREATE INDEX idx_terms_loan_date ON terms_changes(loan_id, effective_date);

CREATE TABLE loan_activities (
  id           TEXT PRIMARY KEY,
  loan_id      TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL,
  occurred_on  TEXT NOT NULL,
  ref_table    TEXT,
  ref_id       TEXT,
  summary      TEXT NOT NULL,
  payload_json TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_act_loan_time ON loan_activities(loan_id, occurred_on DESC, created_at DESC);

CREATE TABLE app_settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE TABLE scheduled_notifications (
  os_id   TEXT PRIMARY KEY,
  loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  seq     INTEGER NOT NULL,
  kind    TEXT NOT NULL CHECK (kind IN ('d_minus_3','d_minus_1','due_day','overdue')),
  fire_at TEXT NOT NULL
);
`,
  },
  {
    version: 2,
    name: 'sync',
    sql: `
ALTER TABLE balance_adjustments ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
UPDATE balance_adjustments SET updated_at = created_at;
ALTER TABLE terms_changes ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
UPDATE terms_changes SET updated_at = created_at;

-- Hard deletes leave a tombstone so other devices drop the row on their next sync.
CREATE TABLE sync_tombstones (
  table_name TEXT NOT NULL,
  row_id     TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  PRIMARY KEY (table_name, row_id)
);
`,
  },
  {
    version: 3,
    name: 'running_loans',
    sql: `
-- Loans added part-way through: EMIs paid before Payoff tracked them. NULL = tracked from the start.
ALTER TABLE loans ADD COLUMN prior_emis INTEGER CHECK (prior_emis IS NULL OR prior_emis BETWEEN 0 AND 479);
`,
  },
  {
    version: 4,
    name: 'cashbook',
    sql: `
-- Cash book for a business: cycles from one cash count to the next, each with takings and expenses.
CREATE TABLE businesses (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE cash_cycles (
  id                     TEXT PRIMARY KEY,
  business_id            TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  opened_on              TEXT NOT NULL,
  closed_at              TEXT,
  opening_override_paise INTEGER,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);
CREATE INDEX idx_cycles_business ON cash_cycles(business_id, opened_on);

CREATE TABLE cash_entries (
  id           TEXT PRIMARY KEY,
  cycle_id     TEXT NOT NULL REFERENCES cash_cycles(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('in','out')),
  entry_date   TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  label        TEXT,
  note         TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  CHECK (kind = 'in' OR (label IS NOT NULL AND length(label) BETWEEN 1 AND 40))
);
CREATE INDEX idx_entries_cycle ON cash_entries(cycle_id, entry_date);
`,
  },
  {
    version: 5,
    name: 'savings',
    sql: `
-- Savings: money kept in shared places, by whose money it is. A move is two entries sharing move_id.
CREATE TABLE people (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE places (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE money_entries (
  id           TEXT PRIMARY KEY,
  person_id    TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  place_id     TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('in','out')),
  entry_date   TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  note         TEXT,
  move_id      TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_money_person ON money_entries(person_id, entry_date);
CREATE INDEX idx_money_place ON money_entries(place_id, entry_date);
CREATE INDEX idx_money_move ON money_entries(move_id) WHERE move_id IS NOT NULL;
`,
  },
  {
    version: 6,
    name: 'dues',
    sql: `
-- Dues: informal money owed to the user (EMIs or one go) or by the user (one go).
CREATE TABLE dues (
  id             TEXT PRIMARY KEY,
  direction      TEXT NOT NULL CHECK (direction IN ('to_me','by_me')),
  kind           TEXT NOT NULL CHECK (kind IN ('instalments','one_time')),
  person_name    TEXT NOT NULL CHECK (length(person_name) BETWEEN 1 AND 40),
  title          TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  started_on     TEXT NOT NULL,
  amount_paise   INTEGER CHECK (amount_paise IS NULL OR amount_paise > 0),
  due_on         TEXT,
  emi_paise      INTEGER CHECK (emi_paise IS NULL OR emi_paise > 0),
  first_due      TEXT,
  last_due       TEXT,
  prior_received INTEGER NOT NULL DEFAULT 0 CHECK (prior_received BETWEEN 0 AND 479),
  sources_json   TEXT,
  settled_on     TEXT,
  settle_note    TEXT,
  notes          TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  CHECK (kind = 'one_time' OR direction = 'to_me'),
  CHECK (kind <> 'one_time' OR (amount_paise IS NOT NULL AND due_on IS NOT NULL)),
  CHECK (kind <> 'instalments' OR (emi_paise IS NOT NULL AND first_due IS NOT NULL AND last_due IS NOT NULL))
);

CREATE TABLE due_payments (
  id           TEXT PRIMARY KEY,
  due_id       TEXT NOT NULL REFERENCES dues(id) ON DELETE CASCADE,
  paid_on      TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  note         TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_due_payments ON due_payments(due_id, paid_on);

CREATE TABLE due_date_changes (
  id         TEXT PRIMARY KEY,
  due_id     TEXT NOT NULL REFERENCES dues(id) ON DELETE CASCADE,
  from_date  TEXT NOT NULL,
  to_date    TEXT NOT NULL,
  reason     TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_due_date_changes ON due_date_changes(due_id, created_at);
`,
  },
  {
    version: 7,
    name: 'credit_cards',
    sql: `
-- Credit cards: each card's limit and the outstanding the user last typed in. Available is worked out.
CREATE TABLE credit_cards (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  limit_paise       INTEGER NOT NULL CHECK (limit_paise > 0),
  outstanding_paise INTEGER NOT NULL DEFAULT 0 CHECK (outstanding_paise >= 0),
  outstanding_on    TEXT NOT NULL,
  notes             TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
`,
  },
  {
    version: 8,
    name: 'sticky_notes',
    sql: `
-- Sticky notes: short notes in colour, in the notes Markdown subset. A blank note is never stored.
CREATE TABLE sticky_notes (
  id         TEXT PRIMARY KEY,
  body       TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 20000),
  color      TEXT NOT NULL DEFAULT 'yellow'
             CHECK (color IN ('yellow', 'green', 'pink', 'purple', 'blue', 'grey')),
  pinned     INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`,
  },
  {
    version: 9,
    name: 'sticky_notes_titles',
    sql: `
-- An optional title. A note needs a title or text, so the table is rebuilt (SQLite can't change a CHECK);
-- every note keeps its text, with an empty title.
CREATE TABLE sticky_notes_v9 (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 100),
  body       TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 20000),
  color      TEXT NOT NULL DEFAULT 'yellow'
             CHECK (color IN ('yellow', 'green', 'pink', 'purple', 'blue', 'grey')),
  pinned     INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (length(trim(title)) > 0 OR length(body) > 0)
);
INSERT INTO sticky_notes_v9 (id, title, body, color, pinned, created_at, updated_at)
  SELECT id, '', body, color, pinned, created_at, updated_at FROM sticky_notes;
DROP TABLE sticky_notes;
ALTER TABLE sticky_notes_v9 RENAME TO sticky_notes;
`,
  },
  {
    version: 10,
    name: 'savings_targets',
    sql: `
-- Savings targets: the plan is stored, the schedule is worked out (src/lib/engine/targets).
-- The link to a "You owe" entry or a loan has no foreign key: it may arrive by sync before or after that record.
CREATE TABLE savings_targets (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  kind           TEXT NOT NULL CHECK (kind IN ('step_up','flat','goal','step_down')),
  frequency      TEXT NOT NULL CHECK (frequency IN ('weekly','monthly')),
  start_date     TEXT NOT NULL,
  period_count   INTEGER NOT NULL CHECK (period_count BETWEEN 1 AND 520),
  start_paise    INTEGER NOT NULL CHECK (start_paise > 0),
  step_paise     INTEGER NOT NULL DEFAULT 0,
  goal_paise     INTEGER CHECK (goal_paise > 0),
  missed_rule    TEXT NOT NULL DEFAULT 'carry' CHECK (missed_rule IN ('carry','spread','skip')),
  account_label  TEXT,
  alloc_due_id   TEXT,
  alloc_loan_id  TEXT,
  color          TEXT NOT NULL DEFAULT 'blue',
  icon           TEXT NOT NULL DEFAULT 'flag',
  notes          TEXT,
  archived_on    TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  CHECK (alloc_due_id IS NULL OR alloc_loan_id IS NULL),
  CHECK ((kind = 'goal') = (goal_paise IS NOT NULL))
);

-- One row per period acted on (id '<target id>#<seq>'), plus extra deposits (seq NULL).
CREATE TABLE target_deposits (
  id            TEXT PRIMARY KEY,
  target_id     TEXT NOT NULL REFERENCES savings_targets(id) ON DELETE CASCADE,
  seq           INTEGER CHECK (seq >= 1),
  kind          TEXT NOT NULL CHECK (kind IN ('period','extra','missed','skipped')),
  planned_paise INTEGER CHECK (planned_paise >= 0),
  amount_paise  INTEGER NOT NULL CHECK (amount_paise >= 0),
  paid_on       TEXT NOT NULL,
  source        TEXT,
  note          TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  CHECK ((kind = 'extra') = (seq IS NULL)),
  CHECK (kind <> 'extra' OR amount_paise > 0)
);
CREATE INDEX idx_target_deposits ON target_deposits(target_id, seq);

CREATE TABLE target_pauses (
  id         TEXT PRIMARY KEY,
  target_id  TEXT NOT NULL REFERENCES savings_targets(id) ON DELETE CASCADE,
  paused_on  TEXT NOT NULL,
  resumed_on TEXT CHECK (resumed_on IS NULL OR resumed_on >= paused_on),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_target_pauses ON target_pauses(target_id, paused_on);

-- Money sent to the linked debt; payment_id is the due payment or EMI payment it created.
CREATE TABLE target_payouts (
  id           TEXT PRIMARY KEY,
  target_id    TEXT NOT NULL REFERENCES savings_targets(id) ON DELETE CASCADE,
  paid_on      TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  due_id       TEXT,
  loan_id      TEXT,
  payment_id   TEXT NOT NULL,
  note         TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  CHECK ((due_id IS NULL) <> (loan_id IS NULL))
);
CREATE INDEX idx_target_payouts ON target_payouts(target_id, paid_on);
`,
  },
];

/** Hard delete that other devices learn about through sync. */
export async function recordTombstone(db: SqlDb, table: string, rowId: string, deletedAt: string): Promise<void> {
  await db.run(
    `INSERT INTO sync_tombstones (table_name, row_id, deleted_at) VALUES (?, ?, ?)
     ON CONFLICT(table_name, row_id) DO UPDATE SET deleted_at = MAX(deleted_at, excluded.deleted_at)`,
    [table, rowId, deletedAt],
  );
}

/** Connection settings applied on every open. */
export const CONNECTION_PRAGMAS = 'PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;';

/**
 * Bring the schema up to date. Each migration runs in its own transaction and
 * bumps PRAGMA user_version, so a failure leaves the previous version intact.
 */
export async function migrate(db: SqlDb, migrations: readonly Migration[] = MIGRATIONS): Promise<number> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  let current = row?.user_version ?? 0;
  const latest = migrations.reduce((max, m) => Math.max(max, m.version), 0);
  if (current > latest) {
    throw new Error(`Database version ${current} is newer than this app (${latest}). Update the app.`);
  }
  for (const m of [...migrations].sort((a, b) => a.version - b.version)) {
    if (m.version <= current) continue;
    await db.transaction(async (tx) => {
      await tx.exec(m.sql);
      await tx.exec(`PRAGMA user_version = ${m.version}`);
    });
    current = m.version;
  }
  return current;
}

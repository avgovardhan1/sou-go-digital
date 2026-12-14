CREATE TABLE IF NOT EXISTS payment_sync_events (
  utr_reference TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL UNIQUE,
  amount_paise INTEGER NOT NULL,
  paid_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_sync_events_payment_id
  ON payment_sync_events(payment_id);

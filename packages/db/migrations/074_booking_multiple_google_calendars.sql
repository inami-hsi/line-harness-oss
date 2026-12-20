ALTER TABLE google_calendar_connections
ADD COLUMN busy_calendar_ids_json TEXT NOT NULL DEFAULT '[]';

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS scheduled_time TIME;

ALTER TABLE recurring_tasks
  ADD COLUMN IF NOT EXISTS scheduled_time TIME;

CREATE INDEX IF NOT EXISTS idx_tasks_user_date_time
  ON tasks(user_id, task_date, scheduled_time NULLS LAST);

-- ============================================================================
-- SAHAR AI 2.0 — Forward Migration 0003: Phase 3 Security & Data Integrity
-- Historical migrations 0000, 0001, and 0002 are intentionally untouched.
-- ============================================================================

-- 1. Enforce valid [0, 1] bounds on memories.confidence and memories.importance
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memories_confidence_range_check') THEN
    ALTER TABLE memories
      ADD CONSTRAINT memories_confidence_range_check
      CHECK (confidence >= 0 AND confidence <= 1);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memories_importance_range_check') THEN
    ALTER TABLE memories
      ADD CONSTRAINT memories_importance_range_check
      CHECK (importance >= 0 AND importance <= 1);
  END IF;
END $$;

-- 2. Replace non-unique message sequence/version indexes with unique constraints
--    (precondition: zero duplicate rows exist; fails safely inside transaction if duplicates exist)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM messages
    GROUP BY conversation_id, sequence_no, version
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot create uq_messages_conv_seq_ver: duplicate (conversation_id, sequence_no, version) rows exist';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM messages
    WHERE root_message_id IS NOT NULL
    GROUP BY root_message_id, version
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot create uq_messages_root_ver: duplicate (root_message_id, version) rows exist';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_conv_seq_ver
  ON messages (conversation_id, sequence_no, version);

CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_root_ver
  ON messages (root_message_id, version)
  WHERE root_message_id IS NOT NULL;

DROP INDEX IF EXISTS idx_messages_conv_seq;
DROP INDEX IF EXISTS idx_messages_root_ver;

-- 3. Enforce append-only immutability on audit_logs at the database layer
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % operations are prohibited', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update_delete ON audit_logs;

CREATE TRIGGER trg_audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

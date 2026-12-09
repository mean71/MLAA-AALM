-- 데이터 설계 세 종류(테이블 · 컬럼 · 테이블 관계)의 값을 값 묶음(record_version.field_values)에서 머리 표로 옮긴다.
--   - 머리 표(data_table_version · data_column_version · table_relation_version)는 버전마다 한 줄이고, 이 파일부터 서버가 그 칸의 값을 머리 표에만 둔다.
--   - 이미 있는 버전 줄: 머리 표에 줄을 넣고, 넣은 값이 값 묶음의 값과 같은지 견준 뒤, 옮긴 키를 값 묶음에서 뺀다(한 사실 한 곳).
--   - 구조는 한 곳만 고친다: 테이블 유형의 허용 값 「추적 링크」를 설계의 값 「연관」으로 바로잡는다(요구 0048의 테이블 유형은 기본 · 행위 · 연관 · 이력 · 코드 [DI-540]).
--     그 밖의 표 · 칸 · 제약 · 색인 · 권한은 바꾸지 않는다. 버전 줄의 뜻도 바뀌지 않는다 — 값이 놓인 자리만 옮긴다.
--   - 옮기지 못하는 줄이 하나라도 있으면(형이 다른 값 · 제약에 걸리는 값 · 머리 표에 이미 다른 값이 있음) 멈춘다. 조용히 버리거나 바꿔 넣지 않는다.
--   - 영구 삭제된 기록의 버전은 본문이 이미 비워져 있어 옮기지 않는다(머리 표 줄도 두지 않는다).
--   - 다시 돌려도 같다: 머리 표 줄이 있는 버전은 다시 넣지 않고, 값 묶음에 옮길 키가 없는 버전은 건드리지 않는다.
-- 한 파일 = 한 트랜잭션. 점검이 걸리면 전부 되돌려진다. V1 ~ V29는 고치지 않는다.
SET search_path = mlaa, public;

-- 테이블 유형의 허용 값을 설계대로 — 값을 옮기기 전에 고친다(유형이 「연관」인 줄이 머리 표에 들어갈 수 있게).
-- 머리 표는 이 파일 전까지 서버가 쓰지 않아 「추적 링크」 값을 가진 줄이 없다 — 있으면 새 제약을 걸 때 멈춘다.
DO $do$
DECLARE
  c text;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'mlaa.data_table_version'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%추적 링크%'
  LOOP
    EXECUTE format('ALTER TABLE mlaa.data_table_version DROP CONSTRAINT %I', c);
  END LOOP;
END
$do$;
-- 다시 돌릴 때는 이 파일이 건 제약이 이미 있다 — 같은 이름을 지우고 다시 건다
ALTER TABLE mlaa.data_table_version DROP CONSTRAINT IF EXISTS ck_data_table_version__type;
ALTER TABLE mlaa.data_table_version
  ADD CONSTRAINT ck_data_table_version__type CHECK (type IN ('기본', '행위', '연관', '이력', '코드'));

-- 기존 줄을 보려고 격리 강제를 잠깐 푼다(표 주인도 강제 아래에서는 0줄) — 끝에서 다시 건다
ALTER TABLE mlaa.record NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.record_version NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.data_table_version NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.data_column_version NO FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.table_relation_version NO FORCE ROW LEVEL SECURITY;

-- 버전 줄은 고치지 못한다(트리거) — 옮긴 키를 값 묶음에서 빼는 이 한 번만 풀고, 같은 트랜잭션 안에서 다시 건다
ALTER TABLE mlaa.record_version DISABLE TRIGGER tg_record_version__guard;

DO $do$
DECLARE
  k record;
  i integer;
  cols text;
  vals text;
  head_json text;
  bad text;
  moved bigint;
  stripped bigint;
BEGIN
  -- 종류마다: 머리 표 · 값 묶음의 키 · 그 키가 놓이는 머리 표의 칸 · 칸의 형(키와 칸은 같은 차례)
  FOR k IN SELECT * FROM (VALUES
      ('테이블', 'data_table_version',
       ARRAY['tbl.lname', 'tbl.pname', 'tbl.type', 'tbl.super', 'tbl.view', 'tbl.subject', 'tbl.store', 'tbl.rows', 'tbl.schema'],
       ARRAY['lname', 'pname', 'type', 'super_id', 'view', 'subject', 'store_id', 'rows', 'schema'],
       ARRAY['text', 'text', 'text', 'uuid', 'text', 'text', 'uuid', 'integer', 'text']),
      ('컬럼', 'data_column_version',
       ARRAY['col.table', 'col.order', 'col.lname', 'col.pname', 'col.ldomain', 'col.ptype', 'col.len', 'col.notnull', 'col.default',
             'col.fk', 'col.range', 'col.pii', 'col.enc', 'col.view', 'col.purge_mode', 'col.purge_marker', 'col.avg_len'],
       ARRAY['table_id', 'sort_order', 'lname', 'pname', 'ldomain', 'ptype', 'len', 'is_not_null', 'default_value',
             'fk_id', 'range', 'pii', 'enc', 'view', 'purge_mode', 'purge_marker', 'avg_len'],
       ARRAY['uuid', 'integer', 'text', 'text', 'text', 'text', 'text', 'boolean', 'text',
             'uuid', 'text', 'boolean', 'boolean', 'text', 'text', 'text', 'integer']),
      ('테이블 관계', 'table_relation_version',
       ARRAY['trl.parent', 'trl.child', 'trl.card', 'trl.optional', 'trl.ident', 'trl.on_delete', 'trl.db_on_delete', 'trl.deferrable'],
       ARRAY['parent_id', 'child_id', 'card', 'optional', 'ident', 'on_delete', 'db_on_delete', 'defer_mode'],
       ARRAY['uuid', 'uuid', 'text', 'boolean', 'boolean', 'text', 'text', 'text'])
    ) AS t(kind, head, keys, columns, types)
  LOOP
    cols := '';
    vals := '';
    head_json := '';
    FOR i IN 1 .. array_length(k.keys, 1) LOOP
      cols := cols || format(', %I', k.columns[i]);
      vals := vals || format(', (v.field_values ->> %L)::%s', k.keys[i], k.types[i]);
      head_json := head_json || format('%s%L, h.%I', CASE WHEN i > 1 THEN ', ' ELSE '' END, k.keys[i], k.columns[i]);
    END LOOP;

    -- ① 머리 표에 줄이 없는 버전만 넣는다. 형이 맞지 않거나 머리 표의 제약(필수 · 값 목록 · 길이 · 0 이상 · 같은 조직 참조)에 걸리면 여기서 멈춘다
    EXECUTE format(
      'INSERT INTO mlaa.%I (rec_id, ver, org_id%s)
       SELECT v.rec_id, v.ver, v.org_id%s
       FROM mlaa.record_version v JOIN mlaa.record r ON r.id = v.rec_id
       WHERE r.kind = %L AND r.purged_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM mlaa.%I h WHERE h.rec_id = v.rec_id AND h.ver = v.ver)',
      k.head, cols, vals, k.kind, k.head);
    GET DIAGNOSTICS moved = ROW_COUNT;

    -- ② 값 묶음에 옮길 키가 남은 버전은 머리 표의 값과 똑같아야 한다(글로 든 수 · 대문자 ID · 머리 표에 먼저 있던 다른 값은 여기서 걸린다)
    EXECUTE format(
      'SELECT string_agg(x.rec_id::text || '' v'' || x.ver, '', '')
       FROM (SELECT v.rec_id, v.ver
             FROM mlaa.record_version v JOIN mlaa.record r ON r.id = v.rec_id
             JOIN mlaa.%I h ON h.rec_id = v.rec_id AND h.ver = v.ver
             WHERE r.kind = %L AND r.purged_at IS NULL AND v.field_values ?| %L::text[]
               AND jsonb_strip_nulls(jsonb_build_object(%s)) IS DISTINCT FROM
                   (SELECT coalesce(jsonb_object_agg(e.key, e.value), ''{}''::jsonb)
                    FROM jsonb_each(v.field_values) e
                    WHERE e.key = ANY (%L::text[]) AND e.value <> ''null''::jsonb)
             ORDER BY v.rec_id, v.ver LIMIT 20) x',
      k.head, k.kind, k.keys, head_json, k.keys) INTO bad;
    IF bad IS NOT NULL THEN
      RAISE EXCEPTION '%: 값 묶음의 값과 머리 표(%)의 값이 다른 버전이 있습니다 — 옮기지 않고 멈춥니다: %', k.kind, k.head, bad;
    END IF;

    -- ③ 옮긴 키를 값 묶음에서 뺀다 — 대응 없는 칸만 남는다(없으면 빈 묶음)
    EXECUTE format(
      'UPDATE mlaa.record_version v SET field_values = v.field_values - %L::text[]
       FROM mlaa.record r
       WHERE r.id = v.rec_id AND r.kind = %L AND r.purged_at IS NULL AND v.field_values ?| %L::text[]',
      k.keys, k.kind, k.keys);
    GET DIAGNOSTICS stripped = ROW_COUNT;

    -- ④ 끝 점검 — 살아 있는 기록의 모든 버전이 머리 표에 줄을 갖고, 값 묶음에는 옮긴 키가 없어야 한다
    EXECUTE format(
      'SELECT string_agg(x.rec_id::text || '' v'' || x.ver, '', '')
       FROM (SELECT v.rec_id, v.ver
             FROM mlaa.record_version v JOIN mlaa.record r ON r.id = v.rec_id
             WHERE r.kind = %L AND r.purged_at IS NULL
               AND (v.field_values ?| %L::text[]
                    OR NOT EXISTS (SELECT 1 FROM mlaa.%I h WHERE h.rec_id = v.rec_id AND h.ver = v.ver))
             ORDER BY v.rec_id, v.ver LIMIT 20) x',
      k.kind, k.keys, k.head) INTO bad;
    IF bad IS NOT NULL THEN
      RAISE EXCEPTION '%: 머리 표(%)로 옮겨지지 않은 버전이 있습니다: %', k.kind, k.head, bad;
    END IF;

    RAISE NOTICE '%: 머리 표 % 에 % 줄을 넣고, 값 묶음 % 줄에서 옮긴 키를 뺐습니다', k.kind, k.head, moved, stripped;
  END LOOP;
END $do$;

ALTER TABLE mlaa.record_version ENABLE TRIGGER tg_record_version__guard;

ALTER TABLE mlaa.record FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.record_version FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.data_table_version FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.data_column_version FORCE ROW LEVEL SECURITY;
ALTER TABLE mlaa.table_relation_version FORCE ROW LEVEL SECURITY;

-- 끝 점검 — 잠깐 푼 것을 다시 걸었는지: 버전 줄 고치기 막는 트리거가 켜져 있고, 조직 칸이 필수인 표는 모두 행 단위 격리가 강제돼 있어야 한다
DO $do$
DECLARE bad text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger g
                 WHERE g.tgrelid = 'mlaa.record_version'::regclass AND g.tgname = 'tg_record_version__guard' AND g.tgenabled = 'O') THEN
    RAISE EXCEPTION '버전 줄 고치기를 막는 트리거가 켜져 있지 않습니다';
  END IF;
  SELECT string_agg(c.relname, ', ') INTO bad
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'mlaa' AND c.relkind = 'r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)
    AND EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema = 'mlaa' AND k.table_name = c.relname AND k.column_name = 'org_id' AND k.is_nullable = 'NO');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION '행 단위 격리가 강제되지 않은 조직 표: %', bad;
  END IF;
END $do$;

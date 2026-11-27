-- 스키마와 공통 함수(물결 0 · 1). 확장을 쓰지 않고, ID 기본값도 두지 않는다 — ID(UUIDv7)는 응용이 만들어 넣는다(DB 판에 묶이지 않음).
CREATE SCHEMA IF NOT EXISTS mlaa;
GRANT USAGE ON SCHEMA mlaa TO mlaa_app, mlaa_maintenance;

-- 한 번 적은 뒤 고치지 못하는 칸(빈 값 → 값만) — 트리거 인자로 칸 이름들을 받는다
CREATE FUNCTION mlaa.tg_write_once() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE c text; o jsonb := to_jsonb(OLD); n jsonb := to_jsonb(NEW);
BEGIN
  FOREACH c IN ARRAY TG_ARGV LOOP
    IF o -> c IS DISTINCT FROM 'null'::jsonb AND o -> c IS DISTINCT FROM n -> c THEN
      RAISE EXCEPTION '%.%: 한 번 적은 값은 고치지 못합니다', TG_TABLE_NAME, c USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $f$;

-- 넣을 때는 비울 수 없는 칸(묘비 때문에 NOT NULL을 두지 않은 칸). 트리거 인자로 칸 이름들을 받는다
CREATE FUNCTION mlaa.tg_required_on_insert() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE c text; n jsonb := to_jsonb(NEW);
BEGIN
  FOREACH c IN ARRAY TG_ARGV LOOP
    IF n -> c IS NOT DISTINCT FROM 'null'::jsonb THEN
      RAISE EXCEPTION '%.%: 넣을 때는 비울 수 없습니다', TG_TABLE_NAME, c USING ERRCODE = '23502';
    END IF;
  END LOOP;
  RETURN NEW;
END $f$;

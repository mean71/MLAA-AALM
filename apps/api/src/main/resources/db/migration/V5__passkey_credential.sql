-- 물결 0 보완 — 패스키 자격 기록의 칸과 계정의 사용자 핸들. 손으로 쓴 변경 파일이다(생성기 없음). V1 ~ V4는 고치지 않는다.
-- 까닭: 패스키 표준(WebAuthn)의 로그인 검증은 자격 기록에서 서명 횟수 · 등록 때의 증명 객체 · 플래그를 읽고 로그인마다 서명 횟수를 고쳐 쓴다. 지금 표에는 자격 ID · 공개 키 · 시각만 있다.
SET search_path = mlaa, public;

-- ---------------------------------------------------------------- 패스키 자격(authenticator)
ALTER TABLE mlaa.authenticator
    ADD COLUMN sign_count bigint NOT NULL DEFAULT 0 CHECK (sign_count BETWEEN 0 AND 4294967295),
    ADD COLUMN attestation_object bytea CHECK (octet_length(attestation_object) BETWEEN 1 AND 65536),
    ADD COLUMN client_data_json bytea CHECK (octet_length(client_data_json) BETWEEN 1 AND 8192),
    ADD COLUMN transports text[] NOT NULL DEFAULT '{}' CHECK (cardinality(transports) <= 10 AND char_length(array_to_string(transports, ',')) <= 200),
    ADD COLUMN uv_initialized boolean NOT NULL DEFAULT false,
    ADD COLUMN backup_eligible boolean NOT NULL DEFAULT false,
    ADD COLUMN backup_state boolean NOT NULL DEFAULT false,
    ADD COLUMN label text CHECK (char_length(label) BETWEEN 1 AND 200),
    ADD CONSTRAINT ck_authenticator__backup CHECK (backup_eligible OR NOT backup_state),
    -- 지우지 않은 자격은 증명 객체가 있어야 한다(로그인 검증이 다시 풀어 쓴다). 지운 자격은 비워도 된다
    ADD CONSTRAINT ck_authenticator__attestation CHECK (removed_at IS NOT NULL OR attestation_object IS NOT NULL) NOT VALID;
ALTER TABLE mlaa.authenticator VALIDATE CONSTRAINT ck_authenticator__attestation;   -- 이미 있는 줄에 증명 객체가 없으면 여기서 멈춘다(그 줄은 다시 등록해야 한다)
COMMENT ON COLUMN mlaa.authenticator.sign_count IS '서명 횟수 — 로그인마다 기기가 보낸 값으로 고쳐 쓴다. 보낸 값이 저장된 값보다 크지 않으면(둘 다 0인 경우는 빼고) 복제 의심';
COMMENT ON COLUMN mlaa.authenticator.attestation_object IS '등록 때 받은 증명 객체(이진) — 로그인 검증 때 다시 풀어 쓴다';
COMMENT ON COLUMN mlaa.authenticator.client_data_json IS '등록 때의 클라이언트 자료(이진 · 선택)';
COMMENT ON COLUMN mlaa.authenticator.transports IS '전송 수단 목록 — 기기가 알린 값 그대로(usb · nfc · ble · hybrid · internal 등, 모르는 값도 그대로 둔다)';
COMMENT ON COLUMN mlaa.authenticator.uv_initialized IS '사용자 확인(생체 · PIN)을 한 적이 있는가';
COMMENT ON COLUMN mlaa.authenticator.backup_eligible IS '백업될 수 있는 자격인가(여러 기기에 동기화되는 패스키) — 등록 때 정해지고 바뀌지 않는다';
COMMENT ON COLUMN mlaa.authenticator.backup_state IS '지금 백업돼 있는가 — 로그인마다 기기가 알린 값으로 고쳐 쓴다';
COMMENT ON COLUMN mlaa.authenticator.label IS '사람이 붙인 이름(「내 패스키」 화면에 보임) · 개인정보 아님(기기 이름)';

-- 트리거가 막는 것은 서버가 먼저 걸러야 하는 것이다 — 여기까지 오면 서버의 잘못이라 오류 코드(23514)를 서버는 500으로 다룬다(사용자 입력 오류로 바꾸지 않는다).
-- 등록 때 정해지는 칸은 고치지 못한다. 고칠 수 있는 것: 서명 횟수 · 마지막으로 쓴 때 · 사용자 확인 여부 · 백업 상태 · 이름 · 삭제 시각
CREATE FUNCTION mlaa.tg_authenticator_fixed_cols() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.link_id IS DISTINCT FROM OLD.link_id OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.cred_id IS DISTINCT FROM OLD.cred_id OR NEW.pubkey IS DISTINCT FROM OLD.pubkey OR NEW.added_at IS DISTINCT FROM OLD.added_at
     OR NEW.backup_eligible IS DISTINCT FROM OLD.backup_eligible OR NEW.transports IS DISTINCT FROM OLD.transports
     OR (NEW.attestation_object IS DISTINCT FROM OLD.attestation_object AND NOT (NEW.attestation_object IS NULL AND NEW.removed_at IS NOT NULL))
     OR (NEW.client_data_json IS DISTINCT FROM OLD.client_data_json AND NOT (NEW.client_data_json IS NULL AND NEW.removed_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'authenticator: 등록 때 정해진 칸은 고칠 수 없습니다' USING ERRCODE = '23514';
  END IF;
  -- 지운 자격은 증명 객체 · 클라이언트 자료를 비우는 것 말고는 아무것도 고치지 못한다(되살리기 · 서명 횟수 · 이름 포함)
  IF OLD.removed_at IS NOT NULL AND (NEW.removed_at IS DISTINCT FROM OLD.removed_at OR NEW.sign_count IS DISTINCT FROM OLD.sign_count OR NEW.last_used IS DISTINCT FROM OLD.last_used
       OR NEW.uv_initialized IS DISTINCT FROM OLD.uv_initialized OR NEW.backup_state IS DISTINCT FROM OLD.backup_state OR NEW.label IS DISTINCT FROM OLD.label) THEN
    RAISE EXCEPTION 'authenticator: 지운 자격은 고칠 수 없습니다' USING ERRCODE = '23514';
  END IF;
  IF OLD.uv_initialized AND NOT NEW.uv_initialized THEN
    RAISE EXCEPTION 'authenticator: 사용자 확인 여부는 참에서 거짓으로 되돌릴 수 없습니다' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_authenticator__fixed_cols BEFORE UPDATE ON mlaa.authenticator FOR EACH ROW EXECUTE FUNCTION mlaa.tg_authenticator_fixed_cols();

-- ---------------------------------------------------------------- 계정의 사용자 핸들(account)
-- 패스키가 기기에 함께 저장해 두었다가 로그인 때 돌려주는 값. 계정 ID를 그대로 쓰지 않는다(계정 ID에는 만든 때가 들어 있고 다른 곳에도 드러난다) — 계정마다 임의 32바이트.
ALTER TABLE mlaa.account ADD COLUMN user_handle bytea NOT NULL DEFAULT (uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()))
    CHECK (octet_length(user_handle) BETWEEN 16 AND 64);
CREATE UNIQUE INDEX ux_account__user_handle ON mlaa.account (user_handle);   -- 로그인: 기기가 돌려준 사용자 핸들이 자격의 계정과 같은지 대조
COMMENT ON COLUMN mlaa.account.user_handle IS '패스키 사용자 핸들 — 계정마다 임의 32바이트(계정 ID와 다른 값). 만들 때 정해지고 바뀌지 않는다. 개인정보를 담지 않는다';
CREATE FUNCTION mlaa.tg_account_user_handle_fixed() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NEW.user_handle IS DISTINCT FROM OLD.user_handle THEN
    RAISE EXCEPTION 'account: 사용자 핸들은 고칠 수 없습니다' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER tg_account__user_handle_fixed BEFORE UPDATE ON mlaa.account FOR EACH ROW EXECUTE FUNCTION mlaa.tg_account_user_handle_fixed();

-- 끝 점검: 새 칸이 다 있는가
DO $do$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM information_schema.columns WHERE table_schema = 'mlaa'
     AND ((table_name = 'authenticator' AND column_name IN ('sign_count', 'attestation_object', 'client_data_json', 'transports', 'uv_initialized', 'backup_eligible', 'backup_state', 'label'))
       OR (table_name = 'account' AND column_name = 'user_handle'));
  IF n <> 9 THEN RAISE EXCEPTION 'V5: 새 칸 수가 다릅니다(%/9)', n; END IF;
END $do$;

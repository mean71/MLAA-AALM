-- 요구 수용 기준 줄의 릴리스를 1부터의 순번(비면 미정)으로 바꾼다.
-- 옛 값 옮김: R1 → 1, R2 → 2, 나중 · 제외 → 빈 값. 줄은 지우지 않는다(연기 · 폐기는 요구 상태로 다룬다).

ALTER TABLE mlaa.acceptance_criterion DROP CONSTRAINT acceptance_criterion_release_check;
ALTER TABLE mlaa.acceptance_criterion ALTER COLUMN release DROP NOT NULL;
ALTER TABLE mlaa.acceptance_criterion ALTER COLUMN release TYPE integer
    USING CASE release WHEN 'R1' THEN 1 WHEN 'R2' THEN 2 END;
ALTER TABLE mlaa.acceptance_criterion
    ADD CONSTRAINT acceptance_criterion_release_check CHECK (release >= 1);

-- 아직 처리하지 않은 변경 요청에 담긴 옛 값도 같은 규칙으로 옮긴다(적용할 때 새 형식 검사를 통과하도록).
-- 칸 하나를 바꾸는 줄은 값 전체가, 줄 · 배열을 통째로 바꾸는 줄은 그 안의 "aci.release" 값이 대상이다.
ALTER TABLE mlaa.change_request_field NO FORCE ROW LEVEL SECURITY;

UPDATE mlaa.change_request_field
   SET new_value = CASE new_value WHEN '"R1"' THEN '1' WHEN '"R2"' THEN '2' ELSE 'null' END
 WHERE field LIKE 'aci\_lines#%#aci.release'
   AND new_value IN ('"R1"', '"R2"', '"나중"', '"제외"');

UPDATE mlaa.change_request_field
   SET new_value = regexp_replace(
           regexp_replace(
               regexp_replace(new_value, '"aci\.release"(\s*):(\s*)"R1"', '"aci.release"\1:\21', 'g'),
               '"aci\.release"(\s*):(\s*)"R2"', '"aci.release"\1:\22', 'g'),
           '"aci\.release"(\s*):(\s*)"(나중|제외)"', '"aci.release"\1:\2null', 'g')
 WHERE field LIKE 'aci\_lines#%'
   AND new_value ~ '"aci\.release"\s*:\s*"(R1|R2|나중|제외)"';

ALTER TABLE mlaa.change_request_field FORCE ROW LEVEL SECURITY;

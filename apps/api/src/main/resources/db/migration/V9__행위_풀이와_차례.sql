-- 행위의 한 줄 풀이와 보이는 차례 — 권한 설정 화면이 세부 권한을 행위 ID 없이 이름 · 풀이로, 정한 차례대로 보인다.
-- 둘 다 제품 기준 자료(조직이 고치지 못함)이고 역할에 담을 수 있는 행위에만 채운다 — 값은 제품 기준 자료 파일이 넣는다.
-- 판정 · 역할 · 할당 · 감사는 이 칸을 읽지 않는다. 한 파일 = 한 트랜잭션. V1 ~ V8은 고치지 않는다.
SET search_path = mlaa, public;

ALTER TABLE mlaa.action ADD COLUMN summary text CHECK (char_length(summary) BETWEEN 1 AND 200);
ALTER TABLE mlaa.action ADD COLUMN sort_no integer CHECK (sort_no >= 1);
COMMENT ON COLUMN mlaa.action.summary IS '행위 한 줄 풀이 — 역할에 담을 수 있는 행위만';
COMMENT ON COLUMN mlaa.action.sort_no IS '행위 보이는 차례 — 묶음의 차례는 묶음 안 가장 작은 값';

-- 같은 차례가 둘이면 화면 차례가 흔들린다
CREATE UNIQUE INDEX ux_action__sort_no ON mlaa.action (sort_no) WHERE sort_no IS NOT NULL;

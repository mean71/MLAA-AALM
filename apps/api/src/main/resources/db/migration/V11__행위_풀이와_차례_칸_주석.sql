-- 행위의 한 줄 풀이 · 보이는 차례 칸 주석에 논리 자료 항목 번호를 단다 — 구조 · 제약 · 값은 바꾸지 않는다.
-- V9는 이미 적용된 DB가 있을 수 있어 고치지 않는다(고치면 변경 파일 검사값이 달라져 시동이 멈춘다). 한 파일 = 한 트랜잭션.
SET search_path = mlaa, public;

COMMENT ON COLUMN mlaa.action.summary IS '행위 한 줄 풀이 [DI-1408] — 역할에 담을 수 있는 행위만';
COMMENT ON COLUMN mlaa.action.sort_no IS '행위 보이는 차례 [DI-1409] — 묶음의 차례는 묶음 안 가장 작은 값';

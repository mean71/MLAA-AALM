-- 로컬 시연 전용 가짜 값. 역할 뼈대는 서버 시험과 같은 roles.sql을 먼저 적용한다.
ALTER ROLE mlaa_migrator LOGIN PASSWORD 'local-demo-fake';
ALTER ROLE mlaa_app LOGIN PASSWORD 'local-demo-fake';
ALTER ROLE mlaa_maintenance LOGIN PASSWORD 'local-demo-fake';
GRANT CREATE ON DATABASE mlaa TO mlaa_migrator;

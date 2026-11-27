package dev.mlaa.global;

import dev.mlaa.global.testing.LocalContainers;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** 앱이 시험 DB(운영과 같은 PostgreSQL 18 컨테이너)에 붙어 뜨는지 — 드라이버·DB 변경 도구 연결 확인 */
@SpringBootTest
@Import(LocalContainers.class)
class ApplicationStartIntegrationTests {

  @Test
  void 앱이_뜬다() {}
}

package dev.mlaa.foundation.audit.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;

class AuditBasisTextTests {

  private static final UUID ID = UUID.fromString("0199a5c0-0000-7000-8000-000000000009");

  private static String text(String basis) {
    return AuditBasisText.of(basis, (id, version) -> version == 2 ? "프로젝트 편집자" : null);
  }

  @Test
  void 역할_할당은_역할_이름으로_말하고_ID는_내지_않는다() {
    assertThat(text("주체=사람 세션;할당=" + ID + ";역할판=2")).isEqualTo("「프로젝트 편집자」 역할");
    assertThat(text("주체=사람 세션;할당=" + ID + ";역할판=9")).isEqualTo("받은 역할");
    assertThat(text("주체=프로젝트 연결;할당=" + ID + ";역할판=2;처리=휴지통으로"))
        .isEqualTo("에이전트 연결 · 「프로젝트 편집자」 역할 · 휴지통으로");
    assertThat(text("주체=사람 세션;직접허용=" + ID)).isEqualTo("직접 켠 권한");
    assertThat(text("할당=" + ID + ";역할판=2;승인=" + ID)).isEqualTo("「프로젝트 편집자」 역할 · 패스키 승인");
    assertThat(text("할당=" + ID + ";역할판=2;승인=없음")).isEqualTo("「프로젝트 편집자」 역할");
  }

  @Test
  void 처리_종류와_서버_일도_말로_바꾼다() {
    assertThat(text("주체=사람 세션;역할=새 버전;자기 권한 넓힘=자기 계정")).isEqualTo("역할 새 버전 · 자기 계정이 가진 역할을 넓힘");
    assertThat(text("주체=사람 세션;내보내기=프로젝트 전체;줄=42")).isEqualTo("프로젝트 전체 내보내기 · 42줄");
    assertThat(text("주체=서버;설치 명령 · 환경 test · 판 0.3.0")).isEqualTo("서버 처리 · 설치 명령");
  }

  @Test
  void 보일_말이_없거나_모르는_키는_내지_않는다() {
    assertThat(text("주체=사람 세션")).isNull();
    assertThat(text(null)).isNull();
    assertThat(text("주체=사람 세션;새키=" + ID)).isNull();
  }
}

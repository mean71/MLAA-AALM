package dev.mlaa.foundation.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.foundation.auth.config.LoginLimitProperties;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.Seeds;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** 로그인 시작(패스키 도전값 발급)의 출발지 한도 — 한도 안은 그대로, 넘으면 429와 다시 할 수 있는 때. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(LocalContainers.class)
class LoginStartLimitIntegrationTests {

  private static final String OPTIONS = "/api/v1/auth/sessions/options";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired LoginLimitProperties limits;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
  }

  private MockHttpServletRequestBuilder start(String source) {
    return post(OPTIONS)
        .with(csrf())
        .contentType(MediaType.APPLICATION_JSON)
        .with(request -> {
          request.setRemoteAddr(source);
          return request;
        });
  }

  /** 한도만큼 채운다 — 분이 바뀌는 때에 걸치지 않게, 분의 끝 무렵이면 다음 분까지 기다린다 */
  private void fill(String source) throws Exception {
    long secondOfMinute = (System.currentTimeMillis() / 1000) % 60;
    if (secondOfMinute >= 45) {
      Thread.sleep((61 - secondOfMinute) * 1000);
    }
    for (int i = 0; i < limits.startsPerSource(); i++) {
      mvc.perform(start(source)).andExpect(status().isOk());
    }
  }

  @Test
  void 기본_한도는_한_곳의_청중이_함께_들어와도_닿지_않는_값이다() {
    assertThat(limits.startsPerSource()).isEqualTo(120);
    assertThat(limits.ceremonyCapacity()).isEqualTo(10_000);
  }

  @Test
  void 한도까지는_되고_넘으면_429와_다시_할_수_있는_때를_답한다() throws Exception {
    fill("203.0.113.10");

    MvcResult rejected =
        mvc.perform(start("203.0.113.10"))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/rate_limited"))
            .andExpect(jsonPath("$.status").value(429))
            .andExpect(jsonPath("$.ceremony_id").doesNotExist())
            .andReturn();

    String retryAfter = rejected.getResponse().getHeader(HttpHeaders.RETRY_AFTER);
    assertThat(retryAfter).isNotNull();
    assertThat(Long.parseLong(retryAfter)).isBetween(1L, 60L);
    assertThat(rejected.getResponse().getContentType()).contains("application/problem+json");
  }

  @Test
  void 다른_출발지는_따로_센다() throws Exception {
    fill("203.0.113.20");
    mvc.perform(start("203.0.113.20")).andExpect(status().isTooManyRequests());

    mvc.perform(start("203.0.113.21"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.ceremony_id").isString());
  }

  @Test
  void 창이_지나면_다시_시작할_수_있다() throws Exception {
    fill("203.0.113.30");
    mvc.perform(start("203.0.113.30")).andExpect(status().isTooManyRequests());

    // 창이 지난 것을 흉내 — 이번 분에 쌓인 셈을 앞 분으로 옮긴다
    Seeds.run(
        postgres,
        """
        update mlaa.rate_counter set window_start = window_start - interval '1 minute'
          where bucket = '로그인 시작(출발지)';
        """);

    mvc.perform(start("203.0.113.30")).andExpect(status().isOk());
  }

  @Test
  void 출발지_값은_남기지_않고_해시로만_센다() throws Exception {
    mvc.perform(start("203.0.113.40")).andExpect(status().isOk());
    mvc.perform(start("203.0.113.40")).andExpect(status().isOk());

    assertThat(
            Seeds.count(
                postgres,
                """
                select count(*) from mlaa.rate_counter
                where bucket = '로그인 시작(출발지)' and hits = 2 and octet_length(key_hash) = 32
                """))
        .isEqualTo(1);
  }
}

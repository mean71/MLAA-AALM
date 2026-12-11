package dev.mlaa.global;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.web.RequestContextFilter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultMatcher;

/** 모든 실패가 같은 모양(문제 응답)으로 나가고 요청 번호가 붙는지 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, ProblemProbeController.class})
class ProblemResponseIntegrationTests {

  private static final String UUID_PATTERN = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";

  @Autowired MockMvc mvc;

  private static ResultMatcher problemJson() {
    return content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
  }

  private static ResultMatcher requestId() {
    return header().string(RequestContextFilter.HEADER, matchesPattern(UUID_PATTERN));
  }

  @Test
  void 성공_응답에도_요청_번호가_붙는다() throws Exception {
    mvc.perform(get("/probe/ok").with(user("someone")))
        .andExpect(status().isOk())
        .andExpect(requestId());
  }

  @Test
  void 들어온_요청_번호는_믿지_않고_새로_만든다() throws Exception {
    mvc.perform(
            get("/probe/ok").with(user("someone")).header(RequestContextFilter.HEADER, "attacker"))
        .andExpect(header().string(RequestContextFilter.HEADER, not("attacker")))
        .andExpect(requestId());
  }

  @Test
  void API_응답은_아무것도_불러오지_않는_내용_보안_정책을_싣는다() throws Exception {
    String policy = "default-src 'none'; frame-ancestors 'none'";
    mvc.perform(get("/api/v1/public/signup-gate"))
        .andExpect(status().isOk())
        .andExpect(header().string("Content-Security-Policy", policy));
    mvc.perform(get("/probe/ok"))
        .andExpect(status().isUnauthorized())
        .andExpect(header().string("Content-Security-Policy", policy));
  }

  @Test
  void 처리기가_먼저_적은_내용_보안_정책은_그대로_둔다() throws Exception {
    mvc.perform(get("/probe/own-policy").with(user("someone")))
        .andExpect(status().isOk())
        .andExpect(header().stringValues("Content-Security-Policy", "default-src 'self'"));
  }

  @Test
  void 로그인하지_않으면_401_문제_응답() throws Exception {
    mvc.perform(get("/probe/ok"))
        .andExpect(status().isUnauthorized())
        .andExpect(problemJson())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/unauthenticated"))
        .andExpect(jsonPath("$.status").value(401))
        .andExpect(requestId());
  }

  @Test
  void 위조_방지_값이_없는_쓰기는_403_문제_응답() throws Exception {
    mvc.perform(
            post("/probe/input")
                .with(user("someone"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"a\"}"))
        .andExpect(status().isForbidden())
        .andExpect(problemJson())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"))
        .andExpect(requestId());
  }

  @Test
  void 모듈이_알린_실패는_계약의_문제_종류로_나간다() throws Exception {
    mvc.perform(get("/probe/not-visible").with(user("someone")))
        .andExpect(status().isNotFound())
        .andExpect(problemJson())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/not_visible"))
        .andExpect(jsonPath("$.title").isNotEmpty())
        .andExpect(jsonPath("$.status").value(404))
        .andExpect(requestId());
  }

  @Test
  void 읽을_수_없는_본문은_400_문제_응답() throws Exception {
    mvc.perform(
            post("/probe/input")
                .with(user("someone"))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{not json"))
        .andExpect(status().isBadRequest())
        .andExpect(problemJson())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/malformed_request"));
  }

  @Test
  void 형식에_맞지_않는_값은_422_문제_응답() throws Exception {
    mvc.perform(
            post("/probe/input")
                .with(user("someone"))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\" \"}"))
        .andExpect(status().is(422))
        .andExpect(problemJson())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"));
  }

  @Test
  void 없는_경로는_404_문제_응답() throws Exception {
    mvc.perform(get("/no-such-path").with(user("someone")))
        .andExpect(status().isNotFound())
        .andExpect(problemJson())
        .andExpect(jsonPath("$.status").value(404))
        .andExpect(requestId());
  }

  @Test
  void 허용하지_않는_메서드는_405_문제_응답() throws Exception {
    mvc.perform(post("/probe/ok").with(user("someone")).with(csrf()))
        .andExpect(status().isMethodNotAllowed())
        .andExpect(problemJson());
  }

  @Test
  void 서버_오류는_500_문제_응답이고_내부_사정을_싣지_않는다() throws Exception {
    mvc.perform(get("/probe/boom").with(user("someone")))
        .andExpect(status().isInternalServerError())
        .andExpect(problemJson())
        .andExpect(jsonPath("$.status").value(500))
        .andExpect(content().string(not(containsString("내부 사정"))))
        .andExpect(requestId());
  }
}

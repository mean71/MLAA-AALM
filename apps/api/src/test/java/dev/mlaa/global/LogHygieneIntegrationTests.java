package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.LogLines;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 로그 위생 — 가입 → 로그인 → 쓰기 한 바퀴(실패하는 로그인 · 사람 API에 온 접근 토큰 포함)를 돌린 뒤 모은 로그에 이메일 모양 · 세션 쿠키 값 · 접근 토큰 ·
 * 인증번호 · 등록 코드 · 표시 이름이 하나도 없다. 메일은 시험의 모음함으로 받는다(메일을 로그로 내는 로컬 방식은 켜지 않는다).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
@ExtendWith(OutputCaptureExtension.class)
class LogHygieneIntegrationTests {

  private static final Pattern EMAIL_SHAPE =
      Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
  private static final Pattern MAIL_CODE = Pattern.compile("(?<![0-9])[0-9]{6}(?![0-9])");

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  @Test
  void 가입_로그인_쓰기를_돌린_로그에_개인정보와_비밀값이_없다(CapturedOutput output) throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    outbox.clear();
    PasskeyFlows flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    List<String> secrets = new ArrayList<>();

    // 가입 — 인증번호 메일과 등록 코드
    String email = "hygiene.owner@example.test";
    String displayName = "위생 시험 이름 " + UUID.randomUUID().toString().substring(0, 8);
    secrets.add(email);
    JsonNode signedUp = flows.signup(email, "위생 시험 조직");
    for (MailPort.Message message : outbox.messages()) {
      secrets.add(message.to());
      Matcher code = MAIL_CODE.matcher(message.body());
      while (code.find()) {
        secrets.add(code.group());
      }
    }
    String registration = signedUp.path("registration_code").asString();
    assertThat(registration).isNotBlank();
    secrets.add(registration);

    // 로그인 — 등록하지 않은 기기로 한 번 실패한 뒤 등록한 기기로
    ClientPlatform device = flows.registerPasskey(registration);
    try {
      flows.login(flows.device());
    } catch (Exception | AssertionError expected) {
      // 등록하지 않은 기기는 로그인하지 못한다 — 그 실패의 로그도 본다
    }
    Cookie session = flows.login(device);
    secrets.add(session.getValue());

    // 쓰기 — 표시 이름 고치기
    int version =
        flows
            .body(mvc.perform(get("/api/v1/me").cookie(session)).andExpect(status().isOk()))
            .path("mem_ver")
            .asInt();
    mvc.perform(
            patch("/api/v1/me")
                .with(csrf())
                .cookie(session)
                .header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"member_name\":\"%s\",\"mem_ver\":%d}".formatted(displayName, version)))
        .andExpect(status().isOk());
    secrets.add(displayName);

    // 사람 API에 온 접근 토큰
    String bearer = "hygiene-access-" + UUID.randomUUID();
    mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + bearer))
        .andExpect(status().isUnauthorized());
    secrets.add(bearer);

    // 서버 로그(한 줄 JSON)만 본다 — 시험 도구가 찍는 요청 · 응답 본문은 서버 로그가 아니다
    String all =
        String.join("\n", LogLines.parse(output.getAll()).stream().map(Object::toString).toList());
    assertThat(LogLines.accessLines(all)).as("한 바퀴의 요청 한 줄 로그가 모였다").hasSizeGreaterThan(8);
    for (String secret : secrets) {
      assertThat(all).as("로그에 남으면 안 되는 값").doesNotContain(secret);
    }
    Matcher emails = EMAIL_SHAPE.matcher(all);
    assertThat(emails.find()).as("이메일 모양").isFalse();
  }
}

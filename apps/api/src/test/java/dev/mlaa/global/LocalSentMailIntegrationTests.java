package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.LocalSentMail;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

/** 로컬 보낸 메일 보기 — 로컬 실행처럼 실었을 때. 보낸 메일이 새것부터 보이고, 같은 PC에서 온 요청만 받는다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, LocalSentMail.class})
class LocalSentMailIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired MailPort mail;
  @Autowired LocalSentMail.Box box;

  @Test
  void 보낸_메일을_새것부터_보이고_받는_주소로_거른다() throws Exception {
    mail.send(new MailPort.Message("first@example.test", "MLAA 인증번호", "인증번호는 000000 입니다."));
    mail.send(new MailPort.Message("second@example.test", "MLAA 첫 접속 안내", "링크 본문"));

    mvc.perform(get(LocalSentMail.PATH))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.capacity").value(LocalSentMail.CAPACITY))
        .andExpect(jsonPath("$.mails[0].to").value("second@example.test"))
        .andExpect(jsonPath("$.mails[1].to").value("first@example.test"))
        .andExpect(jsonPath("$.mails[1].body").value("인증번호는 000000 입니다."))
        .andExpect(jsonPath("$.mails[1].sentAt").isNotEmpty());

    mvc.perform(get(LocalSentMail.PATH).param("to", "FIRST@"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.mails.length()").value(1))
        .andExpect(jsonPath("$.mails[0].subject").value("MLAA 인증번호"));
  }

  @Test
  void 상한을_넘으면_오래된_것부터_버린다() {
    for (int i = 0; i < LocalSentMail.CAPACITY + 5; i++) {
      mail.send(new MailPort.Message("cap-" + i + "@example.test", "제목", "본문"));
    }
    assertThat(box.list("cap-")).hasSize(LocalSentMail.CAPACITY);
    assertThat(box.list("cap-").getFirst().to())
        .isEqualTo("cap-" + (LocalSentMail.CAPACITY + 4) + "@example.test");
  }

  @Test
  void 같은_PC가_아닌_곳에서_온_요청은_거부한다() throws Exception {
    mvc.perform(
            get(LocalSentMail.PATH)
                .with(request -> {
                  request.setRemoteAddr("192.0.2.10");
                  return request;
                }))
        .andExpect(status().isForbidden());
  }

  @Test
  void 로그인_없이_열린다() throws Exception {
    mvc.perform(get(LocalSentMail.PATH)).andExpect(status().isOk());
  }
}

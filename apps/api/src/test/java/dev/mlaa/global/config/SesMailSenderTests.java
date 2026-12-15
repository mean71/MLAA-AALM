package dev.mlaa.global.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.common.MlaaException;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import software.amazon.awssdk.awscore.exception.AwsErrorDetails;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.SesV2ServiceClientConfiguration;
import software.amazon.awssdk.services.sesv2.model.AccountSuspendedException;
import software.amazon.awssdk.services.sesv2.model.MessageRejectedException;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;
import software.amazon.awssdk.services.sesv2.model.SendEmailResponse;
import software.amazon.awssdk.services.sesv2.model.SesV2Exception;
import software.amazon.awssdk.services.sesv2.model.TooManyRequestsException;

/** SES 발송기 — 가짜 클라이언트로 요청 모양 · 허용 목록 · 실패 분류 · 로그를 본다. 실제 AWS를 부르지 않는다. */
@ExtendWith(OutputCaptureExtension.class)
class SesMailSenderTests {

  private static final String FROM = "no-reply@test.example.test";
  private static final String CODE = "482913";
  private static final String LINK = "https://test.example.test/activate/one-time-token-value";

  /** 받은 요청을 모으고, 정해 준 대로 답하거나 실패한다 */
  static final class FakeSes implements SesV2Client {
    final List<SendEmailRequest> requests = new ArrayList<>();
    @Nullable Supplier<RuntimeException> failure;
    boolean closed;

    @Override
    public SendEmailResponse sendEmail(SendEmailRequest request) {
      requests.add(request);
      if (failure != null) {
        throw failure.get();
      }
      return SendEmailResponse.builder().messageId("fake-message-1").build();
    }

    @Override
    public String serviceName() {
      return "ses";
    }

    @Override
    public SesV2ServiceClientConfiguration serviceClientConfiguration() {
      throw new UnsupportedOperationException();
    }

    @Override
    public void close() {
      closed = true;
    }
  }

  private final FakeSes ses = new FakeSes();

  private SesMailSender sender(@Nullable List<String> allowlist) {
    return sender(allowlist, null);
  }

  private SesMailSender sender(
      @Nullable List<String> allowlist, @Nullable String configurationSet) {
    return new SesMailSender(
        new MailProperties("ses", FROM, "MLAA", allowlist, configurationSet), ses);
  }

  private static MailPort.Message message(String to) {
    return new MailPort.Message(to, "MLAA 가입 인증번호", "인증번호는 " + CODE + " 입니다. " + LINK);
  }

  @Test
  @DisplayName("[0013 10-2] 보낸이는 서비스 이름과 보내는 주소 — 받는 주소 하나 · 제목 · 본문을 UTF-8로 보낸다")
  void 보내는_주소_받는_주소_하나_제목_본문을_UTF8로_보낸다() {
    sender(null).send(message("someone@example.test"));

    SendEmailRequest sent = ses.requests.getFirst();
    assertThat(sent.fromEmailAddress()).isEqualTo("MLAA <" + FROM + ">");
    assertThat(sent.destination().toAddresses()).containsExactly("someone@example.test");
    assertThat(sent.destination().ccAddresses()).isEmpty();
    assertThat(sent.destination().bccAddresses()).isEmpty();
    assertThat(sent.content().simple().subject().data()).isEqualTo("MLAA 가입 인증번호");
    assertThat(sent.content().simple().subject().charset()).isEqualTo("UTF-8");
    assertThat(sent.content().simple().body().text().data()).contains(CODE, LINK);
    assertThat(sent.content().simple().body().text().charset()).isEqualTo("UTF-8");
    assertThat(sent.content().simple().body().html()).isNull();
  }

  @Test
  @DisplayName("[0013 10-2] 본문 끝에 답장을 받지 않는다는 줄과 문의하는 곳이 붙는다")
  void 본문_끝에_답장_안내가_붙는다() {
    sender(null).send(message("someone@example.test"));

    String body = ses.requests.getFirst().content().simple().body().text().data();
    assertThat(body).startsWith("인증번호는 " + CODE).endsWith("\n\n" + MailEnvelope.NO_REPLY_NOTICE);
    assertThat(MailEnvelope.NO_REPLY_NOTICE).contains("답장을 받지 않습니다", "문제 보고");
  }

  @Test
  @DisplayName("[0013 10-2] 보내는 이 이름이 비면 보낸이는 주소만이다")
  void 이름이_비면_주소만_보낸다() {
    new SesMailSender(new MailProperties("ses", FROM, " ", null, null), ses)
        .send(message("someone@example.test"));

    assertThat(ses.requests.getFirst().fromEmailAddress()).isEqualTo(FROM);
  }

  @Test
  @DisplayName("[0013 10-2] 한글 이름은 머리 인코딩해 보내고 줄바꿈이 든 이름은 받지 않는다")
  void 한글_이름은_인코딩하고_줄바꿈은_막는다() {
    assertThat(MailEnvelope.from("엠라", FROM)).isEqualTo("=?UTF-8?B?7Jeg6528?= <" + FROM + ">");
    assertThat(MailEnvelope.from("MLAA Test-1", FROM)).isEqualTo("MLAA Test-1 <" + FROM + ">");
    assertThatThrownBy(() -> MailEnvelope.from("MLAA\r\nBcc: x@example.test", FROM))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void 허용_목록이_있으면_그_안으로만_보낸다_대소문자는_가리지_않는다() {
    SesMailSender limited = sender(List.of(" Owner@Example.test ", ""));

    limited.send(message("owner@example.TEST"));

    assertThatThrownBy(() -> limited.send(message("stranger@example.test")))
        .isInstanceOf(MlaaException.class)
        .extracting(e -> ((MlaaException) e).errorCode())
        .isEqualTo(ErrorCode.TEMPORARILY_UNAVAILABLE);
    assertThat(ses.requests).hasSize(1);
  }

  @Test
  void 허용_목록이_없으면_제한하지_않는다() {
    sender(List.of()).send(message("anyone@example.test"));

    assertThat(ses.requests).hasSize(1);
  }

  @Test
  void 설정_세트_이름이_있으면_붙이고_없거나_비면_붙이지_않는다() {
    sender(null, " mail-events ").send(message("a@example.test"));
    sender(null, null).send(message("b@example.test"));
    sender(null, " ").send(message("c@example.test"));

    assertThat(ses.requests)
        .extracting(SendEmailRequest::configurationSetName)
        .containsExactly("mail-events", null, null);
  }

  @Test
  void SES가_거부하거나_연결이_끊기면_잠시_뒤에_다시_오류다() {
    List<Supplier<RuntimeException>> failures =
        List.of(
            () -> rejected(MessageRejectedException.builder(), 400, "MessageRejected"),
            () -> rejected(AccountSuspendedException.builder(), 400, "AccountSuspendedException"),
            () -> rejected(TooManyRequestsException.builder(), 429, "TooManyRequestsException"),
            () -> rejected(SesV2Exception.builder(), 403, "AccessDeniedException"),
            () -> SdkClientException.create("연결 끊김"));
    SesMailSender sender = sender(null);
    for (Supplier<RuntimeException> failure : failures) {
      ses.failure = failure;
      assertThatThrownBy(() -> sender.send(message("someone@example.test")))
          .isInstanceOf(MlaaException.class)
          .extracting(e -> ((MlaaException) e).errorCode())
          .isEqualTo(ErrorCode.TEMPORARILY_UNAVAILABLE);
    }
  }

  @Test
  void 오류를_고칠_곳으로_가른다() {
    assertThat(
            SesMailSender.kind(
                rejected(MessageRejectedException.builder(), 400, "MessageRejected")))
        .isEqualTo("거부");
    assertThat(
            SesMailSender.kind(
                rejected(AccountSuspendedException.builder(), 400, "AccountSuspendedException")))
        .isEqualTo("발신 설정");
    assertThat(
            SesMailSender.kind(
                rejected(TooManyRequestsException.builder(), 429, "TooManyRequestsException")))
        .isEqualTo("한도");
    assertThat(SesMailSender.kind(rejected(SesV2Exception.builder(), 403, "AccessDeniedException")))
        .isEqualTo("권한");
    assertThat(SesMailSender.kind(rejected(SesV2Exception.builder(), 500, "InternalFailure")))
        .isEqualTo("기타");
  }

  @Test
  void 로그에는_가린_주소와_결과만_남고_본문_번호_링크_주소_원문은_없다(CapturedOutput output) {
    SesMailSender sender = sender(List.of("someone@example.test"));
    sender.send(message("someone@example.test"));
    ses.failure = () -> rejected(MessageRejectedException.builder(), 400, "MessageRejected");
    assertThatThrownBy(() -> sender.send(message("someone@example.test")))
        .isInstanceOf(MlaaException.class);
    assertThatThrownBy(() -> sender.send(message("stranger@example.test")))
        .isInstanceOf(MlaaException.class);

    assertThat(output.getAll())
        .contains("메일 보냄", "s***@example.test", "fake-message-1")
        .contains("분류=거부", "분류=허용 목록 밖")
        .doesNotContain(CODE, LINK, "someone@", "stranger@", "가입 인증번호");
  }

  @Test
  void 주소를_가린다() {
    assertThat(SesMailSender.masked("hong@example.test")).isEqualTo("h***@example.test");
    assertThat(SesMailSender.masked("not-an-address")).isEqualTo("***");
    assertThat(SesMailSender.masked("@example.test")).isEqualTo("***");
  }

  @Test
  void 닫으면_클라이언트를_닫는다() {
    sender(null).destroy();

    assertThat(ses.closed).isTrue();
  }

  @Test
  void 자격_방식은_둘만_받는다() {
    assertThat(SesMailSender.credentials("default-chain")).isNotNull();
    assertThat(SesMailSender.credentials("static-fake")).isNotNull();
    assertThatThrownBy(() -> SesMailSender.credentials("profile"))
        .isInstanceOf(IllegalStateException.class);
  }

  private static SesV2Exception rejected(SesV2Exception.Builder builder, int status, String code) {
    return (SesV2Exception)
        builder
            .statusCode(status)
            .awsErrorDetails(AwsErrorDetails.builder().errorCode(code).build())
            .message("거부 사유 원문 someone@example.test")
            .build();
  }
}

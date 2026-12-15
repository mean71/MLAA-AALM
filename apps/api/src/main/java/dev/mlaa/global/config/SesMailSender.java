package dev.mlaa.global.config;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.common.MlaaException;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.SesV2ClientBuilder;
import software.amazon.awssdk.services.sesv2.model.AccountSuspendedException;
import software.amazon.awssdk.services.sesv2.model.LimitExceededException;
import software.amazon.awssdk.services.sesv2.model.MailFromDomainNotVerifiedException;
import software.amazon.awssdk.services.sesv2.model.MessageRejectedException;
import software.amazon.awssdk.services.sesv2.model.NotFoundException;
import software.amazon.awssdk.services.sesv2.model.SendEmailRequest;
import software.amazon.awssdk.services.sesv2.model.SendEmailResponse;
import software.amazon.awssdk.services.sesv2.model.SendingPausedException;
import software.amazon.awssdk.services.sesv2.model.SesV2Exception;
import software.amazon.awssdk.services.sesv2.model.TooManyRequestsException;

/**
 * 메일을 AWS 메일 서비스(SES)로 실제로 보낸다(방식 ses — test · prod).
 *
 * <p>자격 증명은 코드 · 설정에 없다 — 배포 환경은 기본 자격 사슬(서버 역할)을 쓴다. 받는 주소 허용 목록이 있으면(test, 발송 제한 해제 전) 그 안으로만
 * 보내고, 비면 제한하지 않는다. 설정 세트 이름이 있으면 모든 메일에 붙인다. 보내지 못하면 「잠시 뒤에 다시」 오류를 던진다. 로그에는 본문 · 제목 · 받는 주소 원문을
 * 남기지 않고 가린 주소와 결과 · 오류 분류만 남긴다.
 */
@Component
@ConditionalOnProperty(name = "mlaa.mail.mode", havingValue = "ses")
class SesMailSender implements MailPort, DisposableBean {

  private static final Logger log = LoggerFactory.getLogger(SesMailSender.class);

  /** 요청 스레드에서 보내므로 화면이 기다릴 수 있는 길이로 끊는다 [가설 — 측정 전]. 재시도는 SDK 기본(표준 방식)에 맡긴다. */
  static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);

  static final Duration READ_TIMEOUT = Duration.ofSeconds(5);
  static final Duration ATTEMPT_TIMEOUT = Duration.ofSeconds(5);
  static final Duration CALL_TIMEOUT = Duration.ofSeconds(10);

  private static final String CHARSET = "UTF-8";

  private final SesV2Client client;
  private final String from;
  private final Set<String> allowlist;
  private final @Nullable String configurationSet;

  @Autowired
  SesMailSender(MailProperties mail, AwsProperties aws) {
    this(mail, client(aws));
  }

  /** 시험이 가짜 클라이언트를 넣는 자리 */
  SesMailSender(MailProperties mail, SesV2Client client) {
    this.client = client;
    this.from = MailEnvelope.from(mail.fromName(), mail.fromAddress());
    List<String> given = mail.recipientAllowlist();
    this.allowlist =
        given == null
            ? Set.of()
            : given.stream()
                .map(SesMailSender::normalized)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
    String set = mail.configurationSet();
    this.configurationSet = set == null || set.isBlank() ? null : set.strip();
  }

  static SesV2Client client(AwsProperties aws) {
    SesV2ClientBuilder builder =
        SesV2Client.builder()
            .region(Region.of(aws.region()))
            .credentialsProvider(credentials(aws.credentialsMode()))
            .httpClientBuilder(
                UrlConnectionHttpClient.builder()
                    .connectionTimeout(CONNECT_TIMEOUT)
                    .socketTimeout(READ_TIMEOUT))
            .overrideConfiguration(
                c -> c.apiCallAttemptTimeout(ATTEMPT_TIMEOUT).apiCallTimeout(CALL_TIMEOUT));
    String endpoint = aws.endpointOverride();
    if (endpoint != null && !endpoint.isBlank()) {
      builder.endpointOverride(URI.create(endpoint.strip()));
    }
    return builder.build();
  }

  /** 자격 방식(설정 값 목록 S-22) — 배포 환경은 시동 검사가 default-chain만 받는다 */
  static AwsCredentialsProvider credentials(String mode) {
    return switch (mode) {
      case "default-chain" -> DefaultCredentialsProvider.builder().build();
      // 로컬 대역용 가짜 자격 — 실제 AWS는 받지 않는다
      case "static-fake" ->
          StaticCredentialsProvider.create(AwsBasicCredentials.create("local", "local"));
      default -> throw new IllegalStateException("모르는 자격 방식: " + mode);
    };
  }

  @Override
  public void send(Message message) {
    String to = message.to().strip();
    String shown = masked(to);
    if (!allowlist.isEmpty() && !allowlist.contains(normalized(to))) {
      log.warn("메일 보내지 못함 분류=허용 목록 밖 받는 주소={}", shown);
      throw notSent();
    }
    SendEmailResponse response;
    try {
      response = client.sendEmail(request(to, message));
    } catch (SesV2Exception e) {
      log.warn(
          "메일 보내지 못함 분류={} 상태={} 오류 코드={} 받는 주소={}", kind(e), e.statusCode(), errorCode(e), shown);
      throw notSent();
    } catch (SdkException e) {
      log.warn("메일 보내지 못함 분류=연결 종류={} 받는 주소={}", e.getClass().getSimpleName(), shown);
      throw notSent();
    }
    log.info("메일 보냄 받는 주소={} 메시지 ID={}", shown, response.messageId());
  }

  /** 설정 세트 이름이 있으면 붙인다 — 붙인 메일만 반송 · 불만 사건이 나온다 */
  private SendEmailRequest request(String to, Message message) {
    SendEmailRequest.Builder builder =
        SendEmailRequest.builder()
            .fromEmailAddress(from)
            .destination(d -> d.toAddresses(to))
            .content(c ->
                c.simple(m ->
                    m.subject(s -> s.data(message.subject()).charset(CHARSET))
                        .body(b ->
                            b.text(
                                t -> t.data(MailEnvelope.body(message.body())).charset(CHARSET)))));
    if (configurationSet != null) {
      builder.configurationSetName(configurationSet);
    }
    return builder.build();
  }

  /** 오류 분류 — 운영자가 로그만 보고 어디를 고칠지 알게 */
  static String kind(SesV2Exception e) {
    if (e instanceof MessageRejectedException) {
      return "거부";
    }
    if (e instanceof MailFromDomainNotVerifiedException
        || e instanceof AccountSuspendedException
        || e instanceof SendingPausedException
        || e instanceof NotFoundException) {
      return "발신 설정";
    }
    if (e instanceof LimitExceededException || e instanceof TooManyRequestsException) {
      return "한도";
    }
    if (e.statusCode() == 403) {
      return "권한";
    }
    return "기타";
  }

  private static @Nullable String errorCode(SesV2Exception e) {
    return e.awsErrorDetails() == null ? null : e.awsErrorDetails().errorCode();
  }

  private static MlaaException notSent() {
    return new MlaaException(ErrorCode.TEMPORARILY_UNAVAILABLE, "메일을 보내지 못했습니다");
  }

  private static String normalized(String address) {
    return address.strip().toLowerCase(Locale.ROOT);
  }

  /** 받는 주소의 가린 꼴 — 첫 글자와 도메인만 */
  static String masked(String address) {
    int at = address.lastIndexOf('@');
    if (at <= 0) {
      return "***";
    }
    return address.charAt(0) + "***" + address.substring(at);
  }

  @Override
  public void destroy() {
    client.close();
  }
}

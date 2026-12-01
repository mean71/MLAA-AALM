package dev.mlaa.admin.operator.service;

import dev.mlaa.admin.operator.domain.BootstrapRequest;
import dev.mlaa.admin.operator.domain.BootstrapResult;
import dev.mlaa.admin.operator.domain.BootstrapState;
import dev.mlaa.admin.operator.mapper.OperatorBootstrapMapper;
import dev.mlaa.foundation.account.api.OperatorAccountsApi;
import dev.mlaa.foundation.account.api.OperatorAccountsApi.FirstAdmin;
import dev.mlaa.foundation.account.api.OperatorAccountsApi.Installed;
import dev.mlaa.foundation.account.api.OperatorAccountsApi.NewCode;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.group.api.GroupApi;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MailPort;
import dev.mlaa.global.common.PublicLinks;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 첫 서비스 관리자 설치 — 운영 조직과 그 첫 계정들을 한 번 만들고, 첫 접속 링크를 설정한 주소로 메일로만 보낸다.
 *
 * <p>차례: 설치 잠금 → 상태 다시 읽기 → 한 트랜잭션 → 커밋 뒤 메일. 상태는 저장하지 않고 DB 함수로 계산한다(설치 전 · 첫 관리자 대기 · 설치 끝). 다시
 * 실행해도 바뀌는 것이 없고, 첫 관리자가 패스키를 등록하기 전에만 링크를 다시 보낼 수 있다. 결과 줄에는 링크 · 코드 · 주소 원문이 없다. 서버 운영자가 배포 단계에서
 * 실행하는 명령이라 로그인 세션 밖이다 — 조직 밖 사건은 서비스 관리자 · 행위 칸이 비고, 운영 조직 감사는 계정 칸이 비고 출처가 「서버 상태」다.
 */
@Service
public class OperatorBootstrapService {

  private static final Logger log = LoggerFactory.getLogger(OperatorBootstrapService.class);
  private static final UUID OPERATOR = GroupApi.OPERATOR_ORGANIZATION_ID;
  private static final DateTimeFormatter WHEN =
      DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneId.of("Asia/Seoul"));

  private final OperatorBootstrapMapper mapper;
  private final GroupApi groups;
  private final OperatorAccountsApi accounts;
  private final AuditLog audit;
  private final DbScope scope;
  private final MailPort mail;
  private final PublicLinks links;
  private final TransactionTemplate transaction;
  private final Clock clock;
  private final String environment;

  OperatorBootstrapService(
      OperatorBootstrapMapper mapper,
      GroupApi groups,
      OperatorAccountsApi accounts,
      AuditLog audit,
      DbScope scope,
      MailPort mail,
      PublicLinks links,
      PlatformTransactionManager manager,
      Clock clock,
      @Value("${MK1_ENV:}") String environment) {
    this.mapper = mapper;
    this.groups = groups;
    this.accounts = accounts;
    this.audit = audit;
    this.scope = scope;
    this.mail = mail;
    this.links = links;
    this.transaction = new TransactionTemplate(manager);
    this.clock = clock;
    this.environment = environment;
  }

  /** 트랜잭션 안의 결과 — 메일로 보낼 새 코드가 있으면 함께 */
  private record Step(BootstrapState state, int exitCode, String text, @Nullable NewCode code) {}

  /** 설치 명령 한 번 */
  public BootstrapResult run(BootstrapRequest request) {
    String problem = request.problem();
    if (problem != null) {
      return new BootstrapResult(
          BootstrapState.NOT_INSTALLED, BootstrapResult.STOPPED, "설치 결과 — 멈춤: " + problem);
    }
    Step step = transaction.execute(status -> work(request));
    if (step == null) {
      throw new IllegalStateException("설치 처리가 결과를 내지 않았다");
    }
    NewCode code = step.code();
    if (code == null) {
      return new BootstrapResult(step.state(), step.exitCode(), step.text());
    }
    String sent = " · 링크 보냄(" + request.maskedEmail() + ") · 링크 기한 " + when(code.expiresAt());
    try {
      mail.send(message(request.adminEmail(), code));
    } catch (RuntimeException e) {
      log.warn(
          "첫 서비스 관리자 첫 접속 메일을 보내지 못함 — 코드 ID={} 오류={}", code.id(), e.getClass().getSimpleName());
      return new BootstrapResult(
          step.state(),
          BootstrapResult.MAIL_FAILED,
          step.text() + " · 메일을 보내지 못함 — 다시 보내기로(mlaa.bootstrap.resend=true)");
    }
    return new BootstrapResult(step.state(), step.exitCode(), step.text() + sent);
  }

  private Step work(BootstrapRequest request) {
    scope.organization(OPERATOR);
    mapper.lock();
    BootstrapState state = mapper.state().state();
    if (state == BootstrapState.NOT_INSTALLED) {
      return install(request);
    }
    FirstAdmin admin = accounts.firstAdmin(OPERATOR);
    if (admin == null) {
      return stop(state, "운영 조직은 있으나 서비스 관리자 계정 · 연결이 없다 — 사람이 확인한다");
    }
    if (!admin.email().equals(request.adminEmail())) {
      return stop(state, "설정의 첫 관리자 주소가 저장된 주소와 다르다 — 바꾸지 않는다");
    }
    if (state == BootstrapState.DONE) {
      if (request.resend()) {
        return stop(state, "첫 관리자가 이미 패스키를 등록해 다시 보내지 않는다(서비스 관리자 복구는 따로)");
      }
      return new Step(state, BootstrapResult.OK, line(state, "바꾼 것 없음"), null);
    }
    if (!request.resend()) {
      OffsetDateTime expires = admin.codeExpiresAt();
      String link =
          expires == null
              ? "쓸 수 있는 링크 없음 — 다시 보내기로"
              : "링크 기한 "
                  + when(expires)
                  + (expires.isAfter(OffsetDateTime.now(clock)) ? "" : "(지남 — 다시 보내기로)");
      return new Step(
          state,
          BootstrapResult.OK,
          line(state, "바꾼 것 없음 · 받는 주소 " + request.maskedEmail() + " · " + link),
          null);
    }
    NewCode code = accounts.reissue(OPERATOR, admin);
    audit.installEvent("첫 서비스 관리자 링크 다시 보냄", admin.adminAccountId(), code.id(), basis());
    return new Step(state, BootstrapResult.OK, line(state, "쓰지 않은 링크를 거두고 새 링크를 냄"), code);
  }

  private Step install(BootstrapRequest request) {
    UUID ownerAccountId = Ids.next();
    groups.createOperator(request.organizationName(), ownerAccountId);
    groups.initializePolicyForSignup(OPERATOR);
    Installed installed =
        accounts.install(OPERATOR, ownerAccountId, request.adminName(), request.adminEmail());
    String basis = basis();
    audit.installEvent("운영 조직 준비", OPERATOR, null, basis);
    audit.installEvent("첫 서비스 관리자 발급", installed.adminAccountId(), installed.code().id(), basis);
    audit.serverAllowed(
        OPERATOR, AuditEntry.of("P-ACCOUNT-ISSUE", installed.adminAccountId()).judged(basis, null));
    return new Step(
        BootstrapState.WAITING,
        BootstrapResult.OK,
        line(BootstrapState.WAITING, "운영 조직과 첫 서비스 관리자 계정을 만듦"),
        installed.code());
  }

  private static Step stop(BootstrapState state, String why) {
    return new Step(
        state, BootstrapResult.STOPPED, "설치 결과 — 멈춤: " + why + " · 상태 " + state.label(), null);
  }

  private static String line(BootstrapState state, String what) {
    return "설치 결과 — 상태 " + state.label() + " · " + what;
  }

  /** 조직 밖 사건 · 감사의 근거 — 명령 · 환경 · 판 */
  private String basis() {
    String version = OperatorBootstrapService.class.getPackage().getImplementationVersion();
    return "설치 명령 · 환경 "
        + (environment.isBlank() ? "알 수 없음" : environment)
        + " · 판 "
        + (version == null ? "알 수 없음" : version);
  }

  private static String when(OffsetDateTime at) {
    return WHEN.format(at) + "(한국 시간)";
  }

  private MailPort.Message message(String to, NewCode code) {
    return new MailPort.Message(
        to,
        "MLAA 첫 접속 안내",
        "MLAA 서비스 관리자 계정의 첫 접속을 아래 링크에서 마쳐 주세요(이메일 인증 → 패스키 등록). "
            + links.activation(code.code())
            + " 이 링크는 한 번만 쓸 수 있고 "
            + when(code.expiresAt())
            + "까지 쓸 수 있습니다.");
  }
}

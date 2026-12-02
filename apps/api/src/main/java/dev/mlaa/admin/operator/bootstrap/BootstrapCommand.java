package dev.mlaa.admin.operator.bootstrap;

import dev.mlaa.admin.operator.domain.BootstrapResult;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * 설치 명령의 입구 — `--mlaa.bootstrap.run=first-admin`으로 실행 파일을 한 번 돌리면 시동 검사(설정 · DB 환경 표지)를 다 지난 뒤 설치를
 * 한 번 하고, 결과 줄 하나를 표준 출력에 내고, 종료 코드로 끝난다(웹은 띄우지 않는다).
 *
 * <p>배포 단계(시연 · 운영)에서 배포 승인을 받은 사람이 배포 스크립트로만 실행한다. 운영 DB에 손 SQL로 만들지 않는다.
 */
@Component
@ConditionalOnProperty(name = "mlaa.bootstrap.run")
class BootstrapCommand implements ApplicationRunner, ExitCodeGenerator {

  private final OperatorBootstrapService service;
  private final BootstrapProperties properties;
  private volatile int exitCode = BootstrapResult.STOPPED;

  BootstrapCommand(OperatorBootstrapService service, BootstrapProperties properties) {
    this.service = service;
    this.properties = properties;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (!BootstrapProperties.FIRST_ADMIN.equals(properties.run())) {
      // 시동 검사가 먼저 막는다 — 여기 닿으면 검사가 빠진 것
      throw new IllegalStateException("모르는 명령이다");
    }
    BootstrapResult result = service.run(properties.request());
    exitCode = result.exitCode();
    // 결과 줄은 로그 형식(JSON)과 섞지 않고 사람이 읽는 한 줄로 낸다 — 링크 · 코드 · 주소 원문 없음
    PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
    out.println(result.line());
  }

  @Override
  public int getExitCode() {
    return exitCode;
  }
}

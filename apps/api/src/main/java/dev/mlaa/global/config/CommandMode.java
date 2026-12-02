package dev.mlaa.global.config;

import java.util.Map;
import org.springframework.boot.context.event.ApplicationEnvironmentPreparedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.Environment;
import org.springframework.core.env.MapPropertySource;

/**
 * 한 번 실행하는 명령(설치 명령 `mlaa.bootstrap.run`)이면 웹 포트를 열지 않는다(`server.port=-1`) — 같은 실행 파일을 일회용으로 돌려도
 * 서비스 포트를 잡지 않고 요청을 받지 않는다. 앱의 빈 구성은 서버와 같다.
 *
 * <p>설정을 다 읽은 직후, 웹 서버를 만들기 전에 돈다. 명령이 끝나면 시작점이 종료 코드로 끝낸다.
 */
public class CommandMode implements ApplicationListener<ApplicationEnvironmentPreparedEvent> {

  static final String RUN = "mlaa.bootstrap.run";

  /** 이 실행이 한 번 실행하는 명령인가 — 시작점도 같은 설정 키로 판정한다 */
  static boolean requested(Environment environment) {
    String run = environment.getProperty(RUN);
    return run != null && !run.isBlank();
  }

  @Override
  public void onApplicationEvent(ApplicationEnvironmentPreparedEvent event) {
    ConfigurableEnvironment environment = event.getEnvironment();
    if (requested(environment)) {
      environment
          .getPropertySources()
          .addFirst(new MapPropertySource("mlaa-command-mode", Map.of("server.port", "-1")));
    }
  }
}

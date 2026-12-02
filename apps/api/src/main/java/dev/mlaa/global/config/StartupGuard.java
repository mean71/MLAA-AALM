package dev.mlaa.global.config;

import java.util.Arrays;
import java.util.List;
import org.springframework.boot.context.event.ApplicationEnvironmentPreparedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.core.env.ConfigurableEnvironment;

/** 설정을 다 읽은 직후, 다른 것이 뜨기 전에 시동 검사를 돌린다. 어긋난 것이 있으면 전부를 한 메시지로 내고 뜨지 않는다. */
public class StartupGuard implements ApplicationListener<ApplicationEnvironmentPreparedEvent> {

  @Override
  public void onApplicationEvent(ApplicationEnvironmentPreparedEvent event) {
    ConfigurableEnvironment environment = event.getEnvironment();
    List<String> violations =
        StartupChecks.violations(
            environment::getProperty,
            System::getenv,
            Arrays.asList(environment.getActiveProfiles()));
    if (!violations.isEmpty()) {
      throw new IllegalStateException(
          "환경 설정이 어긋나 서버를 띄우지 않는다:\n - " + String.join("\n - ", violations));
    }
  }
}

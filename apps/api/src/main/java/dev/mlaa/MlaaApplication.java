// 앱 시작점 — 모듈 경계 검사(Spring Modulith)가 이 패키지 아래를 모듈로 읽는다
package dev.mlaa;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.modulith.Modulithic;

@Modulithic(
    systemName = "MLAA",
    sharedModules = {"global"})
@SpringBootApplication
@ConfigurationPropertiesScan
public class MlaaApplication {
  public static void main(String[] args) {
    ConfigurableApplicationContext context = SpringApplication.run(MlaaApplication.class, args);
    // 한 번 실행하는 명령(설치)은 할 일을 마치면 그 결과의 종료 코드로 끝난다
    String command = context.getEnvironment().getProperty("mlaa.bootstrap.run");
    if (command != null && !command.isBlank()) {
      System.exit(SpringApplication.exit(context));
    }
  }
}

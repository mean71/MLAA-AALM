// 앱 시작점 — 모듈 경계 검사(Spring Modulith)가 이 패키지 아래를 모듈로 읽는다
package dev.mlaa;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.modulith.Modulithic;

@Modulithic(
    systemName = "MLAA",
    sharedModules = {"global"})
@SpringBootApplication
@ConfigurationPropertiesScan
public class MlaaApplication {
  public static void main(String[] args) {
    SpringApplication.run(MlaaApplication.class, args);
  }
}

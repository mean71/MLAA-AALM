package dev.mlaa.global;

import dev.mlaa.MlaaApplication;
import dev.mlaa.global.testing.LocalContainers;
import org.springframework.boot.SpringApplication;

/** 로컬 실행 — DB 컨테이너를 같이 띄워 앱을 켠다. 실행: ./gradlew bootTestRun */
public class LocalRunApplication {

  public static void main(String[] args) {
    SpringApplication.from(MlaaApplication::main).with(LocalContainers.class).run(args);
  }
}

package dev.mlaa.global;

import dev.mlaa.MlaaApplication;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.LocalSeed;
import org.springframework.boot.SpringApplication;

/** 로컬 실행 — DB 컨테이너를 같이 띄우고 바탕 자료(씨앗)를 넣어 앱을 켠다. 실행: ./gradlew bootTestRun */
public class LocalRunApplication {

  public static void main(String[] args) {
    SpringApplication.from(MlaaApplication::main)
        .with(LocalContainers.class, LocalSeed.class)
        .run(args);
  }
}

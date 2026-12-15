// 서버 앱 빌드. 판은 여기와 gradle/wrapper에서 고정하고, 전이 의존성까지 gradle.lockfile로 잠근다
// 판 바꾸기: 아래 판을 고친 뒤 ./gradlew dependencies --write-locks 로 잠금 파일을 다시 쓰고 함께 커밋한다
// 포매터(Spotless)와 린터(Error Prone)는 build에 물려 있다 — 형식만 고치기: ./gradlew spotlessApply
import net.ltgt.gradle.errorprone.errorprone
import org.springframework.boot.gradle.plugin.SpringBootPlugin

plugins {
    java
    id("org.springframework.boot") version "4.1.2"
    id("com.diffplug.spotless") version "8.12.0"
    id("net.ltgt.errorprone") version "5.2.0"
}

group = "dev.mlaa"
version = "0.0.1-SNAPSHOT"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
}

dependencyLocking {
    lockAllConfigurations()
}

dependencies {
    // Spring Boot가 관리하는 판(Security·Flyway·PostgreSQL 드라이버·Testcontainers·Micrometer 등)은 Boot 판을 따른다
    // 강제 플랫폼 — 전이 의존성이 더 높은 판을 요구해도 Boot가 시험한 조합에 묶어 둔다(패스키 검증 라이브러리가 Jackson을 올리려 함)
    implementation(enforcedPlatform(SpringBootPlugin.BOM_COORDINATES))
    // Boot 관리 밖
    implementation(platform("org.springframework.modulith:spring-modulith-bom:2.1.2"))
    implementation("org.mybatis.spring.boot:mybatis-spring-boot-starter:4.1.0")
    // AWS 메일 서비스(SES 2판 API) — 판은 SDK BOM 하나로 고정. HTTP 클라이언트는 JDK 내장 연결을 쓰는 가벼운 것 하나만 둔다
    // (기본으로 딸려 오는 Apache 5 · Netty 클라이언트를 빼면 실행 파일이 약 7MB 작고 라이브러리가 18개 적다)
    implementation(platform("software.amazon.awssdk:bom:2.59.0"))
    implementation("software.amazon.awssdk:sesv2") {
        exclude(group = "software.amazon.awssdk", module = "netty-nio-client")
        exclude(group = "software.amazon.awssdk", module = "apache-client")
        exclude(group = "software.amazon.awssdk", module = "apache5-client")
    }
    implementation("software.amazon.awssdk:url-connection-client")

    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-security")
    // 패스키 검증 부품 — 필터는 쓰지 않고 검증 부품만 쓴다(경로 · 본문은 API 계약대로)
    implementation("org.springframework.security:spring-security-webauthn")
    // 에이전트 연결의 인가 서버(OAuth) — 판은 Boot가 관리하는 Security 판을 따른다. 필요한 끝점만 켠다
    implementation("org.springframework.security:spring-security-oauth2-authorization-server")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("org.springframework.modulith:spring-modulith-api")
    // 에이전트 입구(MCP) 전송 부품 — 스타터 없이 이 하나만. 모델 호출 부품은 들이지 않는다
    implementation("org.springframework.ai:mcp-spring-webmvc:2.0.2")
    runtimeOnly("org.postgresql:postgresql")

    errorprone("com.google.errorprone:error_prone_core:2.53.0")

    testImplementation(enforcedPlatform(SpringBootPlugin.BOM_COORDINATES))
    testImplementation(platform("org.springframework.modulith:spring-modulith-bom:2.1.2"))
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-security-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.springframework.modulith:spring-modulith-core")
    testImplementation("org.springframework.modulith:spring-modulith-docs")
    // 소프트웨어 인증 기기 — 진짜 기기 없이 패스키 등록 · 로그인 자료를 만든다
    testImplementation("com.webauthn4j:webauthn4j-test:0.31.10.RELEASE")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

spotless {
    java {
        target("src/*/java/**/*.java")
        googleJavaFormat("2.0.0")
    }
}

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    // 린터 경고는 빌드를 멈춘다(오류로 올림)
    // 시험 이름은 한국어로 쓴다 — 식별자의 한글을 막는 규칙 하나만 끈다
    options.errorprone.disable("UnicodeInCode")
    options.compilerArgs.add("-Werror")
}

tasks.test {
    useJUnitPlatform()
    // 시험 묶음이 늘어 기본 힙(512MB)에서 시험 실행기가 메모리 부족으로 멈췄다 — 붙잡아 두는 스프링 문맥 수에 맞춰 올린다
    maxHeapSize = "1g"
    // DB 대기는 연결별 제한으로 먼저 끊고, 시험·준비·정리 단계에도 마지막 시간 상한을 둔다.
    systemProperty("junit.jupiter.execution.timeout.default", "2 m")
    systemProperty("junit.jupiter.execution.timeout.thread.mode.default", "SAME_THREAD")
}

// 흐름 시험용 서버 실행 — 한 출발지에서 흐름 시험 전체가 인증번호를 받으므로 출발지 상한만 넉넉히 둔다(운영 기본값은 그대로)
tasks.named<org.springframework.boot.gradle.tasks.run.BootRun>("bootTestRun") {
    systemProperty("mlaa.signup-code.sends-per-source", "1000")
    // 흐름 시험 전체가 한 출발지에서 로그인한다 — 로그인 시작 한도도 넉넉히 둔다(운영 기본값은 그대로)
    systemProperty("mlaa.auth.login-limit.starts-per-source", "10000")
    // 흐름 시험은 에이전트 연결(인가 · 동의)까지 간다 — 시험 서버는 입구를 연다(기본은 닫힘)
    systemProperty("mlaa.agent.mcp.enabled", "true")
}

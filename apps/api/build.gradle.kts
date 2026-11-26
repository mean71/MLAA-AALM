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
    implementation(platform(SpringBootPlugin.BOM_COORDINATES))
    // Boot 관리 밖
    implementation(platform("org.springframework.modulith:spring-modulith-bom:2.1.2"))
    implementation("org.mybatis.spring.boot:mybatis-spring-boot-starter:4.1.0")

    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("org.springframework.modulith:spring-modulith-api")
    runtimeOnly("org.postgresql:postgresql")

    errorprone("com.google.errorprone:error_prone_core:2.53.0")

    testImplementation(platform(SpringBootPlugin.BOM_COORDINATES))
    testImplementation(platform("org.springframework.modulith:spring-modulith-bom:2.1.2"))
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-security-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.springframework.modulith:spring-modulith-core")
    testImplementation("org.springframework.modulith:spring-modulith-docs")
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
}

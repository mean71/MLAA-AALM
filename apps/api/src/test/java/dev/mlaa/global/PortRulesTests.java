package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.SessionPort;
import org.junit.jupiter.api.Test;

/** 공개 포트의 자리와 이름은 모듈 공개 면의 일부다. */
class PortRulesTests {
  @Test
  void 권한과_세션은_port의_공개_면이다() {
    assertThat(AuthorizationPort.class.getPackageName()).isEqualTo("dev.mlaa.global.port");
    assertThat(SessionPort.class.getPackageName()).isEqualTo("dev.mlaa.global.port");
    assertThat(
            AuthorizationPort.class
                .getPackage()
                .getAnnotation(org.springframework.modulith.NamedInterface.class)
                .value())
        .containsExactly("port");
  }

  @Test
  void common에는_이전_포트가_남지_않는다() {
    assertThat(LayerRulesTests.CLASSES.stream().map(c -> c.getName()).toList())
        .doesNotContain(
            "dev.mlaa.global.common.PermissionPort", "dev.mlaa.global.common.SessionPort");
  }
}

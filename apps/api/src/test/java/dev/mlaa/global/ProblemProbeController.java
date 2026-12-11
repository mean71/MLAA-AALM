package dev.mlaa.global;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 오류 응답 시험용 입구(시험에서만 쓴다) */
@RestController
class ProblemProbeController {

  record Input(@NotBlank String name) {}

  @GetMapping("/probe/ok")
  String ok() {
    return "ok";
  }

  @GetMapping("/probe/own-policy")
  String ownPolicy(HttpServletResponse response) {
    response.setHeader("Content-Security-Policy", "default-src 'self'");
    return "ok";
  }

  @GetMapping("/probe/not-visible")
  String notVisible() {
    throw new MlaaException(ErrorCode.NOT_VISIBLE);
  }

  @GetMapping("/probe/boom")
  String boom() {
    throw new IllegalStateException("내부 사정 — 응답에 나가면 안 되는 글");
  }

  @PostMapping("/probe/input")
  String input(@Valid @RequestBody Input input) {
    return input.name();
  }
}

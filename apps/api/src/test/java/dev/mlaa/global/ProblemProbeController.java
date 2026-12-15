package dev.mlaa.global;

import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.sql.Statement;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 오류 응답 시험용 입구(시험에서만 쓴다) */
@RestController
class ProblemProbeController {

  /** 유일 제약 위반으로 넣는 값 — 로그에 나오면 안 된다 */
  static final String DUPLICATE_EMAIL = "probe.duplicate@example.test";

  record Input(@NotBlank String name) {}

  private final JdbcTemplate jdbc;

  ProblemProbeController(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @GetMapping("/probe/items/{itemId}")
  String item(@PathVariable String itemId) {
    return "ok";
  }

  /** 같은 값을 유일 칸에 두 번 넣어 DB 오류(유일 제약 위반)를 낸다 — 처리기가 500으로 답하게 한다 */
  @GetMapping("/probe/duplicate")
  String duplicate() {
    jdbc.execute(
        (ConnectionCallback<Void>)
            connection -> {
              try (Statement statement = connection.createStatement()) {
                statement.execute(
                    "create temporary table if not exists probe_unique (email text primary key)");
                statement.execute("delete from probe_unique");
                String insert = "insert into probe_unique values ('" + DUPLICATE_EMAIL + "')";
                statement.execute(insert);
                statement.execute(insert);
              }
              return null;
            });
    return "ok";
  }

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

  /** 예상 못 한 예외의 글 — 응답에도 로그에도 나가면 안 된다 */
  static final String BOOM_TEXT = "내부 사정 — 응답에 나가면 안 되는 글";

  @GetMapping("/probe/boom")
  String boom() {
    throw new IllegalStateException(BOOM_TEXT);
  }

  @PostMapping("/probe/input")
  String input(@Valid @RequestBody Input input) {
    return input.name();
  }
}

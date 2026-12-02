package dev.mlaa.global.testing;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

/**
 * DB 정책 시험 파일(db/policy/*.sql)을 단계로 읽는다.
 *
 * <p>단계는 머리 줄(@test · @plan · @do 가운데 하나, @as 접속 계정, @expect, @want)과 SQL, 끝 줄(@end)로 이뤄진다. 파일 이름
 * 차례로, 파일 안에서는 위에서 아래로 돈다.
 */
public final class PolicyScript {

  /** 단계의 종류 */
  public enum Kind {
    /** 기대(성공 · 실패, 마지막 출력 줄)를 보는 시험 */
    TEST,
    /** 조회가 색인을 타는지 보는 시험 */
    PLAN,
    /** 준비 — 실패하지만 않으면 된다 */
    DO
  }

  /**
   * 단계 하나.
   *
   * @param file 파일 이름
   * @param kind 종류
   * @param name 시험 이름
   * @param account 접속 계정(admin이면 관리자 계정)
   * @param expectOk 성공해야 하면 참
   * @param want 마지막 출력 줄의 기대값. 없으면 보지 않는다
   * @param sql 실행할 SQL
   */
  public record Step(
      String file,
      Kind kind,
      String name,
      String account,
      boolean expectOk,
      @Nullable String want,
      String sql) {}

  private PolicyScript() {}

  /** 클래스패스의 db/policy에서 이름이 prefix로 시작하는 파일을 이름 차례로 읽는다. */
  public static List<Step> load(String prefix) throws IOException {
    Resource[] files =
        new PathMatchingResourcePatternResolver()
            .getResources("classpath:db/policy/" + prefix + "*.sql");
    List<Resource> sorted = new ArrayList<>(List.of(files));
    sorted.sort(
        (a, b) -> String.valueOf(a.getFilename()).compareTo(String.valueOf(b.getFilename())));
    List<Step> steps = new ArrayList<>();
    for (Resource file : sorted) {
      steps.addAll(
          parse(
              String.valueOf(file.getFilename()), file.getContentAsString(StandardCharsets.UTF_8)));
    }
    return steps;
  }

  static List<Step> parse(String file, String text) {
    List<Step> steps = new ArrayList<>();
    Kind kind = null;
    String name = "";
    String account = "admin";
    boolean expectOk = true;
    String want = null;
    StringBuilder sql = new StringBuilder();
    for (String line : text.split("\n", -1)) {
      if (kind == null) {
        if (line.startsWith("-- @test ")) {
          kind = Kind.TEST;
          name = line.substring(9).strip();
        } else if (line.startsWith("-- @plan ")) {
          kind = Kind.PLAN;
          name = line.substring(9).strip();
        } else if (line.startsWith("-- @do")) {
          kind = Kind.DO;
          name = line.substring(6).strip();
        }
        continue;
      }
      if (line.startsWith("-- @as ")) {
        account = line.substring(7).strip();
      } else if (line.startsWith("-- @expect ")) {
        expectOk = line.substring(11).strip().equals("ok");
      } else if (line.startsWith("-- @want")) {
        want = line.substring(8).strip();
      } else if (line.startsWith("-- @end")) {
        steps.add(new Step(file, kind, name, account, expectOk, want, sql.toString()));
        kind = null;
        account = "admin";
        expectOk = true;
        want = null;
        sql.setLength(0);
      } else {
        sql.append(line).append('\n');
      }
    }
    if (kind != null) {
      throw new IllegalStateException(file + ": 끝 줄(@end)이 없는 단계가 있다 — " + name);
    }
    return steps;
  }
}

package dev.mlaa.reporting.docs.service;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.records.api.RecordReads;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.reporting.docs.api.ProjectExports;
import dev.mlaa.reporting.docs.domain.ExportKindCount;
import dev.mlaa.reporting.docs.domain.ExportRow;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JsonGenerator;
import tools.jackson.databind.json.JsonMapper;

/**
 * 프로젝트 전체 내보내기 — 로그인한 구성원이 한 프로젝트의 자료를 JSON 한 파일로 받아 간다.
 *
 * <p>기록은 기록 엔진의 읽기 길(목록 · 딸린 줄 · 머리 표 값)이 읽은 그대로 쪽 단위로 읽어 곧바로 흘려보내고, 한꺼번에 메모리에 올리지 않는다. 기록 밖 자료(추적
 * 링크 · 작업 의존 · 변경 요청 · 담당 · 기준선 · 재확인 대상)는 이 프로젝트 안의 기록끼리 이은 줄만 싣는다. 구역마다 읽기 행위를 판정하고, 못 읽는 구역은
 * 건너뛰어 파일에 「빠진 종류」로 적는다. 휴지통의 기록은 휴지통 표시(trashed_at)와 함께 싣는다. 구성원은 이름 표시만 싣고 메일 · 인증 정보 · 연결 · 승인
 * 근거 · 감사 · 접근 기록 · 파일 내용은 싣지 않는다. 건수가 상한을 넘으면 한 줄도 쓰기 전에 까닭과 함께 거절한다. 한 번의 읽기 전용 트랜잭션(같은 시점 보기)에서
 * 읽는다.
 */
@Service
public class ProjectExportService implements ProjectExports {

  /** 파일 양식의 버전 — 칸을 더하는 것은 올리지 않고, 있던 칸의 뜻을 바꾸거나 빼면 올린다 */
  static final int FORMAT_VERSION = 1;

  /** 한 번에 내려받을 수 있는 줄 수의 기본값(기록 + 기록 밖 자료). 설정 mlaa.export.max-rows로 바꾼다 */
  static final int DEFAULT_MAX_ROWS = 20_000;

  /** 기록 한 쪽의 크기(기록 읽기 길의 쪽 크기 상한) */
  private static final int RECORD_PAGE = 100;

  /** 기록 밖 자료 한 쪽의 크기 */
  private static final int ROW_PAGE = 500;

  private static final String VIEW = "P-VIEW-CONTENT";
  private static final String EXPORT = "P-REVIEW-EXPORT";

  /** 기록 밖 구역 — 이름 · 건수 이름(summary) · 읽기 행위. 구역마다 읽기 행위가 갈리면 이 표만 고친다 */
  private record Part(String id, String title, String action) {}

  private static final List<Part> OTHER =
      List.of(
          new Part("trace_links", "추적 링크", VIEW),
          new Part("work_dependencies", "작업 의존", VIEW),
          new Part("change_requests", "변경 요청", VIEW),
          new Part("assignments", "담당", VIEW),
          new Part("baselines", "기준선", VIEW),
          new Part("baseline_records", "기준선 구성", VIEW),
          new Part("recheck_targets", "재확인 대상", VIEW));

  private final DocumentMapper mapper;
  private final RecordReads records;
  private final AuthorizationPort permissions;
  private final DbScope scope;
  private final AuditLog audit;
  private final Clock clock;
  private final JsonMapper json;
  private final Map<String, String> kindActions;
  private final int maxRows;

  @org.springframework.beans.factory.annotation.Autowired
  ProjectExportService(
      DocumentMapper mapper,
      RecordReads records,
      AuthorizationPort permissions,
      DbScope scope,
      AuditLog audit,
      Clock clock,
      JsonMapper json,
      @org.springframework.beans.factory.annotation.Value(
              "${mlaa.export.max-rows:" + DEFAULT_MAX_ROWS + "}")
          int maxRows) {
    this(mapper, records, permissions, scope, audit, clock, json, Map.of(), maxRows);
  }

  /** 기록 종류마다 읽기 행위가 다르면 그 표를 준다(없는 종류는 내용 보기) */
  ProjectExportService(
      DocumentMapper mapper,
      RecordReads records,
      AuthorizationPort permissions,
      DbScope scope,
      AuditLog audit,
      Clock clock,
      JsonMapper json,
      Map<String, String> kindActions,
      int maxRows) {
    this.mapper = mapper;
    this.records = records;
    this.permissions = permissions;
    this.scope = scope;
    this.audit = audit;
    this.clock = clock;
    this.json = json;
    this.kindActions = kindActions;
    this.maxRows = maxRows;
  }

  @Override
  // 감사 한 줄을 같은 트랜잭션에 쓰므로 읽기 전용이 아니다 — 읽는 쪽은 같은 시점 보기(REPEATABLE_READ)로 둔다
  @Transactional(isolation = Isolation.REPEATABLE_READ)
  public void export(CurrentAccount current, UUID projectId, Supplier<OutputStream> sink) {
    scope.organization(current.organizationId());
    String projectName = mapper.projectName(projectId);
    if (projectName == null || !permissions.allowed(current, VIEW, projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    permissions.require(current, EXPORT, projectId);

    // 읽을 수 있는 구역만 — 못 읽는 구역은 「빠진 종류」
    Map<String, Boolean> allowedAction = new LinkedHashMap<>();
    List<Missing> missing = new ArrayList<>();
    List<ExportKindCount> kinds = new ArrayList<>();
    for (ExportKindCount count : mapper.exportKindCounts(projectId)) {
      if (allowed(
          current, projectId, allowedAction, kindActions.getOrDefault(count.kind(), VIEW))) {
        kinds.add(count);
      } else {
        missing.add(new Missing(count.kind(), "읽을 권한이 없습니다"));
      }
    }
    Map<Part, Integer> others = new LinkedHashMap<>();
    for (Part part : OTHER) {
      if (allowed(current, projectId, allowedAction, part.action())) {
        others.put(part, mapper.exportCount(part.id(), projectId));
      } else {
        missing.add(new Missing(part.title(), "읽을 권한이 없습니다"));
      }
    }
    long total =
        kinds.stream().mapToLong(count -> (long) count.active() + count.trashed()).sum()
            + others.values().stream().mapToLong(Integer::longValue).sum();
    if (total > maxRows) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED,
          "/project",
          "이 프로젝트는 자료가 "
              + total
              + "건이라 한 번에 내려받을 수 있는 "
              + maxRows
              + "건을 넘습니다. 문서 보기에서 양식별로 받아 주세요");
    }

    // 성공한 내보내기만 남긴다 — 첫 바이트 전에 같은 트랜잭션에 쓰므로, 보내다 실패하면 이 줄도 되돌려진다.
    // 「몇 줄」은 근거 칸에 고정 키로 적는다(프로젝트는 대상 ID, 종류 칸은 비움)
    audit.allowed(
        AuditActor.of(current),
        AuditEntry.of(EXPORT, projectId).judged("내보내기=프로젝트 전체;줄=" + total, null));

    try (OutputStream out = sink.get();
        JsonGenerator generator = json.createGenerator(out)) {
      generator.writeStartObject();
      generator.writeNumberProperty("format_version", FORMAT_VERSION);
      generator.writeStringProperty("form", "project-export");
      generator.writeStringProperty("form_name", "프로젝트 전체");
      generator.writeStringProperty("project_id", projectId.toString());
      generator.writeStringProperty("project_name", projectName);
      generator.writeStringProperty("generated_at", OffsetDateTime.now(clock).toString());
      // 승인본인지 가리지 않고 지금 판을 싣는다 — 확정본이 아니다
      generator.writeBooleanProperty("review_copy", true);
      generator.writeName("filters");
      generator.writeStartObject();
      generator.writeEndObject();
      generator.writeName("summary");
      generator.writeStartObject();
      for (ExportKindCount count : kinds) {
        generator.writeNumberProperty(count.kind(), count.active() + count.trashed());
      }
      for (Map.Entry<Part, Integer> entry : others.entrySet()) {
        generator.writeNumberProperty(entry.getKey().title(), entry.getValue());
      }
      generator.writeEndObject();
      generator.writeName("trashed_summary");
      generator.writeStartObject();
      for (ExportKindCount count : kinds) {
        if (count.trashed() > 0) {
          generator.writeNumberProperty(count.kind(), count.trashed());
        }
      }
      generator.writeEndObject();
      generator.writeName("missing_kinds");
      generator.writeStartArray();
      for (Missing item : missing) {
        generator.writeStartObject();
        generator.writeStringProperty("kind", item.kind());
        generator.writeStringProperty("reason", item.reason());
        generator.writeEndObject();
      }
      generator.writeEndArray();
      generator.writeName("sections");
      generator.writeStartArray();
      for (ExportKindCount count : kinds) {
        writeRecords(generator, current, projectId, count);
      }
      for (Map.Entry<Part, Integer> entry : others.entrySet()) {
        writeOther(generator, projectId, entry.getKey(), entry.getValue());
      }
      generator.writeEndArray();
      generator.writeEndObject();
      generator.flush();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private boolean allowed(
      CurrentAccount current, UUID projectId, Map<String, Boolean> known, String action) {
    return known.computeIfAbsent(action, key -> permissions.allowed(current, key, projectId));
  }

  /** 종류 하나 — 휴지통 밖 다음 휴지통 안, 한 쪽씩 읽어 바로 쓴다 */
  private void writeRecords(
      JsonGenerator generator, CurrentAccount current, UUID projectId, ExportKindCount count) {
    startSection(
        generator,
        "record:" + count.kind(),
        count.kind(),
        "records",
        count.active() + count.trashed());
    for (boolean trash : new boolean[] {false, true}) {
      int expected = trash ? count.trashed() : count.active();
      int written = 0;
      for (int page = 1; written < expected; page++) {
        RecordPage items =
            records.list(
                current,
                projectId,
                count.kind(),
                true,
                trash,
                Map.of(),
                null,
                null,
                null,
                null,
                page,
                RECORD_PAGE);
        if (items.items().isEmpty()) {
          break;
        }
        for (var item : items.items()) {
          generator.writePOJO(item);
          written++;
        }
      }
    }
    generator.writeEndArray();
    generator.writeEndObject();
  }

  private void writeOther(JsonGenerator generator, UUID projectId, Part part, int count) {
    startSection(generator, part.id(), part.title(), part.id(), count);
    String after = null;
    while (true) {
      List<ExportRow> page = mapper.exportRows(part.id(), projectId, after, ROW_PAGE);
      for (ExportRow row : page) {
        generator.writeRawValue(row.doc());
      }
      if (page.size() < ROW_PAGE) {
        break;
      }
      after = page.get(page.size() - 1).key();
    }
    generator.writeEndArray();
    generator.writeEndObject();
  }

  /** 절 머리 — 문서 보기의 절 칸 이름(id · title · level · kind)에 맞추고, 줄을 연다 */
  private static void startSection(
      JsonGenerator generator, String id, String title, String of, int count) {
    generator.writeStartObject();
    generator.writeStringProperty("id", id);
    generator.writeStringProperty("title", title);
    generator.writeNumberProperty("level", 1);
    generator.writeStringProperty("kind", "표");
    generator.writeStringProperty("of", of);
    generator.writeNumberProperty("count", count);
    generator.writeName("rows");
    generator.writeStartArray();
  }

  private record Missing(String kind, @Nullable String reason) {}
}

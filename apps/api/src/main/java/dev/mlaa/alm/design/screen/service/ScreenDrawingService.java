package dev.mlaa.alm.design.screen.service;

import dev.mlaa.alm.design.screen.domain.ScreenRow;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.Area;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.Basis;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.Head;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.Item;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.Layout;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.ScreenDrawingModel;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.ScreenRef;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.Tab;
import dev.mlaa.alm.design.screen.mapper.ScreenDrawingMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 화면 그림 자료 — 화면 설계서의 지금 버전과 그 화면 · 부모 화면 · 탭 화면의 줄을 모은다.
 *
 * <p>탭인 화면(화면 종류 「탭」)은 부모 화면과 합쳐 그린다: 부모 화면의 설계서 줄 + 이 탭의 설계서 줄. 탭을 가진 화면은 첫 탭(화면 순서 · 번호 차례)과 합친다.
 * 그림 · 대응 결과 · 수는 화면이 계산한다 — 여기서는 저장하지도 계산하지도 않는다. 휴지통의 부모 · 탭 화면은 빼고, 휴지통의 화면 설계서는 없는 것으로 답한다.
 */
@Service
public class ScreenDrawingService {

  static final String DESIGN_KIND = "화면 설계서";
  static final String SCREEN_KIND = "화면";
  private static final String VIEW = "P-VIEW-CONTENT";
  private static final String TAB = "탭";
  private static final String AREA = "영역";

  private final ScreenDrawingMapper mapper;
  private final RecordAccess records;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final JsonMapper json = JsonMapper.builder().build();

  ScreenDrawingService(
      ScreenDrawingMapper mapper,
      RecordAccess records,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope) {
    this.mapper = mapper;
    this.records = records;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Transactional(readOnly = true)
  public ScreenDrawingModel drawingModel(CurrentAccount current, UUID asked) {
    UUID recordId = asked;
    scope.organization(current.organizationId());
    RecordAccess.Snapshot design = records.find(asked, null);
    if (design == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    UUID projectId = design.projectId();
    if (!permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, VIEW, projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    if (design.trashed()) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    if (SCREEN_KIND.equals(design.kind())) {
      // 화면 기록이면 그 화면의 화면 설계서(휴지통 밖 · 번호 차례 첫째)를 그린다
      ScreenRow screenRow = mapper.screen(projectId, recordId);
      UUID found = screenRow == null ? null : screenRow.designId();
      RecordAccess.Snapshot own = found == null ? null : records.find(found, null);
      if (own == null || own.trashed()) {
        throw new MlaaException(ErrorCode.NOT_VISIBLE, "이 화면의 화면 설계서가 아직 없습니다");
      }
      design = own;
      recordId = own.id();
    } else if (!DESIGN_KIND.equals(design.kind())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "화면 설계서나 화면이 아닌 기록은 그릴 수 없습니다");
    }
    UUID screenId = UUID.fromString(String.valueOf(design.values().get("sds.screen")));
    ScreenRow screen = mapper.screen(projectId, screenId);
    if (screen == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "그 화면 설계서의 화면을 찾을 수 없습니다");
    }
    Map<String, Object> screenValues = values(screen);
    ScreenRow parent = ref(projectId, screenValues.get("scr.parent"));

    // 탭 합침: 탭이면 부모와, 탭을 가진 화면이면 첫 탭과 합친다
    ScreenRow base = screen;
    ScreenRow tab = null;
    List<ScreenRow> tabs = List.of();
    if (TAB.equals(screenValues.get("scr.page_kind")) && parent != null) {
      base = parent;
      tab = screen;
      tabs = mapper.tabs(projectId, parent.id());
    } else {
      List<ScreenRow> children = mapper.tabs(projectId, screen.id());
      if (!children.isEmpty()) {
        tabs = children;
        tab = children.getFirst();
      }
    }

    List<Area> areas = new ArrayList<>();
    List<Item> items = new ArrayList<>();
    for (ScreenRow source : tab == null ? List.of(base) : List.of(base, tab)) {
      Map<String, Object> lines =
          source.id().equals(screen.id())
              ? design.values()
              : source.designId() == null ? null : linesOf(source.designId());
      if (lines != null) {
        collect(source.id(), lines, areas, items);
      }
    }

    Head head =
        new Head(
            screen.id(),
            recordId,
            screen.no(),
            screen.title(),
            text(screenValues, "scr.ext_no"),
            text(screenValues, "scr.page_kind"),
            text(screenValues, "scr.purpose"),
            text(screenValues, "scr.done"),
            parent == null ? null : screenRef(parent),
            tabs.stream()
                .map(t -> {
                  Map<String, Object> v = values(t);
                  return new Tab(
                      t.id(),
                      t.no(),
                      t.title(),
                      text(v, "scr.ext_no"),
                      t.designId(),
                      t.id().equals(screen.id()));
                })
                .toList());
    Integer approved = design.approvedVersion();
    String state = approved == null ? "초안" : approved == design.latestVersion() ? "승인" : "승인 뒤 고침";
    return new ScreenDrawingModel(head, areas, items, new Basis(design.version(), approved, state));
  }

  private @Nullable Map<String, Object> linesOf(UUID designId) {
    RecordAccess.Snapshot other = records.find(designId, null);
    return other == null || other.trashed() ? null : other.values();
  }

  private @Nullable ScreenRow ref(UUID projectId, @Nullable Object id) {
    if (!(id instanceof String text)) {
      return null;
    }
    return mapper.screen(projectId, UUID.fromString(text));
  }

  private Map<String, Object> values(ScreenRow row) {
    return json.readValue(row.fieldValues(), new TypeReference<Map<String, Object>>() {});
  }

  private ScreenRef screenRef(ScreenRow row) {
    return new ScreenRef(row.id(), row.no(), row.title(), text(values(row), "scr.ext_no"));
  }

  /** 항목 줄을 영역 · 구성요소로 가르고 영역에 배치 줄을 붙인다 — 번호 수 차례 */
  private static void collect(
      UUID source, Map<String, Object> values, List<Area> areas, List<Item> items) {
    Map<String, Map<String, Object>> layouts = new HashMap<>();
    for (Map<String, Object> line : lines(values, "scl_lines")) {
      layouts.put(String.valueOf(line.get("scl.area")), line);
    }
    List<Map<String, Object>> rows = new ArrayList<>(lines(values, "sci_lines"));
    rows.sort(Comparator.comparing(line -> numberKey(text(line, "sci.no"))));
    for (Map<String, Object> line : rows) {
      String no = String.valueOf(line.get("sci.no"));
      String name = String.valueOf(line.get("sci.name"));
      if (AREA.equals(line.get("sci.kind"))) {
        Map<String, Object> l = layouts.get(no);
        Layout layout =
            l == null
                ? null
                : new Layout(
                    text(l, "scl.place"),
                    l.get("scl.width") instanceof Integer w ? w : null,
                    text(l, "scl.shape"),
                    text(l, "scl.layout"),
                    text(l, "scl.align"),
                    text(l, "scl.side"));
        areas.add(new Area(source, no, name, text(line, "sci.parent"), layout));
      } else {
        items.add(
            new Item(
                source,
                no,
                name,
                String.valueOf(line.get("sci.kind")),
                text(line, "sci.parent"),
                text(line, "sci.ui_type"),
                text(line, "sci.expr"),
                text(line, "sci.size"),
                text(line, "sci.icon"),
                line.get("sci.required") instanceof Boolean b ? b : null,
                text(line, "sci.default"),
                text(line, "sci.example"),
                text(line, "sci.options"),
                text(line, "sci.columns"),
                text(line, "sci.meaning")));
      }
    }
  }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> lines(Map<String, Object> values, String array) {
    return values.get(array) instanceof List<?> list ? (List<Map<String, Object>>) list : List.of();
  }

  /** 번호를 수로 견주는 열쇠(수가 아닌 번호는 뒤로, 글 차례) */
  private static String numberKey(@Nullable String no) {
    if (no == null) {
      return "~";
    }
    return no.matches("[0-9]{1,9}") ? String.format("%09d", Integer.parseInt(no)) : "~" + no;
  }

  private static @Nullable String text(Map<String, Object> values, String key) {
    return values.get(key) instanceof String s && !s.isBlank() ? s : null;
  }
}

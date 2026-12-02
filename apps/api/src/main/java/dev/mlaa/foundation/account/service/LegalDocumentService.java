package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.api.LegalDocumentApi;
import dev.mlaa.foundation.account.domain.LegalNoticeVersion;
import dev.mlaa.foundation.account.dto.LegalDocumentResponse;
import dev.mlaa.foundation.account.mapper.LegalDocumentMapper;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 고지 문서를 읽고(로그인 없이 누구나) 새 버전을 게시한다(서비스 관리 화면이 판정한 뒤).
 *
 * <p>버전을 말하지 않으면 지금 시행 중인 버전(시행 시각이 지난 것 가운데 가장 새것)을 준다. 아직 시행 전인 버전도 이력에는 보인다(미리 알림).
 */
@Service
public class LegalDocumentService implements LegalDocumentApi {

  private static final Set<String> KINDS = Set.of("이용약관", "개인정보 처리방침", "운영 고지");

  /** 서비스 관리 화면에서 게시하는 종류 — 운영 고지는 공개 페이지의 운영 주체 · 문의 주소 · 제공 범위 · 운영 기간 */
  private static final Set<String> PUBLISHABLE = KINDS;

  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");

  /** 가입자에게 안내 기간을 지키는 종류 — 약관 · 처리방침 */
  private static final Set<String> NOTICE_PERIOD = Set.of("이용약관", "개인정보 처리방침");

  /** 안내 기간(날) — 일반 변경 · 이용자에게 불리한 변경 */
  static final int LEAD_DAYS = 7;

  static final int ADVERSE_LEAD_DAYS = 30;

  private final LegalDocumentMapper mapper;
  private final Clock clock;

  LegalDocumentService(LegalDocumentMapper mapper, Clock clock) {
    this.mapper = mapper;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public LegalDocumentResponse read(String kind, @Nullable Integer version) {
    if (!KINDS.contains(kind)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "고지 문서 종류가 아닙니다");
    }
    List<LegalNoticeVersion> versions = mapper.versions(kind);
    OffsetDateTime now = OffsetDateTime.now(clock);
    LegalNoticeVersion chosen =
        versions.stream()
            .filter(v -> version == null ? !v.effectiveAt().isAfter(now) : v.version() == version)
            .findFirst()
            .orElseThrow(() -> new MlaaException(ErrorCode.NOT_VISIBLE));
    return new LegalDocumentResponse(
        chosen.kind(),
        chosen.version(),
        chosen.effectiveAt(),
        chosen.body(),
        versions.stream()
            .map(v ->
                new LegalDocumentResponse.History(
                    v.version(), v.effectiveAt(), v.postedAt(), v.summary(), v.adverse()))
            .toList());
  }

  /**
   * 새 버전 게시 — 종류마다 잠근 뒤 마지막 버전 + 1. 시행 시각은 앞 버전의 시행 시각보다 이르지 않아야 한다(그래야 「지금 버전」이 버전 차례와 어긋나지 않는다).
   * 약관 · 처리방침에 시행 중인 버전이 있고 가입자가 있으면 안내 기간(게시일부터 7일, 불리한 변경은 30일 — 서비스 날짜로 센 날)을 지켜야 하고, 모자라면 가장 이른
   * 시행일을 알리며 거부한다.
   */
  @Override
  @Transactional
  public Published publish(
      String kind, String body, LocalDate effectiveDate, String summary, boolean adverse) {
    if (!PUBLISHABLE.contains(kind)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/kind", "이용약관 · 개인정보 처리방침 · 운영 고지 가운데 하나입니다");
    }
    OffsetDateTime now = OffsetDateTime.now(clock);
    LocalDate today = now.atZoneSameInstant(SERVICE_ZONE).toLocalDate();
    if (effectiveDate.isBefore(today)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/effective_date", "시행일은 오늘이나 그 뒤여야 합니다");
    }
    OffsetDateTime effectiveAt =
        effectiveDate.equals(today)
            ? now
            : effectiveDate.atStartOfDay(SERVICE_ZONE).toOffsetDateTime();
    mapper.lock(kind);
    List<LegalNoticeVersion> versions = mapper.versions(kind);
    @Nullable LegalNoticeVersion latest = versions.isEmpty() ? null : versions.get(0);
    boolean inForce = versions.stream().anyMatch(v -> !v.effectiveAt().isAfter(now));
    if (NOTICE_PERIOD.contains(kind) && inForce && mapper.customerOrganizations() > 0) {
      LocalDate earliest = today.plusDays(adverse ? ADVERSE_LEAD_DAYS : LEAD_DAYS);
      if (effectiveDate.isBefore(earliest)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/effective_date",
            "가입자가 있어 시행일은 게시일부터 %d일 뒤 이후여야 합니다 — 가장 이른 시행일은 %s입니다"
                .formatted(adverse ? ADVERSE_LEAD_DAYS : LEAD_DAYS, earliest));
      }
    }
    if (latest != null && effectiveAt.isBefore(latest.effectiveAt())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED,
          "/effective_date",
          "앞 버전(" + latest.version() + ")의 시행일보다 이를 수 없습니다");
    }
    int version = latest == null ? 1 : latest.version() + 1;
    mapper.insert(kind, version, body, effectiveAt, summary, now, adverse);
    return new Published(kind, version, effectiveAt, now, adverse);
  }
}

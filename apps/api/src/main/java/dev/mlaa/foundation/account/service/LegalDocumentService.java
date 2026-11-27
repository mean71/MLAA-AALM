package dev.mlaa.foundation.account.service;

import dev.mlaa.foundation.account.domain.LegalNoticeVersion;
import dev.mlaa.foundation.account.dto.LegalDocumentResponse;
import dev.mlaa.foundation.account.mapper.LegalDocumentMapper;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 고지 문서를 읽는다 — 로그인 없이 누구나.
 *
 * <p>버전을 말하지 않으면 지금 시행 중인 버전(시행 시각이 지난 것 가운데 가장 새것)을 준다. 아직 시행 전인 버전도 이력에는 보인다(미리 알림).
 */
@Service
public class LegalDocumentService {

  private static final Set<String> KINDS = Set.of("이용약관", "개인정보 처리방침", "운영 고지");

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
                    v.version(), v.effectiveAt(), v.postedAt(), v.summary()))
            .toList());
  }
}

package dev.mlaa.foundation.account.api;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 운영 조직의 첫 계정들 — 설치 명령만 부른다(호출처 구조 시험).
 *
 * <p>근거 할당 없이 역할을 붙이는 길은 가입과 이것 둘뿐이다. 모두 부르는 쪽의 트랜잭션 · 운영 조직 맥락 안에서 돈다. 코드 원문은 돌려주는 값에만 있고 표에는 해시만
 * 남는다.
 */
public interface OperatorAccountsApi {

  /**
   * 설치로 만든 것.
   *
   * @param adminAccountId 서비스 관리자 계정
   * @param adminLinkId 서비스 관리자 계정의 연결
   * @param memberId 구성원(소유자 계정 · 서비스 관리자 계정에 함께 연결)
   * @param code 서비스 관리자 연결의 새 활성화 코드
   */
  record Installed(UUID adminAccountId, UUID adminLinkId, UUID memberId, NewCode code) {}

  /**
   * 새 활성화 코드.
   *
   * @param id 코드 ID
   * @param code 원문(메일에만)
   * @param expiresAt 기한
   */
  record NewCode(UUID id, String code, OffsetDateTime expiresAt) {}

  /**
   * 지금 서비스 관리자 계정과 그 연결.
   *
   * @param adminAccountId 서비스 관리자 계정
   * @param adminLinkId 지금 연결
   * @param memberId 연결된 구성원
   * @param email 구성원 주소
   * @param codeExpiresAt 쓰지 않은 · 철회하지 않은 코드의 가장 늦은 기한 — 없으면 null
   */
  record FirstAdmin(
      UUID adminAccountId,
      UUID adminLinkId,
      UUID memberId,
      String email,
      @Nullable OffsetDateTime codeExpiresAt) {}

  /**
   * 운영 조직 안의 첫 계정들 — 소유자 계정(주인 역할, 근거 「설치」, 코드 없음) · 구성원 · 서비스 관리자 계정(발급자 없음, 서비스 범위 역할, 근거 「설치」) ·
   * 연결 둘 · 확인 정책 기본값 · 서비스 관리자 연결의 활성화 코드(출처 「연결 발급」 · 발급자 없음).
   */
  Installed install(UUID organizationId, UUID ownerAccountId, String adminName, String adminEmail);

  /** 운영 조직의 서비스 관리자 계정 — 없으면 null */
  @Nullable FirstAdmin firstAdmin(UUID organizationId);

  /** 그 연결의 쓰지 않은 코드를 모두 철회하고 새 코드를 낸다(발급자 없음) */
  NewCode reissue(UUID organizationId, FirstAdmin admin);
}

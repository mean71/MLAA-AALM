package dev.mlaa.foundation.account.mapper;

import dev.mlaa.foundation.account.domain.BaseRole;
import dev.mlaa.foundation.account.domain.FirstAdminRow;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 운영 조직의 첫 계정들 — 설치 명령만 쓴다 */
@Mapper
public interface OperatorAccountMapper {

  void insertServiceAdminAccount(
      @Param("id") UUID id, @Param("organizationId") UUID organizationId);

  /** 제품 기본 서비스 관리자 역할(서비스 종류) */
  @Nullable BaseRole serviceRole();

  /** 근거 「설치」 할당 — 근거 할당 · 할당자 · 승인 없음 */
  void insertInstallGrant(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") UUID accountId,
      @Param("roleId") UUID roleId,
      @Param("roleVersion") int roleVersion,
      @Param("roleClass") String roleClass,
      @Param("scopeKind") String scopeKind,
      @Param("subjectKind") String subjectKind);

  /** 조직 맥락(운영 조직)의 서비스 관리자 계정과 지금 연결 — 없으면 null */
  @Nullable FirstAdminRow firstAdmin();
}

package dev.mlaa.foundation.permission.mapper;

import dev.mlaa.foundation.permission.domain.DirectGrantRow;
import dev.mlaa.global.port.AuthorizationPort.GrantBasis;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 계정 직접 허용 — 넣기만 하는 표 둘(허용 · 끔) */
@Mapper
public interface DirectGrantMapper {

  /** 그 행위를 계정에 직접 켤 수 있는가(제품 기준 자료). 없는 행위면 null */
  @Nullable Boolean directOk(@Param("actionId") String actionId);

  /** 그 행위를 그 범위 종류로 가질 수 있는가 — 제품 기본 역할이 그 행위를 담은 범위 종류(행위 사전의 범위와 같은 원천) */
  boolean scopeAllowed(@Param("actionId") String actionId, @Param("scopeKind") String scopeKind);

  /** 받는 계정 줄을 잡는다 — 같은 계정의 켜기 · 끄기가 차례로 돈다 */
  @Nullable UUID lockSubject(@Param("accountId") UUID accountId);

  /** 같은 받는 계정 · 행위 · 범위의 끄지 않은 줄. 없으면 null */
  @Nullable UUID active(
      @Param("subjectId") UUID subjectId,
      @Param("actionId") String actionId,
      @Param("scopeKind") String scopeKind,
      @Param("projectId") @Nullable UUID projectId);

  /**
   * 켤 수 있는 근거 — 이 계정의 끊지 않은 역할 할당 하나가 역할 주기 권한을 갖고, 그 행위를 「남에게 줄 수 있음」에 갖고, 켤 범위를 혼자 덮을 때 그 할당과 판정에
   * 쓴 역할 버전. 직접 허용은 읽지 않는다
   */
  @Nullable GrantBasis basis(
      @Param("accountId") UUID accountId,
      @Param("actionId") String actionId,
      @Param("scopeKind") String scopeKind,
      @Param("projectId") @Nullable UUID projectId);

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("subjectId") UUID subjectId,
      @Param("actionId") String actionId,
      @Param("scopeKind") String scopeKind,
      @Param("projectId") @Nullable UUID projectId,
      @Param("grantorId") UUID grantorId,
      @Param("basisGrantId") UUID basisGrantId,
      @Param("basisVersion") int basisVersion,
      @Param("approvalId") @Nullable UUID approvalId);

  /** 직접 허용 한 줄(끈 것 포함). 다른 조직의 줄은 보이지 않는다 */
  @Nullable DirectGrantRow one(@Param("grantId") UUID grantId);

  /** 그 계정의 끄지 않은 직접 허용 가운데 행위가 지금도 직접 켤 수 있는 것 */
  List<DirectGrantRow> effectiveOf(@Param("accountId") UUID accountId);

  /** 끔 줄 하나 — 이미 있으면 0 */
  int insertRevocation(
      @Param("grantId") UUID grantId,
      @Param("organizationId") UUID organizationId,
      @Param("byId") UUID byId,
      @Param("basisGrantId") UUID basisGrantId,
      @Param("approvalId") @Nullable UUID approvalId);
}

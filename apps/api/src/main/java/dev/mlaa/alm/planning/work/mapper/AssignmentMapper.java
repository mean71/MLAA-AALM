package dev.mlaa.alm.planning.work.mapper;

import dev.mlaa.alm.planning.work.domain.AssignmentRow;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 담당 — 기록마다 지금 담당 0 ~ 1. 바꾸면 옛 줄에 끊은 시각을 적고 새 줄을 넣는다(지우지 않는다) */
@Mapper
public interface AssignmentMapper {

  /** 그 기록의 지금 담당(없으면 null) */
  @Nullable AssignmentRow current(@Param("targetId") UUID targetId);

  /** 여러 기록의 지금 담당 */
  List<AssignmentRow> currentOf(@Param("targetIds") Collection<UUID> targetIds);

  /** 그 구성원에 끊지 않은 연결로 이어진, 폐기하지 않은 작업 계정들 */
  List<UUID> workAccounts(@Param("memberId") UUID memberId);

  /** 이 조직의 구성원이고 탈퇴 · 파기 표지가 없는가 */
  boolean assignable(@Param("memberId") UUID memberId);

  /** 지금 담당 줄을 끊는다 — 고친 줄 수 */
  int end(@Param("id") UUID id);

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("targetId") UUID targetId,
      @Param("memberId") UUID memberId);
}

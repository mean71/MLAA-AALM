package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 내 유효 권한 — 이 범위에서 허용된 행위. 요청 때 계산하고 저장하지 않는다.
 *
 * @param scopeKind 조직 · 프로젝트 · 서비스(서비스 관리자 계정)
 * @param projectId 프로젝트 범위일 때
 * @param authzVersion 조직 권한 버전 — 바뀌면 다시 읽는다
 * @param actions 허용된 행위 ID
 * @param recordKindActions 기록 종류 → 그 종류의 쓰기 행위
 * @param projectArchived 프로젝트 범위일 때 그 프로젝트를 보관했는가 — 보관한 프로젝트는 읽기만 된다(행위 목록은 그대로, 쓰기는 서버가 거부)
 * @param actionSources 행위 ID → 그 행위가 온 곳(역할 · 직접 — 둘 다면 둘 다)
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PermissionsResponse(
    @JsonProperty("scope_kind") String scopeKind,
    @JsonProperty("project_id") @Nullable UUID projectId,
    @JsonProperty("authz_version") int authzVersion,
    List<String> actions,
    @JsonProperty("record_kind_actions") @Nullable Map<String, String> recordKindActions,
    @JsonProperty("project_archived") @Nullable Boolean projectArchived,
    @JsonProperty("action_sources") Map<String, List<String>> actionSources) {}

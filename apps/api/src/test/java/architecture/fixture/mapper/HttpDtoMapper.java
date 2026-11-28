package architecture.fixture.mapper;

import dev.mlaa.foundation.permission.dto.RoleGrantDtos;

/** 계층 규칙이 HTTP DTO 반환을 실제로 거부하는지 확인하는 잘못된 매퍼. */
public interface HttpDtoMapper {
  RoleGrantDtos.RoleAction action();
}

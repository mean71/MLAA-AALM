package dev.mlaa.foundation.group.mapper;

import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 가입에서 만드는 조직과 첫 정책 판의 저장. */
@Mapper
public interface GroupMapper {
  void insertOrganization(
      @Param("id") UUID id,
      @Param("name") String name,
      @Param("ownerId") UUID ownerId,
      @Param("addressHash") byte[] addressHash);

  void insertPolicy(@Param("organizationId") UUID organizationId);
}

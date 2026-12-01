package dev.mlaa.foundation.group.service;

import dev.mlaa.foundation.group.api.GroupApi;
import dev.mlaa.foundation.group.mapper.GroupMapper;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 조직 생성과 첫 정책 판. 가입 · 설치의 바깥 트랜잭션을 나누지 않는다. */
@Service
public class GroupService implements GroupApi {
  private final GroupMapper mapper;

  GroupService(GroupMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public UUID createForSignup(UUID organizationId, String name, UUID ownerId, byte[] addressHash) {
    mapper.insertOrganization(organizationId, name, ownerId, addressHash);
    return organizationId;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public UUID createOperator(String name, UUID ownerId) {
    mapper.insertOperatorOrganization(OPERATOR_ORGANIZATION_ID, name, ownerId);
    return OPERATOR_ORGANIZATION_ID;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void initializePolicyForSignup(UUID organizationId) {
    mapper.insertPolicy(organizationId);
  }
}

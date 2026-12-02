package dev.mlaa.foundation.account.mapper;

import dev.mlaa.foundation.account.domain.LegalNoticeVersion;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 고지 문서 — 읽기만(게시는 운영 쪽의 일) */
@Mapper
public interface LegalDocumentMapper {

  /** 그 종류의 버전 전부 — 새 버전이 앞 */
  List<LegalNoticeVersion> versions(@Param("kind") String kind);
}

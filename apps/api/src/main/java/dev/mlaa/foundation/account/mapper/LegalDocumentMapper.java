package dev.mlaa.foundation.account.mapper;

import dev.mlaa.foundation.account.domain.LegalNoticeVersion;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 고지 문서 — 읽기와 새 버전 넣기(고치기 · 지우기는 없다 — 앱 계정에 권한도 없다) */
@Mapper
public interface LegalDocumentMapper {

  /** 그 종류의 버전 전부 — 새 버전이 앞 */
  List<LegalNoticeVersion> versions(@Param("kind") String kind);

  /** 그 종류의 게시를 트랜잭션 끝까지 한 줄로 세운다 */
  String lock(@Param("kind") String kind);

  /** 새 버전 한 줄 — 다시 동의는 받지 않는 버전으로, 불리한 변경 표지와 함께 */
  void insert(
      @Param("kind") String kind,
      @Param("version") int version,
      @Param("body") String body,
      @Param("effectiveAt") OffsetDateTime effectiveAt,
      @Param("summary") String summary,
      @Param("postedAt") OffsetDateTime postedAt,
      @Param("adverse") boolean adverse);

  /** 고객 조직 수 — 가입자가 한 명이라도 있는지 */
  long customerOrganizations();
}

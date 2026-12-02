package dev.mlaa.foundation.records.spi;

import java.io.IOException;
import java.util.List;
import org.springframework.core.io.Resource;

/**
 * 기록 종류 정의 파일을 내주는 자리 — 등록부는 이 자리 전부에서 정의를 읽는다. 제품의 종류 정의는 기본 자리(kinds/…json) 하나이고, 시험은 시험 자원에만 둔
 * 종류를 자리 하나로 더한다.
 */
public interface KindSource {

  /** 종류 정의 파일들 */
  List<Resource> files() throws IOException;
}

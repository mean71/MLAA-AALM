package dev.mlaa.reporting.docs.service;

import java.io.IOException;
import java.util.List;
import org.springframework.core.io.Resource;

/** 문서 양식 정의 파일을 내주는 자리 — 제품 양식은 기본 자리(forms/…json)이고, 시험은 시험 자원에만 둔 양식을 자리 하나로 더한다. */
public interface FormSource {

  /** 양식 정의 파일들 */
  List<Resource> files() throws IOException;
}

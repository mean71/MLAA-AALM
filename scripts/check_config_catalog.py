#!/usr/bin/env python3
"""설정 값 목록(config-catalog.json)과 실제 설정 파일이 어긋나지 않는지 본다. 

본다: ① application*.yaml의 키가 모두 목록에 있다 ② 목록의 서버 공개 설정 키가 어느 yaml엔가 있다
      ③ .env.example의 이름 = 목록의 환경변수 이름 ④ 비밀 이름 줄에 값이 없다
      ⑤ prod 파일에 local 전용 값(대역 주소·가짜 키 설정·seed 켬)이 없다
쓰는 법:  python -I check_config_catalog.py --catalog <config-catalog.json> --root <저장소 루트 또는 samples>
표준 라이브러리 + PyYAML. 실패하면 종료 코드 1.
"""
import argparse
import json
import os
import re
import sys

import yaml


def flatten(d, prefix=""):
    out = {}
    for k, v in (d or {}).items():
        key = f"{prefix}.{k}" if prefix else str(k)
        if isinstance(v, dict):
            out.update(flatten(v, key))
        else:
            out[key] = v
    return out


def expand_keys(raw):
    """목록의 key 칸에서 설정 키 이름들을 뽑는다. 예) `a.b-download / -upload` → a.b-download, a.b-upload"""
    raw = re.sub(r"\([^)]*\)", "", raw)          # (설명) 제거
    raw = raw.replace("`", "")
    keys = []
    for tok in re.split(r"\s*[·/]\s*", raw):
        tok = tok.strip()
        if not tok or tok.startswith("—"):
            continue
        if tok.startswith("-") and keys:
            base = keys[-1]
            tok = base[: base.rfind("-")] + tok
        if re.fullmatch(r"[a-z][a-z0-9.\-]*", tok):
            keys.append(tok)
    return keys


def env_names(raw):
    raw = re.sub(r"\([^)]*\)", "", raw)
    return [t.strip() for t in re.split(r"\s*·\s*", raw) if re.fullmatch(r"[A-Z][A-Z0-9_]*", t.strip())]


def read_env_example(path):
    names, values = [], {}
    for line in open(path, encoding="utf-8"):
        line = line.rstrip("\n")
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        k, _, v = line.partition("=")
        names.append(k.strip())
        values[k.strip()] = v.strip()
    return names, values


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--catalog", required=True)
    ap.add_argument("--root", required=True)
    a = ap.parse_args()
    entries = json.load(open(a.catalog, encoding="utf-8"))
    entries = entries if isinstance(entries, list) else entries.get("entries", entries)
    errs, notes = [], []

    res = os.path.join(a.root, "apps/api/src/main/resources")
    yamls = {}
    for fn in sorted(os.listdir(res)):
        if re.fullmatch(r"application(-[a-z]+)?\.ya?ml", fn):
            yamls[fn] = flatten(yaml.safe_load(open(os.path.join(res, fn), encoding="utf-8")))

    cat_keys = set()
    for e in entries:
        cat_keys.update(expand_keys(e["key"]))
    # 프레임워크가 정하는 이름이라 목록에 따로 안 적은 줄
    allowed_extra = {"spring.application.name", "spring.modulith.detection-strategy", "spring.flyway.locations",
                     "spring.flyway.validate-on-migrate", "spring.flyway.out-of-order", "spring.datasource.hikari.maximum-pool-size",
                     "server.shutdown", "server.port"}

    # ① yaml 키 ⊆ 목록
    all_yaml_keys = set()
    for fn, flat in yamls.items():
        for k in flat:
            all_yaml_keys.add(k)
            if k not in cat_keys and k not in allowed_extra:
                errs.append(f"① {fn}: 목록에 없는 키 {k}")

    # ② 목록의 서버 공개 설정 키 ⊆ yaml 키
    for e in entries:
        if e["area"] == "서버" and e["kind"] == "공개 설정":
            for k in expand_keys(e["key"]):
                if k not in all_yaml_keys and not k.startswith("spring.flyway.user") and not k.startswith("spring.flyway.password"):
                    if k.startswith("mlaa.signup"):
                        continue
                    errs.append(f"② 목록 {e['id']}의 키 {k}가 어느 yaml에도 없다")

    # ③ .env.example 이름 = 목록 환경변수 (공통·서버 → 서버 본보기, 화면 → 화면 본보기)
    want_api, want_web = set(), set()
    for e in entries:
        for n in env_names(e["env"]):
            if e["area"] in ("공통", "서버"):
                want_api.add(n)
            elif e["area"] == "화면":
                want_web.add(n)
    for rel, want in (("apps/api/.env.example", want_api), ("apps/web/.env.example", want_web)):
        path = os.path.join(a.root, rel)
        names, values = read_env_example(path)
        if set(names) != want:
            errs.append(f"③ {rel}: 이름 차이 — 본보기에만 {sorted(set(names) - want)} / 목록에만 {sorted(want - set(names))}")
        # ④ 비밀 이름 줄은 값이 비어 있어야 한다
        for e in entries:
            if e["kind"] == "비밀":
                for n in env_names(e["env"]):
                    if n in values and values[n] != "":
                        errs.append(f"④ {rel}: 비밀 {n}에 값이 있다")
        # 본보기에 값이 있는 줄은 비밀이 아니고, 가짜·기본 값이어야 한다
        for n, v in values.items():
            if v and re.search(r"(secret|password|token|key)", n, re.I) and not n.startswith("AWS_"):
                errs.append(f"④ {rel}: 비밀처럼 보이는 이름 {n}에 값이 있다")

    # ⑤ prod에 local 전용 값이 없다
    prod = yamls.get("application-prod.yaml", {})
    if prod.get("mlaa.seed.enabled") is not False:
        errs.append("⑤ prod: mlaa.seed.enabled가 false가 아님")
    for k in ("mlaa.aws.endpoint-override",):
        if k in prod:
            errs.append(f"⑤ prod에 {k}가 있다")
    if prod.get("spring.flyway.enabled") is not False:
        errs.append("⑤ prod: spring.flyway.enabled가 false가 아님")
    if prod.get("mlaa.aws.credentials-mode") != "default-chain":
        errs.append("⑤ prod: credentials-mode가 default-chain이 아님")
    test = yamls.get("application-test.yaml", {})
    for k in ("mlaa.aws.endpoint-override",):
        if k in test:
            errs.append(f"⑤ test에 {k}가 있다")

    n_fail = sum(1 for e in entries if e["fail"] and e["area"] in ("공통", "서버"))
    notes.append(f"목록 줄 {len(entries)} · 서버 시동 실패 ✱ {n_fail} · yaml 파일 {len(yamls)}장 · 서버 환경변수 {len(want_api)} · 화면 환경변수 {len(want_web)}")
    for n in notes:
        print(n)
    for e in errs:
        print("실패:", e)
    print("통과" if not errs else f"실패 {len(errs)}건")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())

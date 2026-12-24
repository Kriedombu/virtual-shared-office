#!/usr/bin/env bash
# CI 리눅스(ubuntu-24.04)에서 Playwright 브라우저와 시스템 의존성을 설치한다 — 워크플로는 동작 .github/actions/playwright-install로만
# 부르고 그 동작이 이 스크립트를 부른다(workflows.test.mjs).
# ① `--with-deps`는 apt 갱신을 부르는데, 실행기 이미지에 든 Microsoft 저장소(packages.microsoft.com — 이 레포는 쓰지 않음)가
#    403 · 「no longer signed」로 답하면 갱신이 멈춰 흐름 작업이 시험 전에 실패했다(6c91ae8 admin webkit · 검증기록 13 §11-13)
#    → 쓰지 않는 저장소 목록을 먼저 뺀다
# ② 받은 .deb는 APT_ARCHIVES(기본 ~/apt-archives — 동작이 캐시로 되살리고 저장)에 두고 지우지 않는다 → 캐시가 맞으면 미러에서 받지 않음
# ③ 미러가 느려도 끝없이 받지 않고 INSTALL_LIMIT(기본 15분)에 끊어 「설치 단계 시간 초과」로 알린다(검증기록 13 §11-16)
set -euo pipefail

main() {
  local archives="${APT_ARCHIVES:-$HOME/apt-archives}"
  local limit="${INSTALL_LIMIT:-15m}"
  local cached
  sudo rm -f /etc/apt/sources.list.d/microsoft-prod.list
  mkdir -p "$archives/partial"
  cached=$(find "$archives" -maxdepth 1 -name '*.deb' | wc -l)
  printf 'Dir::Cache::Archives "%s/";\nAPT::Keep-Downloaded-Packages "true";\nBinary::apt::APT::Keep-Downloaded-Packages "true";\n' \
    "$archives" | sudo tee /etc/apt/apt.conf.d/90-vso-archives >/dev/null
  echo "apt 꾸러미 캐시 ${archives} — 있던 .deb ${cached}개"
  if ! timeout "$limit" pnpm --filter @vso/web exec playwright install --with-deps "$@"; then
    echo "::error::Playwright 설치가 ${limit} 안에 끝나지 않았거나 실패했습니다 — apt 미러가 느림 · 캐시 없음일 수 있음(검증기록 13 §11-16)"
    return 1
  fi
  # 캐시에 넣을 수 있게 — apt가 root · _apt로 쓴 것을 실행기 사용자로 · 받는 중 자리는 뺌
  sudo chown -R "$(id -u):$(id -g)" "$archives"
  rm -rf "$archives/partial" "$archives/lock"
  echo "apt 꾸러미 캐시 — 지금 .deb $(find "$archives" -maxdepth 1 -name '*.deb' | wc -l)개"
}

main "$@"
exit $?

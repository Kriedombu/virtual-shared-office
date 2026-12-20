#!/usr/bin/env bash
# CI 리눅스(ubuntu-24.04)에서 Playwright 브라우저와 시스템 의존성을 설치한다 — 워크플로는 이 스크립트로만 부른다(workflows.test.mjs)
# `--with-deps`는 apt 갱신을 부르는데, 실행기 이미지에 든 Microsoft 저장소(packages.microsoft.com — 이 레포는 쓰지 않음)가
# 403 · 「no longer signed」로 답하면 갱신이 멈춰 흐름 작업이 시험 전에 실패했다(6c91ae8 admin webkit · 검증기록 13 §11-13).
# 쓰지 않는 저장소 목록을 먼저 빼서 바깥 저장소 장애에 기대지 않게 한다
set -euo pipefail
sudo rm -f /etc/apt/sources.list.d/microsoft-prod.list
pnpm --filter @vso/web exec playwright install --with-deps "$@"

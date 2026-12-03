#!/bin/bash
set -euo pipefail

# 테스트는 GOZIP_DEV 대신 이 계정의 가짜 데이터만 지웁니다.
createAppUser GOZIP_TEST "$(cat /run/secrets/test-password)" FREEPDB1

#!/usr/bin/env bash
# 职达本地服务启动脚本（macOS / Linux）
set -e
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then
  exec python3 engine/server.py "$@"
else
  exec python engine/server.py "$@"
fi

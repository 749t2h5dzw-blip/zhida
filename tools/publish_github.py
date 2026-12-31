#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把「职达独立部署版」推送到 GitHub（Windows / macOS / Linux 通用，仅依赖 git）。

用法：
    python tools/publish_github.py
    python tools/publish_github.py --user myname --repo zhida-workbench
    python tools/publish_github.py --dry-run     # 只初始化并提交，不推送

首次推送时若本机未登录 GitHub，Git Credential Manager 会弹出浏览器登录窗口，
登录完成后自动继续。全程不会把你的令牌写入任何文件。
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import webbrowser
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parent.parent


def run(args, capture=False):
    return subprocess.run(
        args,
        cwd=str(ROOT),
        text=True,
        encoding="utf-8",
        errors="replace",
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.STDOUT if capture else None,
    )


def git(*args, capture=False, check=False):
    r = run(["git", *args], capture=capture)
    if check and r.returncode != 0:
        detail = (r.stdout or "").strip() or "（详见上方输出）"
        raise SystemExit(f"git {' '.join(args)} 执行失败：{detail}")
    return r


def ask(prompt, default=""):
    tip = f"{prompt} [{default}]: " if default else f"{prompt}: "
    val = input(tip).strip()
    return val or default


def main() -> int:
    ap = argparse.ArgumentParser(description="推送职达独立部署版到 GitHub")
    ap.add_argument("--user", help="GitHub 用户名")
    ap.add_argument("--repo", help="仓库名")
    ap.add_argument("--name", help="git 提交用户名")
    ap.add_argument("--email", help="git 提交邮箱")
    ap.add_argument("--dry-run", action="store_true", help="只初始化与提交，不推送")
    ap.add_argument("--no-open", action="store_true", help="不自动打开浏览器")
    ap.add_argument("--yes", action="store_true", help="仓库已建好：跳过确认与打开浏览器")
    a = ap.parse_args()

    if not git("--version", capture=True).stdout.lower().startswith("git"):
        print("未检测到 git，请先安装 Git for Windows / Git。")
        return 1

    print("=" * 60)
    print("  职达独立部署版 · 推送到 GitHub")
    print("=" * 60)

    user = a.user or ask("GitHub 用户名", git("config", "--global", "github.user", capture=True).stdout.strip())
    if not user:
        print("需要 GitHub 用户名。")
        return 1
    repo = a.repo or ask("仓库名", "zhida-workbench")

    inside = git("rev-parse", "--is-inside-work-tree", capture=True).stdout.strip() == "true"
    if not inside:
        print("→ 初始化本地仓库（main 分支）")
        git("init", "-b", "main", check=True)
    else:
        branch = git("symbolic-ref", "--short", "HEAD", capture=True).stdout.strip()
        if branch and branch != "main":
            git("branch", "-M", "main", check=True)

    name = a.name or git("config", "user.name", capture=True).stdout.strip()
    email = a.email or git("config", "user.email", capture=True).stdout.strip()
    if not name:
        name = ask("git 提交用户名（显示在提交记录里）", user)
    if not email:
        email = ask("git 提交邮箱", f"{user}@users.noreply.github.com")
    git("config", "user.name", name, check=True)
    git("config", "user.email", email, check=True)

    git("add", "-A", check=True)
    has_commit = git("rev-parse", "--verify", "HEAD", capture=True).returncode == 0
    if not has_commit:
        print("→ 创建首次提交")
        git("commit", "-m", "chore: 初始化职达独立部署版", check=True)
    else:
        status = git("status", "--porcelain", capture=True).stdout.strip()
        if status:
            print("→ 提交本地改动")
            git("commit", "-m", "chore: 更新站点文件", check=True)

    url = f"https://github.com/{user}/{repo}.git"
    remotes = git("remote", capture=True).stdout.split()
    if "origin" in remotes:
        git("remote", "set-url", "origin", url, check=True)
    else:
        git("remote", "add", "origin", url, check=True)

    print(f"  仓库地址：https://github.com/{user}/{repo}")
    if a.dry_run:
        print("dry-run：已初始化并提交，未推送。")
        return 0

    print("→ 准备推送（若浏览器弹出 GitHub 登录页，请完成登录）")
    if not a.yes:
        print("  提示：请先在 GitHub 上创建好同名空仓库（不要勾选 README）。")
        if not a.no_open:
            try:
                webbrowser.open(f"https://github.com/new?name={repo}")
            except Exception:
                pass
        input("  确认仓库已创建后，按回车开始推送…")

    r = subprocess.run(["git", "push", "-u", "origin", "main"], cwd=str(ROOT))
    if r.returncode != 0:
        print()
        print("推送失败。常见原因：")
        print("  1) GitHub 上还没有这个仓库 → 打开 https://github.com/new?name=" + repo + " 创建空仓库后重试；")
        print("  2) 浏览器登录窗口被取消 → 重新运行本脚本，在弹窗中登录 GitHub；")
        print("  3) 仓库名或用户名填错 → 重新运行并核对。")
        return r.returncode

    print()
    print("✅ 推送完成。接下来：")
    print(f"   1. 打开 https://github.com/{user}/{repo}/settings/pages")
    print("      Build and deployment → Source 选择 GitHub Actions。")
    print(f"   2. 等待 Actions 变绿，访问 https://{user}.github.io/{repo}/")
    print(f"   3. 授权同事：https://github.com/{user}/{repo}/settings/access → Add people → 角色 Write")
    print("   4. 国内加速：腾讯云 EdgeOne Makers 从 Git 导入同一仓库，构建命令留空、输出目录填 /")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\n已取消。")
        sys.exit(130)

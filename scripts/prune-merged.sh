#!/usr/bin/env bash
# 清理已合入基线分支（默认 origin/dev）的短分支与 worktree。
# 默认只预览；--apply 删除本地分支与 worktree；再加 --remote 才删除远程分支。
# 永不处理 main / test / dev / 当前分支；有任何未提交或未跟踪文件的 worktree 一律跳过。
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="origin/dev"
APPLY=0
REMOTE=0
PROTECTED=(main test dev HEAD)

usage() {
  cat <<'EOF'
用法: bash scripts/prune-merged.sh [--apply] [--remote] [--base <ref>]
  (无参数)      只列出可清理项，不做任何修改
  --apply       删除已合并的本地短分支及其干净的 worktree
  --remote      与 --apply 同用，同时删除已合并的 origin 远程短分支（不可撤销）
  --base <ref>  判断"已合并"的基线，默认 origin/dev
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --apply) APPLY=1 ;;
    --remote) REMOTE=1 ;;
    --base) BASE="${2:?--base 需要参数}"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

if [[ $REMOTE -eq 1 && $APPLY -eq 0 ]]; then
  echo "--remote 必须与 --apply 一起使用" >&2
  exit 2
fi

is_protected() {
  local name="$1" p
  for p in "${PROTECTED[@]}"; do [[ "$name" == "$p" ]] && return 0; done
  return 1
}

# 已合并 = 祖先关系（普通 merge）或 合并后内容与基线完全一致（squash / rebase merge）
is_merged() {
  local ref="$1" tree
  [[ "$(git rev-list --count "$BASE..$ref")" == "0" ]] && return 0
  tree="$(git merge-tree --write-tree "$BASE" "$ref" 2>/dev/null | head -n1)" || return 1
  [[ "$tree" == "$(git rev-parse "$BASE^{tree}")" ]]
}

run() {
  if [[ $APPLY -eq 1 ]]; then "$@"; else echo "    [预览] $*"; fi
}

echo "==> git fetch --prune origin"
git fetch --prune origin
git rev-parse --verify -q "$BASE" >/dev/null || { echo "基线 $BASE 不存在" >&2; exit 1; }
CURRENT="$(git symbolic-ref --short -q HEAD || true)"
MAIN_WT="$(git rev-parse --show-toplevel)"

# 分支 -> worktree 路径
declare -A WT_OF=()
wt_path=""
while IFS= read -r line; do
  case "$line" in
    "worktree "*) wt_path="${line#worktree }" ;;
    "branch refs/heads/"*) WT_OF["${line#branch refs/heads/}"]="$wt_path" ;;
  esac
done < <(git worktree list --porcelain)

echo "==> 本地短分支（基线 $BASE）"
while IFS= read -r br; do
  if is_protected "$br" || [[ "$br" == "$CURRENT" ]]; then continue; fi
  if ! is_merged "$br"; then
    echo "  保留  $br（有未合入提交）"; continue
  fi
  # 刚从基线拉出、尚无提交的新分支与"已合并"无法从提交区分：reflog 只有创建记录且上游未消失时跳过
  track="$(git for-each-ref --format='%(upstream:track)' "refs/heads/$br")"
  if [[ "$track" != "[gone]" && "$(git reflog show --format=%H "refs/heads/$br" 2>/dev/null | wc -l)" -le 1 ]]; then
    echo "  保留  $br（新建分支，尚无提交）"; continue
  fi
  wt="${WT_OF[$br]:-}"
  if [[ -n "$wt" && "$wt" != "$MAIN_WT" ]]; then
    if [[ -n "$(git -C "$wt" status --porcelain)" ]]; then
      echo "  跳过  $br：worktree $wt 有未提交/未跟踪文件，请先处理"; continue
    fi
    echo "  清理  $br + worktree $wt"
    run git worktree remove "$wt"
  else
    echo "  清理  $br"
  fi
  run git branch -D "$br"
done < <(git for-each-ref --format='%(refname:short)' refs/heads)
[[ $APPLY -eq 1 ]] && git worktree prune

echo "==> 远程短分支（origin）"
remote_targets=()
while IFS= read -r ref; do
  name="${ref#origin/}"
  [[ "$ref" == "origin" ]] && continue
  is_protected "$name" && continue
  if is_merged "$ref"; then
    echo "  清理  $ref"; remote_targets+=("$name")
  else
    echo "  保留  $ref（有未合入提交）"
  fi
done < <(git for-each-ref --format='%(refname:short)' refs/remotes/origin)

if [[ ${#remote_targets[@]} -gt 0 ]]; then
  if [[ $REMOTE -eq 1 ]]; then
    git push origin --delete "${remote_targets[@]}"
  else
    echo "    [预览] git push origin --delete ${remote_targets[*]}"
    echo "    （需要 --apply --remote 才会执行）"
  fi
fi

[[ $APPLY -eq 0 ]] && echo "==> 仅预览，未做任何修改。确认后加 --apply（以及 --remote）执行。"
exit 0

/**
 * 走 GitHub Git Data API 推送（github.com 直连/代理都不通、api.github.com 通时用）。
 *
 * 不是逐文件 PUT contents（那会把 13 个提交压扁成一个快照），而是按本地历史
 * 逐个 commit 重建 blob → tree → commit，最后 fast-forward 更新 ref：
 *   1. GET  /git/ref/heads/main          → 远端 HEAD
 *   2. 对每个待推提交（从远端 HEAD 的下一个开始，按序）：
 *      · diff-tree 取该提交的改动文件（A/M/D + mode）
 *      · 每个文件 POST /git/blobs（base64）
 *      · POST /git/trees，base_tree = 父提交的 tree（远端已有，保证一致）
 *      · POST /git/commits，parents = [父提交 sha]
 *   3. PATCH /git/refs/heads/main（force:false，只允许 fast-forward）
 *
 * 用法：node tools/push-via-api.mjs [--dry]
 */
import { spawnSync } from 'node:child_process';

const REPO = 'nomadz113/foodguide';
const BRANCH = 'main';
const DRY = process.argv.includes('--dry');

function git(args, opts = {}) {
  const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} 失败：${r.stderr}`);
  return r.stdout;
}

/** 从凭据管理器取 token（与 git push 同一来源） */
function token() {
  const r = spawnSync('git', ['credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\n\n',
    encoding: 'utf8',
  });
  const m = r.stdout.match(/^password=(.+)$/m);
  if (!m) throw new Error('credential fill 没拿到 token');
  return m[1].trim();
}

const TOK = token();
const H = {
  Authorization: `Bearer ${TOK}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'Content-Type': 'application/json',
};
const api = async (path, method = 'GET', body) => {
  const r = await fetch(`https://api.github.com${path}`, {
    method, headers: H, body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};

// ── 1. 远端 HEAD ────────────────────────────────────────────
const ref = await api(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
let remoteSha = ref.object.sha;
console.log(`远端 ${BRANCH} = ${remoteSha.slice(0, 10)}`);

const remoteCommit = await api(`/repos/${REPO}/git/commits/${remoteSha}`);
let parentSha = remoteSha;
let baseTreeSha = remoteCommit.tree.sha;
console.log(`远端 tree  = ${baseTreeSha.slice(0, 10)}`);

// ── 2. 待推提交列表（旧→新） ────────────────────────────────
const local = git(['rev-list', '--reverse', `${remoteSha}..HEAD`]).trim().split('\n').filter(Boolean);
console.log(`本地待推 ${local.length} 个提交\n`);
if (local.length === 0) { console.log('无需推送'); process.exit(0); }

let n = 0;
for (const sha of local) {
  n++;
  const meta = git(['log', '-1', '--format=%s', sha]).trim();
  console.log(`[${n}/${local.length}] ${sha.slice(0, 10)} ${meta}`);

  // 该提交的改动：A/M/D + mode
  const raw = git(['diff-tree', '-r', '--no-commit-id', '--name-status', '-z', sha]);
  const parts = raw.split('\0').filter(Boolean);
  const changes = [];
  for (let i = 0; i < parts.length; i++) {
    const st = parts[i];
    let path = parts[++i];
    if (st.startsWith('R') || st.startsWith('C')) path = parts[++i]; // rename/copy 取新路径
    const modeLine = git(['ls-tree', sha, '--', path]).trim();
    const mode = modeLine.split('\t')[0].split(' ')[0] || '100644';
    changes.push({ st: st[0], path, mode });
  }

  const tree = [];
  for (const c of changes) {
    console.log(`    ${c.st} ${c.mode} ${c.path}`);
    if (DRY) continue;
    if (c.st === 'D') {
      tree.push({ path: c.path, mode: c.mode, type: 'blob', sha: null });
      continue;
    }
    const content = git(['cat-file', 'blob', `${sha}:${c.path}`], { encoding: 'buffer' });
    const blob = await api(`/repos/${REPO}/git/blobs`, 'POST', {
      content: content.toString('base64'),
      encoding: 'base64',
    });
    tree.push({ path: c.path, mode: c.mode, type: 'blob', sha: blob.sha });
  }

  if (DRY) continue;

  const newTree = await api(`/repos/${REPO}/git/trees`, 'POST', {
    base_tree: baseTreeSha,
    tree,
  });
  const newCommit = await api(`/repos/${REPO}/git/commits`, 'POST', {
    message: git(['log', '-1', '--format=%B', sha]),
    tree: newTree.sha,
    parents: [parentSha],
  });
  parentSha = newCommit.sha;
  baseTreeSha = newTree.sha;
  console.log(`    → commit ${newCommit.sha.slice(0, 10)}（tree ${newTree.sha.slice(0, 10)}）`);
}

if (DRY) { console.log('\n[dry-run] 未写入任何内容'); process.exit(0); }

// ── 3. fast-forward 更新 ref ───────────────────────────────
const patched = await api(`/repos/${REPO}/git/refs/heads/${BRANCH}`, 'PATCH', {
  sha: parentSha,
  force: false,
});
console.log(`\n远端 ${BRANCH} → ${patched.object.sha.slice(0, 10)}`);
const check = await api(`/repos/${REPO}/commits/${BRANCH}`);
console.log(`核对远端 HEAD message：${check.commit.message.split('\n')[0]}`);
console.log(`本地 HEAD：${git(['log', '-1', '--format=%H %s']).trim()}`);
if (!check.sha.startsWith(parentSha.slice(0, 10))) throw new Error('远端 HEAD 与预期不一致');
console.log('\n推送完成');

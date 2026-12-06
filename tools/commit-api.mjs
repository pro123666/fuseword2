// Push the working tree to GitHub through the REST API, one atomic commit.
//
// Why this exists: on this machine `git push` over github.com:443 keeps dying
// ("Failed to connect to github.com:443" / "Recv failure: Connection was reset") while
// api.github.com answers instantly. The API can carry the same commit: upload each tracked
// file as a blob, build a tree on top of the branch's current tree, commit, move the ref.
// Same result, one commit, no merge — and it carries binary files (the screenshots) too.
//
// Usage: GITHUB_TOKEN=… node tools/commit-api.mjs "commit message" [--dry-run]
//   Reads the file list from `git ls-files`; deletes nothing, so removed paths survive.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const OWNER = "pro123666";
const REPO = "fuseword2";
const BRANCH = "main";
const TOKEN = process.env.GITHUB_TOKEN;
const message = process.argv[2];
const dryRun = process.argv.includes("--dry-run");

if (!message) throw new Error("usage: node tools/commit-api.mjs \"<commit message>\" [--dry-run]");
if (!TOKEN) throw new Error("GITHUB_TOKEN is not set");

const api = async (path, init = {}) => {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "fuseword2-commit-api",
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${init.method || "GET"} ${path} → ${res.status} ${body.message || ""}`);
  return body;
};

const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
console.log(`${files.length} tracked files, target ${OWNER}/${REPO}@${BRANCH}`);

// The branch's current tip and the tree it points at: new tree is built on top of it.
const ref = await api(`/git/ref/heads/${BRANCH}`);
const headSha = ref.object.sha;
const head = await api(`/git/commits/${headSha}`);
console.log(`head ${headSha} (${String(head.message || "").split("\n")[0]})`);

// The tip may already carry these files; skip blobs whose content hash matches, to keep it short.
const remoteTree = await api(`/git/trees/${head.tree.sha}?recursive=1`);
const byPath = new Map(remoteTree.tree.filter((e) => e.type === "blob").map((e) => [e.path, e]));

const entries = [];
for (const path of files) {
  const bytes = readFileSync(path);
  const blob = await api("/git/blobs", {
    method: "POST",
    body: JSON.stringify({ content: bytes.toString("base64"), encoding: "base64" }),
  });
  entries.push({ path, mode: "100644", type: "blob", sha: blob.sha });
  process.stdout.write(`  blob ${path} ${bytes.length}B\n`);
}

if (dryRun) {
  console.log(`dry run: ${entries.length} blobs uploaded, no commit created`);
} else {
  const tree = await api("/git/trees", {
    method: "POST",
    body: JSON.stringify({ base_tree: head.tree.sha, tree: entries }),
  });
  const commit = await api("/git/commits", {
    method: "POST",
    body: JSON.stringify({ message, tree: tree.sha, parents: [headSha] }),
  });
  await api(`/git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  console.log(`commit ${commit.sha} → ${BRANCH}`);
  const changed = entries.filter((e) => byPath.get(e.path)?.sha !== e.sha).map((e) => e.path);
  console.log(`changed vs previous tip: ${changed.length ? changed.join(", ") : "(none)"}`);
}

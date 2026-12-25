import type { Issue } from '@spravodaj/shared';
import type { StorageService } from './storage.js';
import { generateTypstFiles } from './exporters/typst.js';

export interface GitHubSyncRequest {
  token?: string;
  repo?: string; // owner/repo
  branch?: string;
  commitMessage?: string;
}

export interface GitHubSyncResult {
  repo: string;
  branch: string;
  commitSha: string;
  filesUploaded: number;
  url: string;
}

async function ghFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
}

/**
 * Pushne celé číslo (issue.json, typst/*.typ, originálne media/*) na GitHub
 * cez Git Data API jedným čistým commitom (spustí GitHub Actions pre CMYK PDF).
 */
export async function syncIssueToGitHub(
  storage: StorageService,
  issue: Issue,
  req: GitHubSyncRequest,
): Promise<GitHubSyncResult> {
  const token = req.token?.trim() || process.env.GITHUB_TOKEN || '';
  const repo = req.repo?.trim() || process.env.GITHUB_REPO || '';
  const branch = req.branch?.trim() || process.env.GITHUB_BRANCH || 'main';
  if (!token || !repo || !repo.includes('/')) {
    throw new Error('Zadajte platný GitHub token a repozitár vo formáte owner/repo.');
  }

  const baseUrl = `https://api.github.com/repos/${repo}`;
  const refRes = await ghFetch(`${baseUrl}/git/ref/heads/${encodeURIComponent(branch)}`, token);
  if (!refRes.ok) {
    throw new Error(`GitHub chyba pri čítaní vetvy ${branch} (${refRes.status}): ${await refRes.text()}`);
  }
  const refData = (await refRes.json()) as { object: { sha: string } };
  const parentSha = refData.object.sha;

  const commitRes = await ghFetch(`${baseUrl}/git/commits/${parentSha}`, token);
  if (!commitRes.ok) {
    throw new Error(`GitHub chyba pri čítaní commitu (${commitRes.status})`);
  }
  const commitData = (await commitRes.json()) as { tree: { sha: string } };

  const issuePrefix = `issues/${issue.slug}`;
  const files: Array<{ path: string; content: string; encoding: 'utf-8' | 'base64' }> = [];

  files.push({
    path: `${issuePrefix}/issue.json`,
    content: JSON.stringify(issue, null, 2),
    encoding: 'utf-8',
  });

  const typstFiles = generateTypstFiles(issue);
  for (const [rel, txt] of Object.entries(typstFiles)) {
    files.push({
      path: `${issuePrefix}/${rel}`,
      content: txt,
      encoding: 'utf-8',
    });
  }

  const seenMedia = new Set<string>();
  for (const art of issue.articles) {
    for (const img of art.images) {
      if (seenMedia.has(img.storedFilename)) continue;
      seenMedia.add(img.storedFilename);
      const buf = await storage.readMediaBuffer(issue.id, img.storedFilename);
      if (!buf) continue;
      files.push({
        path: `${issuePrefix}/media/${img.storedFilename}`,
        content: buf.toString('base64'),
        encoding: 'base64',
      });
    }
  }

  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
  for (const f of files) {
    const blobRes = await ghFetch(`${baseUrl}/git/blobs`, token, {
      method: 'POST',
      body: JSON.stringify({ content: f.content, encoding: f.encoding }),
    });
    if (!blobRes.ok) {
      throw new Error(`GitHub chyba pri nahrávaní ${f.path} (${blobRes.status})`);
    }
    const blob = (await blobRes.json()) as { sha: string };
    treeEntries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }

  const treeRes = await ghFetch(`${baseUrl}/git/trees`, token, {
    method: 'POST',
    body: JSON.stringify({ base_tree: commitData.tree.sha, tree: treeEntries }),
  });
  if (!treeRes.ok) {
    throw new Error(`GitHub chyba pri vytváraní tree (${treeRes.status})`);
  }
  const tree = (await treeRes.json()) as { sha: string };

  const newCommitRes = await ghFetch(`${baseUrl}/git/commits`, token, {
    method: 'POST',
    body: JSON.stringify({
      message: req.commitMessage || `Sync Spravodaj SSS ${issue.number}/${issue.year} (${files.length} súborov)`,
      tree: tree.sha,
      parents: [parentSha],
    }),
  });
  if (!newCommitRes.ok) {
    throw new Error(`GitHub chyba pri vytváraní commitu (${newCommitRes.status})`);
  }
  const newCommit = (await newCommitRes.json()) as { sha: string; html_url: string };

  const updateRefRes = await ghFetch(`${baseUrl}/git/refs/heads/${encodeURIComponent(branch)}`, token, {
    method: 'PATCH',
    body: JSON.stringify({ sha: newCommit.sha, force: false }),
  });
  if (!updateRefRes.ok) {
    throw new Error(`GitHub chyba pri aktualizácii vetvy (${updateRefRes.status})`);
  }

  return {
    repo,
    branch,
    commitSha: newCommit.sha,
    filesUploaded: files.length,
    url: `https://github.com/${repo}/tree/${branch}/${issuePrefix}`,
  };
}

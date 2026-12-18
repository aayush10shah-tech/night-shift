// Read-only access to public GitHub issues. No token: the crew proposes labels, a person applies them.

const API = "https://api.github.com";

/** The newest open issues of a public repository, pull requests left out. */
export async function fetchOpenIssues(repo, { fetchImpl = fetch, perPage = 15 } = {}) {
  const url = `${API}/repos/${repo}/issues?state=open&sort=created&direction=desc&per_page=${perPage}`;
  const response = await fetchImpl(url, {
    headers: { accept: "application/vnd.github+json", "user-agent": "night-shift-agents" }
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${repo}`);
  const items = await response.json();
  return items
    .filter((item) => !item.pull_request)
    .map((item) => ({
      id: `${repo}#${item.number}`,
      repo,
      number: item.number,
      title: item.title,
      body: (item.body ?? "").slice(0, 1500),
      labels: (item.labels ?? []).map((label) => label.name),
      url: item.html_url,
      createdAt: item.created_at
    }));
}

import fs from 'node:fs/promises';
import path from 'node:path';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set. Skipping GitHub data fetch; render.mjs will use clearly labelled sample data.');
  process.exit(0);
}

const config = JSON.parse(await fs.readFile(new URL('./config.json', import.meta.url), 'utf8'));
const query = `query ProfileData($login: String!) {
  user(login: $login) {
    login name avatarUrl url followers { totalCount }
    contributionsCollection {
      contributionCalendar { totalContributions weeks { contributionDays { contributionCount date weekday color } } }
      totalCommitContributions totalPullRequestContributions totalIssueContributions
    }
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount pageInfo { hasNextPage endCursor } nodes { name description url stargazerCount forkCount primaryLanguage { name color } languages(first: 10, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name color } } } }
    }
    contributionsCollection { commitContributionsByRepository(maxRepositories: 100) { repository { nameWithOwner } contributions(first: 1) { totalCount } } }
    pullRequests(first: 100, states: [OPEN, CLOSED, MERGED], orderBy: {field: UPDATED_AT, direction: DESC}) { totalCount }
    issues(first: 100, states: [OPEN, CLOSED], orderBy: {field: UPDATED_AT, direction: DESC}) { totalCount }
  }
}`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'github-profile-svg-cards' },
  body: JSON.stringify({ query, variables: { login: config.githubUsername } })
});
if (!response.ok) throw new Error(`GitHub GraphQL returned ${response.status}: ${await response.text()}`);
const payload = await response.json();
if (payload.errors?.length) throw new Error(payload.errors.map(e => e.message).join('\n'));
const user = payload.data?.user;
if (!user) throw new Error(`GitHub user ${config.githubUsername} was not found or is not accessible.`);

const repos = [...user.repositories.nodes];
let repoPage = user.repositories.pageInfo;
while (repoPage.hasNextPage) {
  const nextQuery = `query MoreRepositories($login: String!, $after: String!) { user(login: $login) { repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC, orderBy: {field: UPDATED_AT, direction: DESC}) { pageInfo { hasNextPage endCursor } nodes { name description url stargazerCount forkCount primaryLanguage { name color } languages(first: 10, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name color } } } } } } }`;
  const nextResponse = await fetch('https://api.github.com/graphql', { method:'POST', headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','User-Agent':'github-profile-svg-cards'}, body:JSON.stringify({query:nextQuery,variables:{login:config.githubUsername,after:repoPage.endCursor}}) });
  if (!nextResponse.ok) throw new Error(`GitHub GraphQL repository pagination returned ${nextResponse.status}: ${await nextResponse.text()}`);
  const nextPayload = await nextResponse.json();
  if (nextPayload.errors?.length) throw new Error(nextPayload.errors.map(e=>e.message).join('\n'));
  const connection = nextPayload.data?.user?.repositories;
  if (!connection) throw new Error('GitHub GraphQL returned no repository page.');
  repos.push(...connection.nodes); repoPage = connection.pageInfo;
}
const languages = new Map();
for (const repo of repos) for (const edge of repo.languages.edges) languages.set(edge.node.name, (languages.get(edge.node.name) ?? 0) + edge.size);
const totalLanguageBytes = [...languages.values()].reduce((a, b) => a + b, 0);
const calendarWeeks = user.contributionsCollection.contributionCalendar.weeks;
const days = calendarWeeks.flatMap(w => w.contributionDays);
let longest = { count: 0, start: null, end: null }, current = 0, runStart = null;
for (const day of days) {
  if (day.contributionCount > 0) { current++; runStart ??= day.date; if (current > longest.count) longest = { count: current, start: runStart, end: day.date }; }
  else { current = 0; runStart = null; }
}
let currentStreak = 0;
const reversedDays = [...days].reverse();
const todayIndex = reversedDays[0]?.contributionCount === 0 ? 1 : 0;
for (const day of reversedDays.slice(todayIndex)) { if (day.contributionCount > 0) currentStreak++; else break; }
const data = {
  fetchedAt: new Date().toISOString(), sample: false,
  profile: { login: user.login, name: user.name, avatarUrl: user.avatarUrl, url: user.url, followers: user.followers.totalCount },
  stats: { commits: user.contributionsCollection.totalCommitContributions, prs: user.pullRequests.totalCount, issues: user.issues.totalCount, stars: repos.reduce((n, r) => n + r.stargazerCount, 0), repos: user.repositories.totalCount },
  contributions: { total: user.contributionsCollection.contributionCalendar.totalContributions, days, weeks: calendarWeeks, currentStreak, longestStreak: longest.count, longestStart: longest.start, longestEnd: longest.end },
  languages: [...languages].map(([name, bytes]) => ({ name, bytes, percent: totalLanguageBytes ? bytes / totalLanguageBytes * 100 : 0 })).sort((a,b) => b.bytes-a.bytes),
  repositories: repos.map(r => ({ name: r.name, description: r.description, url: r.url, stars: r.stargazerCount, language: r.primaryLanguage?.name ?? 'Other', languageColor: r.primaryLanguage?.color ?? '#8b949e' })),
  commitRepositories: user.contributionsCollection.commitContributionsByRepository.map(x => ({ name: x.repository.nameWithOwner, commits: x.contributions.totalCount }))
};
await fs.mkdir(new URL('./data/', import.meta.url), { recursive: true });
await fs.writeFile(new URL('./data/github.json', import.meta.url), JSON.stringify(data, null, 2));
console.log(`Saved public GitHub data for @${user.login}.`);

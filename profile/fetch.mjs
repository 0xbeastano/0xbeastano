import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(here, "config.json");
const dataDir = path.join(here, "data");
const dataPath = path.join(dataDir, "profile.json");

const config = JSON.parse(await fs.readFile(configPath, "utf8"));
const token = process.env.GITHUB_TOKEN;
const headers = {
  Accept: "application/vnd.github+json",
  "User-Agent": "profile-cards",
};
if (token) headers.Authorization = `Bearer ${token}`;

async function githubGet(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status}: ${response.statusText}`);
  }
  return response.json();
}

async function fetchProfile() {
  try {
    const [profile, repos] = await Promise.all([
      githubGet(`https://api.github.com/users/${encodeURIComponent(config.username)}`),
      githubGet(
        `https://api.github.com/users/${encodeURIComponent(config.username)}/repos?per_page=100&sort=updated`,
      ),
    ]);

    const publicRepos = repos.filter((repo) => !repo.fork && !repo.private);
    const languageEntries = await Promise.all(
      publicRepos.slice(0, 30).map(async (repo) => {
        try {
          const languages = await githubGet(repo.languages_url);
          return Object.entries(languages);
        } catch {
          return [];
        }
      }),
    );

    const languageTotals = new Map();
    for (const entries of languageEntries) {
      for (const [language, bytes] of entries) {
        languageTotals.set(language, (languageTotals.get(language) || 0) + bytes);
      }
    }

    const languages = [...languageTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, bytes]) => ({ name, bytes }));

    const stars = publicRepos.reduce((total, repo) => total + (repo.stargazers_count || 0), 0);
    const forks = publicRepos.reduce((total, repo) => total + (repo.forks_count || 0), 0);
    const topRepositories = [...publicRepos]
      .sort(
        (a, b) =>
          b.stargazers_count - a.stargazers_count ||
          b.forks_count - a.forks_count ||
          new Date(b.updated_at) - new Date(a.updated_at),
      )
      .slice(0, 6)
      .map((repo) => ({
        name: repo.name,
        description: repo.description,
        url: repo.html_url,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        language: repo.language,
      }));

    return {
      config,
      github: {
        login: profile.login,
        name: profile.name,
        bio: profile.bio,
        avatarUrl: profile.avatar_url,
        followers: profile.followers,
        following: profile.following,
        publicRepos: profile.public_repos,
        stars,
        forks,
      },
      languages,
      topRepositories,
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    return {
      config,
      github: {
        login: config.username,
        name: config.name,
        bio: config.about,
        avatarUrl: null,
        followers: 0,
        following: 0,
        publicRepos: 0,
        stars: 0,
        forks: 0,
      },
      languages: config.skills.slice(0, 8).map((name) => ({ name, bytes: 0 })),
      topRepositories: [],
      fetchedAt: new Date().toISOString(),
      warning: error.message,
    };
  }
}

await fs.mkdir(dataDir, { recursive: true });
await fs.writeFile(dataPath, JSON.stringify(await fetchProfile(), null, 2));
console.log(`Wrote ${path.relative(process.cwd(), dataPath)}`);

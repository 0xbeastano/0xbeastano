import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(
  await fs.readFile(path.join(here, "data", "profile.json"), "utf8"),
);
const { config, github, languages, topRepositories } = data;
const colors = config.colors;

function escapeXml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function truncate(value, max = 38) {
  const text = String(value || "");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const avatarPath = path.join(here, config.avatar || "avatar.jpg");
let avatar = null;
try {
  avatar = await sharp(await fs.readFile(avatarPath))
    .resize(180, 180, { fit: "cover" })
    .png()
    .toBuffer();
} catch {
  const initials = config.name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  avatar = await sharp({
    create: {
      width: 180,
      height: 180,
      channels: 4,
      background: colors.accent,
    },
  })
    .composite([
      {
        input: Buffer.from(
          `<svg width="180" height="180"><text x="90" y="112" text-anchor="middle" font-family="Arial" font-size="72" font-weight="700" fill="${colors.text}">${escapeXml(initials)}</text></svg>`,
        ),
        top: 0,
        left: 0,
      },
    ])
    .png()
    .toBuffer();
}

const width = 1200;
const height = 630;
const avatarBase64 = `data:image/png;base64,${avatar.toString("base64")}`;

const skillChips = config.skills
  .slice(0, 8)
  .map((skill, index) => {
    const chipWidth = 118 + (skill.length - 5) * 4;
    const x = 540 + (index % 4) * 145;
    const y = 390 + Math.floor(index / 4) * 62;
    return `<rect x="${x}" y="${y}" width="${chipWidth}" height="42" rx="21" fill="${colors.surface}" stroke="${colors.accent}" stroke-opacity=".55"/>
      <text x="${x + chipWidth / 2}" y="${y + 27}" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="600" fill="${colors.text}">${escapeXml(skill)}</text>`;
  })
  .join("");

const languageLabels = languages
  .slice(0, 5)
  .map((language, index) => {
    const y = 250 + index * 44;
    const maxBytes = Math.max(...languages.slice(0, 5).map((item) => item.bytes), 1);
    const barWidth = language.bytes > 0 ? Math.max(70, (language.bytes / maxBytes) * 320) : 70;
    return `<text x="540" y="${y}" font-family="Arial, sans-serif" font-size="17" fill="${colors.text}">${escapeXml(language.name)}</text>
      <rect x="690" y="${y - 18}" width="320" height="20" rx="10" fill="${colors.surface}"/>
      <rect x="690" y="${y - 18}" width="${barWidth}" height="20" rx="10" fill="${index % 2 ? colors.accentTwo : colors.accent}"/>`;
  })
  .join("");

const topRepo = topRepositories[0];
const repoText = topRepo
  ? `<text x="540" y="550" font-family="Arial, sans-serif" font-size="16" fill="${colors.muted}">TOP REPOSITORY</text>
     <text x="540" y="580" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="${colors.text}">${escapeXml(truncate(topRepo.name, 28))}</text>
     <text x="890" y="580" font-family="Arial, sans-serif" font-size="18" fill="${colors.muted}">★ ${topRepo.stars}  ·  Forks ${topRepo.forks}</text>`
  : "";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" rx="32" fill="${colors.background}"/>
  <circle cx="1100" cy="40" r="240" fill="${colors.accent}" fill-opacity=".08"/>
  <circle cx="80" cy="620" r="180" fill="${colors.accentTwo}" fill-opacity=".07"/>

  <clipPath id="avatarClip"><circle cx="155" cy="160" r="86"/></clipPath>
  <circle cx="155" cy="160" r="94" fill="${colors.accent}" fill-opacity=".18"/>
  <image href="${avatarBase64}" x="69" y="74" width="172" height="172" clip-path="url(#avatarClip)" preserveAspectRatio="xMidYMid slice"/>

  <text x="270" y="112" font-family="Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="3" fill="${colors.muted}">GITHUB PROFILE</text>
  <text x="270" y="163" font-family="Arial, sans-serif" font-size="46" font-weight="800" fill="${colors.text}">${escapeXml(config.name)}</text>
  <text x="270" y="202" font-family="Arial, sans-serif" font-size="24" font-weight="600" fill="${colors.accent}">${escapeXml(config.headline)}</text>
  <text x="270" y="236" font-family="Arial, sans-serif" font-size="18" fill="${colors.muted}">${escapeXml(config.location)}</text>

  <rect x="70" y="290" width="390" height="250" rx="20" fill="${colors.surface}" stroke="${colors.accent}" stroke-opacity=".20"/>
  <text x="98" y="332" font-family="Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="2" fill="${colors.muted}">OVERVIEW</text>
  <g font-family="Arial, sans-serif" fill="${colors.text}">
    <text x="98" y="390" font-size="32" font-weight="800">${github.publicRepos}</text>
    <text x="98" y="420" font-size="16" fill="${colors.muted}">Repositories</text>
    <text x="235" y="390" font-size="32" font-weight="800">${github.stars}</text>
    <text x="235" y="420" font-size="16" fill="${colors.muted}">Stars</text>
    <text x="345" y="390" font-size="32" font-weight="800">${github.followers}</text>
    <text x="345" y="420" font-size="16" fill="${colors.muted}">Followers</text>
  </g>
  <text x="98" y="472" font-family="Arial, sans-serif" font-size="17" fill="${colors.text}">@${escapeXml(github.login)}</text>
  <text x="98" y="510" font-family="Arial, sans-serif" font-size="16" fill="${colors.muted}">${escapeXml(truncate(config.about, 42))}</text>

  <text x="540" y="112" font-family="Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="2" fill="${colors.muted}">LANGUAGES</text>
  ${languageLabels}
  ${repoText}
  ${skillChips}
</svg>`;

await fs.writeFile(path.join(here, "card.svg"), svg);
await sharp(Buffer.from(svg)).png().toFile(path.join(here, "card.png"));

const preview = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeXml(config.name)} — Profile Card</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 32px; background: ${colors.background}; font-family: Inter, Arial, sans-serif; }
    main { width: min(1200px, 100%); }
    img { width: 100%; height: auto; display: block; border-radius: 24px; box-shadow: 0 24px 80px rgba(0,0,0,.35); }
  </style>
</head>
<body>
  <main>
    <img src="card.png" alt="${escapeXml(config.name)} profile card">
  </main>
</body>
</html>`;

await fs.writeFile(path.join(here, "preview.html"), preview);
console.log("Rendered profile/card.svg, profile/card.png, and profile/preview.html");

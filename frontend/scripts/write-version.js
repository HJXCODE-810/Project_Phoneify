const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function getGitSha() {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch (e) {
    return null;
  }
}

const outDir = path.join(__dirname, '..', 'public');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const version = {
  version: new Date().toISOString(),
  git: getGitSha(),
};

fs.writeFileSync(path.join(outDir, 'version.json'), JSON.stringify(version, null, 2));
console.log('Wrote version.json', version);

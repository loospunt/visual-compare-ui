#!/usr/bin/env node

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT_DIR = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
const version = pkg.version;
const tag = `v${version}`;
const repoOwner = 'loospunt';
const repoName = 'guivid-compare';

console.log(`\n========================================`);
console.log(`  Publishing guivid-compare ${tag}`);
console.log(`========================================\n`);

function run(cmd, options = {}) {
  console.log(`> ${cmd}`);
  return execSync(cmd, { cwd: ROOT_DIR, stdio: 'inherit', ...options });
}

function runSilent(cmd) {
  try {
    return execSync(cmd, { cwd: ROOT_DIR, stdio: 'pipe' }).toString().trim();
  } catch (e) {
    return '';
  }
}

// 1. Extract changelog for this version if available
let releaseNotes = `Release ${tag}`;
const changelogPath = path.join(ROOT_DIR, 'CHANGELOG.md');
if (fs.existsSync(changelogPath)) {
  const content = fs.readFileSync(changelogPath, 'utf8');
  const match = content.match(new RegExp(`## \\[${tag}\\][^\n]*\n([\\s\\S]*?)(?=\n## |\$)`));
  if (match && match[1].trim()) {
    releaseNotes = match[1].trim();
  }
}

// 2. Package Windows binary and create zip if missing
const zipPath = path.join(ROOT_DIR, 'dist', `guivid-compare-${tag}.zip`);
const zipAltPath = path.join(ROOT_DIR, 'dist', `guivid-compare-${version}.zip`);

console.log(`[1/4] Ensuring build & packaged zip assets exist...`);
const shouldBuild = process.argv.includes('--rebuild') || !fs.existsSync(path.join(ROOT_DIR, 'dist', 'guivid-compare'));
if (shouldBuild) {
  console.log('Building package via electron-packager...');
  run('npm run package-win');
} else {
  console.log('Existing package in dist/guivid-compare found.');
}

if (!fs.existsSync(zipPath) || process.argv.includes('--rebuild')) {
  console.log(`Creating release zip: ${zipPath}`);
  run(`(cd dist && zip -r -q -o guivid-compare-${tag}.zip guivid-compare && cp -f guivid-compare-${tag}.zip guivid-compare-${version}.zip)`);
} else {
  console.log(`Release zip already exists: ${zipPath}`);
}

if (!fs.existsSync(zipPath)) {
  console.error(`Error: Failed to create ${zipPath}`);
  process.exit(1);
}

const isDryRun = process.argv.includes('--dry-run');
if (isDryRun) {
  console.log('*** DRY RUN MODE ENABLED: No changes will be pushed to GitHub ***\n');
}

// 3. Commit pending changes and push source code
console.log(`\n[2/4] Committing changes and pushing source code to GitHub...`);
const status = runSilent('git status --porcelain');
if (status) {
  console.log('Staging and committing working changes...');
  run('git add -A');
  run(`git commit -m "Release ${tag}"`);
} else {
  console.log('Working directory clean, no new commit needed.');
}

console.log('Pushing commits to remote origin...');
if (isDryRun) {
  console.log('[DRY-RUN] Would run: git push origin main');
} else {
  run('git push origin main');
}

// 4. Create and push Git tag
console.log(`\n[3/4] Creating tag ${tag} and pushing to GitHub...`);
const existingTags = runSilent('git tag -l').split('\n');
if (existingTags.includes(tag)) {
  console.log(`Tag ${tag} already exists locally. Updating tag...`);
  run(`git tag -fa ${tag} -m "Release ${tag}"`);
} else {
  run(`git tag -a ${tag} -m "Release ${tag}"`);
}

console.log(`Pushing tag ${tag} to origin...`);
if (isDryRun) {
  console.log(`[DRY-RUN] Would run: git push origin ${tag} --force`);
} else {
  run(`git push origin ${tag} --force`);
}
console.log(`Source code & tag ${tag} successfully published to GitHub!`);

// 5. Create GitHub Release and upload asset
console.log(`\n[4/4] Creating GitHub Release & uploading asset (${path.basename(zipPath)})...`);

if (isDryRun) {
  console.log(`[DRY-RUN] Would create GitHub Release for ${tag} and upload asset: ${zipPath}`);
  console.log(`\n[DRY-RUN] Release dry run completed successfully!\n`);
  process.exit(0);
}

// Check if `gh` CLI is installed and authenticated
const hasGh = runSilent('which gh');
if (hasGh) {
  try {
    console.log('Using GitHub CLI (gh)...');
    run(`gh release create ${tag} "${zipPath}" "${zipAltPath}" --title "${tag}" --notes "${releaseNotes.replace(/"/g, '\\"')}" --clobber`);
    console.log(`\nSUCCESS: Release ${tag} published to GitHub with zip asset!`);
    console.log(`URL: https://github.com/${repoOwner}/${repoName}/releases/tag/${tag}\n`);
    process.exit(0);
  } catch (err) {
    console.warn('gh CLI release creation failed, falling back to GitHub API...');
  }
}

// Fallback to GitHub REST API
async function publishViaApi() {
  let token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  
  if (!token) {
    token = runSilent('gh auth token');
  }

  if (!token) {
    console.log('\nTo upload the release zip asset directly via GitHub API, a GitHub Personal Access Token (PAT) is required.');
    console.log('You can generate one with `repo` permissions at: https://github.com/settings/tokens');
    
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    token = await new Promise((resolve) => {
      rl.question('\nEnter GitHub Token (or press Enter to skip asset upload): ', (answer) => {
        rl.close();
        resolve(answer.trim());
      });
    });
  }

  if (!token) {
    console.log('\nSkipping GitHub Release asset upload.');
    console.log(`The source code and tag ${tag} have been pushed to GitHub.`);
    console.log(`You can manually attach the zip asset at: https://github.com/${repoOwner}/${repoName}/releases/new?tag=${tag}`);
    console.log(`Zip file: ${zipPath}`);
    return;
  }

  try {
    console.log(`Creating GitHub Release for ${tag}...`);
    const releaseRes = await fetch(`https://api.github.com/repos/${repoOwner}/${repoName}/releases`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json',
        'User-Agent': 'guivid-compare-publisher'
      },
      body: JSON.stringify({
        tag_name: tag,
        name: tag,
        body: releaseNotes,
        draft: false,
        prerelease: false
      })
    });

    let releaseData = await releaseRes.json();
    if (!releaseRes.ok && releaseData.errors && releaseData.errors.some(e => e.code === 'already_exists')) {
      console.log(`Release ${tag} already exists, fetching existing release...`);
      const getRes = await fetch(`https://api.github.com/repos/${repoOwner}/${repoName}/releases/tags/${tag}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/vnd.github.v3+json',
          'User-Agent': 'guivid-compare-publisher'
        }
      });
      releaseData = await getRes.json();
    }

    if (!releaseData.id) {
      throw new Error(`Failed to create/get release: ${JSON.stringify(releaseData)}`);
    }

    console.log(`Uploading asset: ${path.basename(zipPath)} (${(fs.statSync(zipPath).size / (1024 * 1024)).toFixed(1)} MB)...`);
    
    // Check if asset already exists on release, delete if needed
    if (releaseData.assets && releaseData.assets.length > 0) {
      for (const asset of releaseData.assets) {
        if (asset.name === path.basename(zipPath) || asset.name === path.basename(zipAltPath)) {
          console.log(`Deleting existing asset ${asset.name}...`);
          await fetch(`https://api.github.com/repos/${repoOwner}/${repoName}/releases/assets/${asset.id}`, {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Accept': 'application/vnd.github.v3+json',
              'User-Agent': 'guivid-compare-publisher'
            }
          });
        }
      }
    }

    const zipBuffer = fs.readFileSync(zipPath);
    const uploadUrl = `https://uploads.github.com/repos/${repoOwner}/${repoName}/releases/${releaseData.id}/assets?name=${encodeURIComponent(path.basename(zipPath))}`;
    
    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/zip',
        'Content-Length': zipBuffer.length.toString(),
        'User-Agent': 'guivid-compare-publisher'
      },
      body: zipBuffer
    });

    if (uploadRes.ok) {
      console.log(`Asset ${path.basename(zipPath)} uploaded successfully!`);
    } else {
      const errText = await uploadRes.text();
      console.warn(`Warning: Asset upload returned status ${uploadRes.status}: ${errText}`);
    }

    console.log(`\nSUCCESS: Release ${tag} published to GitHub!`);
    console.log(`URL: https://github.com/${repoOwner}/${repoName}/releases/tag/${tag}\n`);
  } catch (err) {
    console.error(`Error uploading release asset: ${err.message}`);
    console.log(`You can manually upload the zip asset at: https://github.com/${repoOwner}/${repoName}/releases/tag/${tag}`);
  }
}

publishViaApi();

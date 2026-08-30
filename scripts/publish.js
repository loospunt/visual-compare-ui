#!/usr/bin/env node

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT_DIR = path.resolve(__dirname, '..');

// Helper to run commands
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

// Parse command line arguments
let isDryRun = false;
let isRebuild = false;
let customNotes = '';
let customNotesFile = '';
let version = '';

const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--dry-run') {
    isDryRun = true;
  } else if (arg === '--rebuild') {
    isRebuild = true;
  } else if (arg === '--notes' && args[i + 1]) {
    customNotes = args[++i];
  } else if (arg.startsWith('--notes=')) {
    customNotes = arg.slice(8);
  } else if (arg === '--notes-file' && args[i + 1]) {
    customNotesFile = args[++i];
  } else if (arg.startsWith('--notes-file=')) {
    customNotesFile = arg.slice(13);
  } else if ((arg === '-v' || arg === '--version') && args[i + 1]) {
    version = args[++i].replace(/^v/, '');
  } else if (arg.startsWith('--version=')) {
    version = arg.slice(10).replace(/^v/, '');
  } else if (/^v?[0-9]+\.[0-9]+\.[0-9]+/.test(arg)) {
    version = arg.replace(/^v/, '');
  }
}

// Determine version from package.json if not passed
if (!version) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  version = pkg.version;
}

const tag = `v${version}`;
const repoOwner = 'loospunt';
const repoName = 'guivid-compare';

// Extract release notes
function extractReleaseNotes() {
  if (customNotesFile && fs.existsSync(customNotesFile)) {
    return fs.readFileSync(customNotesFile, 'utf8').trim();
  }
  if (customNotes) {
    return customNotes.trim();
  }

  // 1. CHANGELOG.md extraction
  const changelogPath = path.join(ROOT_DIR, 'CHANGELOG.md');
  if (fs.existsSync(changelogPath)) {
    const content = fs.readFileSync(changelogPath, 'utf8');
    const escapedVer = version.replace(/\./g, '\\.');
    const regex = new RegExp(`##\\s*\\[?v?${escapedVer}\\]?[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s*\\[?v?\\d|\\Z)`);
    const match = content.match(regex);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }

  // 2. Git log commits fallback
  const prevTag = runSilent(`git describe --tags --abbrev=0 "${tag}^" 2>/dev/null || git describe --tags --abbrev=0 2>/dev/null`);
  if (prevTag && prevTag !== tag) {
    const commits = runSilent(`git log "${prevTag}..HEAD" --pretty=format:"- %s"`);
    const filtered = commits.split('\n').filter(c => !c.startsWith('- Release v')).join('\n').trim();
    if (filtered) {
      return filtered;
    }
  }

  return `Release ${tag}`;
}

const releaseNotes = extractReleaseNotes();

console.log(`\n========================================`);
console.log(`  Publishing guivid-compare ${tag}`);
console.log(`========================================\n`);
console.log(`Release Description:`);
console.log(`----------------------------------------`);
console.log(releaseNotes);
console.log(`----------------------------------------\n`);

if (isDryRun) {
  console.log('*** DRY RUN MODE ENABLED: No changes will be pushed to GitHub ***\n');
}

// 1. Package Windows binary and create zip if missing
const zipPath = path.join(ROOT_DIR, 'dist', `guivid-compare-${tag}.zip`);
const zipAltPath = path.join(ROOT_DIR, 'dist', `guivid-compare-${version}.zip`);

console.log(`[1/4] Ensuring build & packaged zip assets exist...`);
const shouldBuild = isRebuild || !fs.existsSync(path.join(ROOT_DIR, 'dist', 'guivid-compare'));
if (shouldBuild) {
  console.log('Building package via electron-packager...');
  run('npm run package-win');
} else {
  console.log('Existing package in dist/guivid-compare found.');
}

if (!fs.existsSync(zipPath) || isRebuild) {
  console.log(`Creating release zip: ${zipPath}`);
  run(`(cd dist && zip -r -q -o guivid-compare-${tag}.zip guivid-compare && cp -f guivid-compare-${tag}.zip guivid-compare-${version}.zip)`);
} else {
  console.log(`Release zip already exists: ${zipPath}`);
}

if (!fs.existsSync(zipPath)) {
  console.error(`Error: Failed to create ${zipPath}`);
  process.exit(1);
}

// 2. Commit pending changes and push source code
console.log(`\n[2/4] Committing changes and pushing source code to GitHub...`);
const status = runSilent('git status --porcelain');
if (status) {
  if (isDryRun) {
    console.log('[DRY-RUN] Uncommitted changes detected. Would commit with release notes.');
  } else {
    console.log('Staging and committing working changes...');
    run('git add -A');
    const msgFile = path.join(ROOT_DIR, '.release_commit_msg.tmp');
    fs.writeFileSync(msgFile, `Release ${tag}\n\n${releaseNotes}\n`);
    try {
      run(`git commit -F "${msgFile}"`);
    } finally {
      if (fs.existsSync(msgFile)) fs.unlinkSync(msgFile);
    }
  }
} else {
  console.log('Working directory clean, no new commit needed.');
}

if (isDryRun) {
  console.log('[DRY-RUN] Would run: git push origin main');
} else {
  console.log('Pushing commits to remote origin...');
  run('git push origin main');
}

// 3. Create and push Git tag with annotated description
console.log(`\n[3/4] Creating tag ${tag} with description and pushing to GitHub...`);
if (isDryRun) {
  console.log(`[DRY-RUN] Would create/update Git tag ${tag} with release notes.`);
  console.log(`[DRY-RUN] Would run: git push origin ${tag} --force`);
} else {
  const tagFile = path.join(ROOT_DIR, '.release_tag_msg.tmp');
  fs.writeFileSync(tagFile, `Release ${tag}\n\n${releaseNotes}\n`);
  try {
    const existingTags = runSilent('git tag -l').split('\n');
    if (existingTags.includes(tag)) {
      console.log(`Tag ${tag} already exists locally. Updating tag annotation...`);
      run(`git tag -fa ${tag} -F "${tagFile}"`);
    } else {
      run(`git tag -a ${tag} -F "${tagFile}"`);
    }
  } finally {
    if (fs.existsSync(tagFile)) fs.unlinkSync(tagFile);
  }

  console.log(`Pushing tag ${tag} to origin...`);
  run(`git push origin ${tag} --force`);
  console.log(`Source code & tag ${tag} successfully published to GitHub!`);
}

// 4. Create GitHub Release and upload asset
console.log(`\n[4/4] Creating GitHub Release & uploading asset (${path.basename(zipPath)})...`);

const tempNotesPath = path.join(ROOT_DIR, '.release_notes.tmp');
fs.writeFileSync(tempNotesPath, releaseNotes);

if (isDryRun) {
  console.log(`[DRY-RUN] Would create GitHub Release for ${tag} and upload asset: ${zipPath}`);
  console.log(`[DRY-RUN] Release notes:\n${releaseNotes}`);
  if (fs.existsSync(tempNotesPath)) fs.unlinkSync(tempNotesPath);
  console.log(`\n[DRY-RUN] Release dry run completed successfully!\n`);
  process.exit(0);
}

// Check if `gh` CLI is installed and authenticated
const hasGh = runSilent('which gh');
if (hasGh) {
  try {
    console.log('Using GitHub CLI (gh)...');
    const existingRelease = runSilent(`gh release view ${tag}`);
    if (existingRelease) {
      console.log(`Updating existing release ${tag}...`);
      run(`gh release edit ${tag} --title "${tag}" --notes-file "${tempNotesPath}"`);
      run(`gh release upload ${tag} "${zipPath}" "${zipAltPath}" --clobber`);
    } else {
      console.log(`Creating new release ${tag}...`);
      run(`gh release create ${tag} "${zipPath}" "${zipAltPath}" --title "${tag}" --notes-file "${tempNotesPath}"`);
    }
    if (fs.existsSync(tempNotesPath)) fs.unlinkSync(tempNotesPath);
    console.log(`\nSUCCESS: Release ${tag} published to GitHub with zip assets!`);
    console.log(`URL: https://github.com/${repoOwner}/${repoName}/releases/tag/${tag}\n`);
    process.exit(0);
  } catch (err) {
    console.warn('gh CLI release creation/update encountered issue, falling back to GitHub API...');
  }
}

// Fallback to GitHub REST API
async function publishViaApi() {
  try {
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

    console.log(`Creating/updating GitHub Release for ${tag}...`);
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

      // Update release notes on existing release
      await fetch(`https://api.github.com/repos/${repoOwner}/${repoName}/releases/${releaseData.id}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/vnd.github.v3+json',
          'Content-Type': 'application/json',
          'User-Agent': 'guivid-compare-publisher'
        },
        body: JSON.stringify({
          body: releaseNotes
        })
      });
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
  } finally {
    if (fs.existsSync(tempNotesPath)) fs.unlinkSync(tempNotesPath);
  }
}

publishViaApi();

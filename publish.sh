#!/usr/bin/env bash
set -e

# Repository configuration
REPO_OWNER="loospunt"
REPO_NAME="guivid-compare"

# Command line defaults
DRY_RUN=false
REBUILD=false
CUSTOM_NOTES=""
CUSTOM_NOTES_FILE=""
VERSION=""
TAG=""

# Parse command-line arguments
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --rebuild)
      REBUILD=true
      shift
      ;;
    --notes)
      CUSTOM_NOTES="$2"
      shift 2
      ;;
    --notes=*)
      CUSTOM_NOTES="${1#*=}"
      shift
      ;;
    --notes-file)
      CUSTOM_NOTES_FILE="$2"
      shift 2
      ;;
    --notes-file=*)
      CUSTOM_NOTES_FILE="${1#*=}"
      shift
      ;;
    -v|--version)
      VERSION="${2#v}"
      TAG="v${VERSION}"
      shift 2
      ;;
    --version=*)
      VERSION="${1#*=}"
      VERSION="${VERSION#v}"
      TAG="v${VERSION}"
      shift
      ;;
    -h|--help)
      echo "Usage: ./publish.sh [options] [version]"
      echo ""
      echo "Options:"
      echo "  --dry-run            Simulate release without pushing to GitHub or committing"
      echo "  --rebuild            Force rebuild and re-package dist assets"
      echo "  --notes <text>       Provide custom release description"
      echo "  --notes-file <file>  Read release description from specified file"
      echo "  -v, --version <ver>  Explicitly specify version tag (e.g. 1.2.0 or v1.2.0)"
      echo "  -h, --help           Show this help message"
      exit 0
      ;;
    v[0-9]*|[0-9]*.[0-9]*.[0-9]*)
      TAG="v${1#v}"
      VERSION="${TAG#v}"
      shift
      ;;
    *)
      echo "Unknown argument: $1"
      echo "Run './publish.sh --help' for usage."
      exit 1
      ;;
  esac
done

# Detect version from package.json if not specified
if [ -z "$VERSION" ]; then
  if [ -f "package.json" ]; then
    VERSION=$(grep '"version"' package.json | head -1 | sed -E 's/.*"version": *"([^"]+)".*/\1/')
  fi
fi

if [ -z "$VERSION" ]; then
  echo "Error: Could not determine version from package.json or command line arguments."
  exit 1
fi

TAG="v${VERSION#v}"
VERSION="${TAG#v}"

# Function to extract release notes from CHANGELOG.md or git history
extract_release_notes() {
  local target_tag="$1"
  local target_ver="${target_tag#v}"

  # 1. Check custom notes file
  if [ -n "$CUSTOM_NOTES_FILE" ] && [ -f "$CUSTOM_NOTES_FILE" ]; then
    cat "$CUSTOM_NOTES_FILE"
    return 0
  fi

  # 2. Check custom notes string
  if [ -n "$CUSTOM_NOTES" ]; then
    echo "$CUSTOM_NOTES"
    return 0
  fi

  # 3. Extract from CHANGELOG.md using python3
  if [ -f "CHANGELOG.md" ] && command -v python3 >/dev/null 2>&1; then
    local py_notes
    py_notes=$(python3 -c "
import re, sys
ver = sys.argv[1]
try:
    with open('CHANGELOG.md', 'r', encoding='utf-8') as f:
        text = f.read()
    pattern = rf'##\s*\[?v?{re.escape(ver)}\]?[^\n]*\n([\s\S]*?)(?=\n##\s*\[?v?\d|\Z)'
    m = re.search(pattern, text)
    if m and m.group(1).strip():
        sys.stdout.write(m.group(1).strip())
        sys.exit(0)
except Exception:
    pass
sys.exit(1)
" "$target_ver" 2>/dev/null || true)

    if [ -n "$py_notes" ]; then
      echo "$py_notes"
      return 0
    fi
  fi

  # 4. Fallback: Extract from CHANGELOG.md using perl
  if [ -f "CHANGELOG.md" ] && command -v perl >/dev/null 2>&1; then
    local perl_notes
    perl_notes=$(perl -0777 -ne "if (/##\s*\[?v?${target_ver}\]?[^\n]*\n(.*?)(?=\n##\s*\[?v?\d|\Z)/s) { my \$c = \$1; \$c =~ s/^\s+|\s+$//g; print \$c; }" CHANGELOG.md 2>/dev/null || true)
    if [ -n "$perl_notes" ]; then
      echo "$perl_notes"
      return 0
    fi
  fi

  # 5. Fallback: Extract git commit messages since previous tag
  local prev_tag
  prev_tag=$(git describe --tags --abbrev=0 "${target_tag}^" 2>/dev/null || git describe --tags --abbrev=0 2>/dev/null || echo "")
  if [ -n "$prev_tag" ] && [ "$prev_tag" != "$target_tag" ]; then
    local git_commits
    git_commits=$(git log "${prev_tag}..HEAD" --pretty=format:"- %s" 2>/dev/null | grep -v "^- Release v" || true)
    if [ -n "$git_commits" ]; then
      echo "$git_commits"
      return 0
    fi
  fi

  # 6. Ultimate fallback
  echo "Release ${target_tag}"
}

RELEASE_NOTES=$(extract_release_notes "$TAG")
export RELEASE_NOTES
export TAG
export VERSION

echo ""
echo "========================================"
echo "  Publishing guivid-compare ${TAG}"
echo "========================================"
echo ""
echo "Release Description:"
echo "----------------------------------------"
echo "${RELEASE_NOTES}"
echo "----------------------------------------"
echo ""

if [ "$DRY_RUN" = true ]; then
  echo "*** DRY RUN MODE ENABLED: No changes will be pushed to GitHub ***"
  echo ""
fi

# 1. Ensure dist/guivid-compare and zip assets exist
echo "[1/4] Ensuring build & packaged zip assets exist..."
mkdir -p dist

ZIP_FILE="dist/guivid-compare-${TAG}.zip"
ZIP_ALT="dist/guivid-compare-${VERSION}.zip"

if [ "$REBUILD" = true ] || [ ! -d "dist/guivid-compare" ]; then
  echo "Packaging application binary for Windows..."
  npm run package-win
fi

if [ ! -f "$ZIP_FILE" ] || [ "$REBUILD" = true ]; then
  echo "Creating release zip archive: ${ZIP_FILE}..."
  (cd dist && zip -r -q -o "guivid-compare-${TAG}.zip" guivid-compare && cp -f "guivid-compare-${TAG}.zip" "guivid-compare-${VERSION}.zip")
else
  echo "Packaged zip asset already exists: ${ZIP_FILE}"
fi

# 2. Commit pending changes and push source code to GitHub
echo ""
echo "[2/4] Committing changes and pushing source code to GitHub..."
if [ -n "$(git status --porcelain)" ]; then
  if [ "$DRY_RUN" = true ]; then
    echo "[DRY-RUN] Uncommitted changes detected. Would stage and commit with message:"
    echo "          Subject: Release ${TAG}"
    echo "          Body: ${RELEASE_NOTES}"
  else
    echo "Staging and committing working changes..."
    git add -A
    git commit -m "Release ${TAG}" -m "${RELEASE_NOTES}"
  fi
else
  echo "Working directory clean, no new commit needed."
fi

if [ "$DRY_RUN" = true ]; then
  echo "[DRY-RUN] Would run: git push origin main"
else
  echo "Pushing commits to remote origin (main)..."
  git push origin main
fi

# 3. Create and push Git tag with annotated description
echo ""
echo "[3/4] Creating Git tag ${TAG} with change description and pushing to GitHub..."
if [ "$DRY_RUN" = true ]; then
  echo "[DRY-RUN] Would create/update Git tag ${TAG} with notes:"
  echo "${RELEASE_NOTES}"
  echo "[DRY-RUN] Would run: git push origin ${TAG} --force"
else
  if git rev-parse "${TAG}" >/dev/null 2>&1; then
    echo "Tag ${TAG} already exists locally. Updating tag annotation..."
    git tag -fa "${TAG}" -m "Release ${TAG}" -m "${RELEASE_NOTES}"
  else
    git tag -a "${TAG}" -m "Release ${TAG}" -m "${RELEASE_NOTES}"
  fi

  echo "Pushing tag ${TAG} to origin..."
  git push origin "${TAG}" --force
  echo "Source code & tag ${TAG} successfully published to GitHub!"
fi

# 4. Create GitHub Release & Upload Asset
echo ""
echo "[4/4] Creating GitHub Release & uploading asset (${ZIP_FILE})..."

# Create a temporary notes file for clean CLI / API handling
TMP_NOTES_FILE=$(mktemp /tmp/release-notes-XXXXXX.md 2>/dev/null || mktemp 2>/dev/null || echo "/tmp/guivid-notes-${TAG}.md")
printf "%s\n" "${RELEASE_NOTES}" > "${TMP_NOTES_FILE}"
cleanup() {
  rm -f "${TMP_NOTES_FILE}"
}
trap cleanup EXIT

if [ "$DRY_RUN" = true ]; then
  echo "[DRY-RUN] Would create GitHub Release for ${TAG} and upload asset: ${ZIP_FILE}"
  echo "[DRY-RUN] Release notes that would be set on GitHub:"
  cat "${TMP_NOTES_FILE}"
  echo ""
  echo "========================================"
  echo "  [DRY RUN] Complete!"
  echo "========================================"
  exit 0
fi

# Check if GitHub CLI (gh) is available
if command -v gh >/dev/null 2>&1; then
  echo "Using GitHub CLI (gh) to create/update release and upload assets..."
  if gh release view "${TAG}" >/dev/null 2>&1; then
    echo "Release ${TAG} exists on GitHub. Updating release notes & assets..."
    gh release edit "${TAG}" --title "${TAG}" --notes-file "${TMP_NOTES_FILE}" || true
    gh release upload "${TAG}" "${ZIP_FILE}" "${ZIP_ALT}" --clobber
  else
    echo "Creating new release ${TAG} on GitHub..."
    gh release create "${TAG}" "${ZIP_FILE}" "${ZIP_ALT}" --title "${TAG}" --notes-file "${TMP_NOTES_FILE}"
  fi
  echo ""
  echo "SUCCESS: Release ${TAG} published to GitHub with assets!"
  echo "URL: https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/tag/${TAG}"
  exit 0
fi

# Fallback: GitHub REST API via curl
TOKEN="${GITHUB_TOKEN:-$GH_TOKEN}"

if [ -z "$TOKEN" ]; then
  echo ""
  echo "Note: To automatically upload the release zip asset via GitHub API, a GitHub Personal Access Token (PAT) is required."
  echo "You can generate one at: https://github.com/settings/tokens (with 'repo' scope)"
  echo ""
  read -r -p "Enter GitHub Personal Access Token (or press Enter to skip asset upload): " TOKEN
fi

if [ -z "$TOKEN" ]; then
  echo ""
  echo "Skipping GitHub Release asset upload."
  echo "The source code and tag ${TAG} have already been pushed to GitHub."
  echo "You can manually attach the zip asset at: https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/new?tag=${TAG}"
  echo "Asset path: $(pwd)/${ZIP_FILE}"
  exit 0
fi

echo "Creating or updating GitHub Release for ${TAG}..."
JSON_PAYLOAD=$(python3 -c '
import json, os, sys
tag = os.environ.get("TAG", "")
notes = os.environ.get("RELEASE_NOTES", "")
payload = {
    "tag_name": tag,
    "name": tag,
    "body": notes,
    "draft": False,
    "prerelease": False
}
print(json.dumps(payload))
' 2>/dev/null || echo "{\"tag_name\":\"${TAG}\",\"name\":\"${TAG}\",\"draft\":false,\"prerelease\":false}")

RELEASE_RESP=$(curl -s -X POST \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Accept: application/vnd.github.v3+json" \
  -H "Content-Type: application/json" \
  "https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases" \
  -d "${JSON_PAYLOAD}")

RELEASE_ID=$(echo "${RELEASE_RESP}" | grep -o '"id": *[0-9]*' | head -1 | awk -F': ' '{print $2}')

if [ -z "$RELEASE_ID" ]; then
  echo "Fetching existing release ID for tag ${TAG}..."
  EXISTING_RESP=$(curl -s -H "Authorization: Bearer ${TOKEN}" -H "Accept: application/vnd.github.v3+json" "https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/tags/${TAG}")
  RELEASE_ID=$(echo "${EXISTING_RESP}" | grep -o '"id": *[0-9]*' | head -1 | awk -F': ' '{print $2}')
  
  if [ -n "$RELEASE_ID" ]; then
    echo "Updating existing release notes on release ID ${RELEASE_ID}..."
    curl -s -X PATCH \
      -H "Authorization: Bearer ${TOKEN}" \
      -H "Accept: application/vnd.github.v3+json" \
      -H "Content-Type: application/json" \
      "https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/${RELEASE_ID}" \
      -d "${JSON_PAYLOAD}" >/dev/null || true
  fi
fi

if [ -n "$RELEASE_ID" ]; then
  ASSET_NAME="guivid-compare-${TAG}.zip"
  echo "Uploading asset ${ASSET_NAME} to release ID ${RELEASE_ID}..."
  
  UPLOAD_RESP=$(curl -s -X POST \
    -H "Authorization: Bearer ${TOKEN}" \
    -H "Content-Type: application/zip" \
    --data-binary "@${ZIP_FILE}" \
    "https://uploads.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/${RELEASE_ID}/assets?name=${ASSET_NAME}")
    
  echo "Upload complete!"
  echo ""
  echo "SUCCESS: Release ${TAG} published to GitHub!"
  echo "URL: https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/tag/${TAG}"
else
  echo "Could not obtain release ID. Response was:"
  echo "${RELEASE_RESP}"
  echo "You can manually attach ${ZIP_FILE} at: https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/tag/${TAG}"
fi

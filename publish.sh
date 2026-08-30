#!/usr/bin/env bash
set -e

# Repository configuration
REPO_OWNER="loospunt"
REPO_NAME="guivid-compare"

# Detect version from package.json
VERSION=$(node -p "require('./package.json').version" 2>/dev/null || grep '"version"' package.json | head -1 | sed -E 's/.*"version": *"([^"]+)".*/\1/')
TAG="v${VERSION}"

DRY_RUN=false
REBUILD=false

for arg in "$@"; do
  case $arg in
    --dry-run)
      DRY_RUN=true
      ;;
    --rebuild)
      REBUILD=true
      ;;
    v[0-9]*)
      TAG="$arg"
      VERSION="${TAG#v}"
      ;;
  esac
done

echo ""
echo "========================================"
echo "  Publishing guivid-compare ${TAG}"
echo "========================================"
echo ""

if [ "$DRY_RUN" = true ]; then
  echo "*** DRY RUN MODE ENABLED: No changes will be pushed to GitHub ***"
  echo ""
fi

# 1. Extract release notes from CHANGELOG.md if available
RELEASE_NOTES="Release ${TAG}"
if [ -f "CHANGELOG.md" ]; then
  EXTRACTED_NOTES=$(awk -v tag="\\[${TAG}\\]" '
    $0 ~ "## " tag { found=1; next }
    found && /^## / { found=0 }
    found { print }
  ' CHANGELOG.md | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')

  if [ -n "$EXTRACTED_NOTES" ]; then
    RELEASE_NOTES="$EXTRACTED_NOTES"
  fi
fi

# 2. Ensure dist/guivid-compare and zip assets exist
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

# 3. Commit pending changes and push source code to GitHub
echo ""
echo "[2/4] Committing changes and pushing source code to GitHub..."
if [ -n "$(git status --porcelain)" ]; then
  echo "Staging and committing working changes..."
  git add -A
  git commit -m "Release ${TAG}"
else
  echo "Working directory clean, no new commit needed."
fi

if [ "$DRY_RUN" = true ]; then
  echo "[DRY-RUN] Would run: git push origin main"
else
  echo "Pushing commits to remote origin (main)..."
  git push origin main
fi

# 4. Create and push Git tag
echo ""
echo "[3/4] Creating Git tag ${TAG} and pushing to GitHub..."
if git rev-parse "${TAG}" >/dev/null 2>&1; then
  echo "Tag ${TAG} already exists locally. Updating tag..."
  git tag -fa "${TAG}" -m "Release ${TAG}"
else
  git tag -a "${TAG}" -m "Release ${TAG}"
fi

if [ "$DRY_RUN" = true ]; then
  echo "[DRY-RUN] Would run: git push origin ${TAG} --force"
else
  echo "Pushing tag ${TAG} to origin..."
  git push origin "${TAG}" --force
fi

echo "Source code & tag ${TAG} successfully published to GitHub!"

# 5. Create GitHub Release & Upload Asset
echo ""
echo "[4/4] Creating GitHub Release & uploading asset (${ZIP_FILE})..."

if [ "$DRY_RUN" = true ]; then
  echo "[DRY-RUN] Would create GitHub Release for ${TAG} and upload asset: ${ZIP_FILE}"
  echo ""
  echo "========================================"
  echo "  [DRY RUN] Complete!"
  echo "========================================"
  exit 0
fi

# Check if GitHub CLI (gh) is available
if command -v gh >/dev/null 2>&1; then
  echo "Using GitHub CLI (gh) to create release and upload assets..."
  if gh release view "${TAG}" >/dev/null 2>&1; then
    echo "Release ${TAG} exists on GitHub. Updating release notes & assets..."
    gh release edit "${TAG}" --title "${TAG}" --notes "${RELEASE_NOTES}" || true
    gh release upload "${TAG}" "${ZIP_FILE}" "${ZIP_ALT}" --clobber
  else
    echo "Creating new release ${TAG} on GitHub..."
    gh release create "${TAG}" "${ZIP_FILE}" "${ZIP_ALT}" --title "${TAG}" --notes "${RELEASE_NOTES}"
  fi
  echo ""
  echo "SUCCESS: Release ${TAG} published to GitHub with asset!"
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

echo "Creating GitHub Release for ${TAG}..."
JSON_PAYLOAD=$(cat <<JSONEOF
{
  "tag_name": "${TAG}",
  "name": "${TAG}",
  "body": $(node -p "JSON.stringify(process.env.RELEASE_NOTES)" 2>/dev/null || echo "\"Release ${TAG}\""),
  "draft": false,
  "prerelease": false
}
JSONEOF
)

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

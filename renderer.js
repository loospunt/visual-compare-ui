window.onerror = function(message, source, lineno, colno, error) {
  const errStr = `Error: ${message} at ${source}:${lineno}:${colno}`;
  if (window.api && window.api.logFromRenderer) {
    window.api.logFromRenderer(errStr);
  }
  alert(errStr);
};

window.onunhandledrejection = function(event) {
  const errStr = `Unhandled Rejection: ${event.reason}`;
  if (window.api && window.api.logFromRenderer) {
    window.api.logFromRenderer(errStr);
  }
  alert(errStr);
};

let file1 = null;
let file2 = null;

const dropzone1 = document.getElementById('dropzone-1');
const dropzone2 = document.getElementById('dropzone-2');

const content1 = document.getElementById('dropzone-content-1');
const content2 = document.getElementById('dropzone-content-2');

const details1 = document.getElementById('file-details-1');
const details2 = document.getElementById('file-details-2');

const name1 = document.getElementById('file-name-1');
const name2 = document.getElementById('file-name-2');

const size1 = document.getElementById('file-size-1');
const size2 = document.getElementById('file-size-2');

const path1 = document.getElementById('file-path-1');
const path2 = document.getElementById('file-path-2');

const btnCompare = document.getElementById('btn-compare');

const exePathInput = document.getElementById('exe-path');
const btnBrowseExe = document.getElementById('btn-browse-exe');
const mediainfoPathInput = document.getElementById('mediainfo-path');
const btnBrowseMediainfo = document.getElementById('btn-browse-mediainfo');

const settingsPanel = document.getElementById('settings-panel');
const btnToggleSettings = document.getElementById('btn-toggle-settings');

const dotVidcompare = document.getElementById('dot-vidcompare');
const dotMediainfo = document.getElementById('dot-mediainfo');
const tagVidcompare = document.getElementById('tag-vidcompare');
const tagMediainfo = document.getElementById('tag-mediainfo');

const vidcompareInstalledVer = document.getElementById('vidcompare-installed-ver');
const vidcompareLatestVer = document.getElementById('vidcompare-latest-ver');
const vidcompareUpdateBadge = document.getElementById('vidcompare-update-badge');

const mediainfoInstalledVer = document.getElementById('mediainfo-installed-ver');
const mediainfoLatestVer = document.getElementById('mediainfo-latest-ver');
const mediainfoUpdateBadge = document.getElementById('mediainfo-update-badge');

let latestVidcompareVersion = null;
let latestMediainfoVersion = null;
let installedVidcompareVersion = null;
let installedMediainfoVersion = null;

const cmdPatternInput = document.getElementById('cmd-pattern');
const cmdEditedLabel = document.getElementById('cmd-edited-label');
const btnResetCmd = document.getElementById('btn-reset-cmd');
const cmdPreview = document.getElementById('cmd-preview');
const chkAutocrop = document.getElementById('chk-autocrop');

const DEFAULT_PATTERN = 'video-compare.exe -W -F "{file1}" "{file2}"';
const OLD_DEFAULT_PATTERN = 'video-compare.exe "{file1}" "{file2}"';

// Metadata elements
const metaVideo1 = document.getElementById('meta-video-1');
const metaVideo2 = document.getElementById('meta-video-2');
const metaAudio1 = document.getElementById('meta-audio-1');
const metaAudio2 = document.getElementById('meta-audio-2');
const metaExtra1 = document.getElementById('meta-extra-1');
const metaExtra2 = document.getElementById('meta-extra-2');
const metaSum1 = document.getElementById('meta-sum-1');
const metaSum2 = document.getElementById('meta-sum-2');

function isNewerVersion(installed, latest) {
  if (!installed || !latest) return false;
  const cleanInst = installed.replace(/^v/i, '').trim();
  const cleanLat = latest.replace(/^v/i, '').trim();
  
  if (cleanInst === cleanLat) return false;

  // 8-digit date format (e.g. 20240702 vs 20260708)
  if (/^\d{8}$/.test(cleanInst) && /^\d{8}$/.test(cleanLat)) {
    return parseInt(cleanLat, 10) > parseInt(cleanInst, 10);
  }

  // Dotted version format (e.g. 24.06 vs 26.05, 1.2.0 vs 1.3.0)
  const instParts = cleanInst.split('.').map(p => parseInt(p, 10));
  const latParts = cleanLat.split('.').map(p => parseInt(p, 10));
  
  if (instParts.every(n => !isNaN(n)) && latParts.every(n => !isNaN(n))) {
    const len = Math.max(instParts.length, latParts.length);
    for (let i = 0; i < len; i++) {
      const iVal = instParts[i] || 0;
      const lVal = latParts[i] || 0;
      if (lVal > iVal) return true;
      if (lVal < iVal) return false;
    }
    return false;
  }

  return cleanInst !== cleanLat;
}

function updateBinaryVersionUI(type) {
  if (type === 'vidcompare') {
    if (installedVidcompareVersion) {
      const formatted = `v${installedVidcompareVersion.replace(/^v/i, '')}`;
      vidcompareInstalledVer.textContent = formatted;
      tagVidcompare.textContent = formatted;
      tagVidcompare.classList.remove('hidden');
    } else {
      const hasPath = exePathInput.value.trim().length > 0;
      vidcompareInstalledVer.textContent = hasPath ? 'Invalid binary' : 'Not set';
      tagVidcompare.classList.add('hidden');
    }

    if (latestVidcompareVersion) {
      vidcompareLatestVer.textContent = `v${latestVidcompareVersion.replace(/^v/i, '')}`;
      if (installedVidcompareVersion && isNewerVersion(installedVidcompareVersion, latestVidcompareVersion)) {
        vidcompareUpdateBadge.classList.remove('hidden');
      } else {
        vidcompareUpdateBadge.classList.add('hidden');
      }
    }
  } else if (type === 'mediainfo') {
    if (installedMediainfoVersion) {
      const formatted = `v${installedMediainfoVersion.replace(/^v/i, '')}`;
      mediainfoInstalledVer.textContent = formatted;
      tagMediainfo.textContent = formatted;
      tagMediainfo.classList.remove('hidden');
    } else {
      const hasPath = mediainfoPathInput.value.trim().length > 0;
      mediainfoInstalledVer.textContent = hasPath ? 'Invalid binary' : 'Not set';
      tagMediainfo.classList.add('hidden');
    }

    if (latestMediainfoVersion) {
      mediainfoLatestVer.textContent = `v${latestMediainfoVersion.replace(/^v/i, '')}`;
      if (installedMediainfoVersion && isNewerVersion(installedMediainfoVersion, latestMediainfoVersion)) {
        mediainfoUpdateBadge.classList.remove('hidden');
      } else {
        mediainfoUpdateBadge.classList.add('hidden');
      }
    }
  }
}

async function verifyAndToggleStatusDots() {
  const vidcompareRes = await window.api.verifyPath(exePathInput.value.trim(), 'vidcompare');
  const isVidcompareValid = vidcompareRes && (vidcompareRes === true || vidcompareRes.valid);
  installedVidcompareVersion = (vidcompareRes && vidcompareRes.version) ? vidcompareRes.version : null;

  const groupVidcompare = document.getElementById('group-vidcompare');
  if (isVidcompareValid) {
    dotVidcompare.className = 'status-dot green';
    if (groupVidcompare) groupVidcompare.classList.add('hidden');
  } else {
    dotVidcompare.className = 'status-dot red';
    if (groupVidcompare) groupVidcompare.classList.remove('hidden');
  }
  updateBinaryVersionUI('vidcompare');

  const mediainfoRes = await window.api.verifyPath(mediainfoPathInput.value.trim(), 'mediainfo');
  const isMediainfoValid = mediainfoRes && (mediainfoRes === true || mediainfoRes.valid);
  installedMediainfoVersion = (mediainfoRes && mediainfoRes.version) ? mediainfoRes.version : null;

  const groupMediainfo = document.getElementById('group-mediainfo');
  if (isMediainfoValid) {
    dotMediainfo.className = 'status-dot green';
    if (groupMediainfo) groupMediainfo.classList.add('hidden');
  } else {
    dotMediainfo.className = 'status-dot red';
    if (groupMediainfo) groupMediainfo.classList.remove('hidden');
  }
  updateBinaryVersionUI('mediainfo');
}

async function fetchLatestGithubVersions() {
  try {
    const vcPromise = window.api.getLatestGithubVersion('pixop/video-compare');
    const miPromise = window.api.getLatestGithubVersion('MediaArea/MediaInfo');

    const [vcRes, miRes] = await Promise.all([vcPromise, miPromise]);

    if (vcRes && vcRes.success && vcRes.version) {
      latestVidcompareVersion = vcRes.version;
    } else {
      vidcompareLatestVer.textContent = 'Unavailable';
    }
    updateBinaryVersionUI('vidcompare');

    if (miRes && miRes.success && miRes.version) {
      latestMediainfoVersion = miRes.version;
    } else {
      mediainfoLatestVer.textContent = 'Unavailable';
    }
    updateBinaryVersionUI('mediainfo');
  } catch (e) {
    console.error('Failed to fetch github versions', e);
  }
}

function calculateCropFilter(w1, h1, w2, h2) {
  if (!w1 || !h1 || !w2 || !h2) return null;
  if (w1 === w2 && h1 === h2) return null;

  const ar1 = w1 / h1;
  const ar2 = w2 / h2;

  // If aspect ratios are practically identical (within 0.5%), no cropping needed
  if (Math.abs(ar1 - ar2) < 0.005) {
    return null;
  }

  // Case 1: Same width, different height (Letterboxing)
  if (w1 === w2) {
    if (h1 > h2) {
      const diff = h1 - h2;
      const y = Math.round(diff / 2);
      return { side: 'left', filter: `-l "crop=iw:${h2}:0:${y}"` };
    } else {
      const diff = h2 - h1;
      const y = Math.round(diff / 2);
      return { side: 'right', filter: `-r "crop=iw:${h1}:0:${y}"` };
    }
  }

  // Case 2: Same height, different width (Pillarboxing)
  if (h1 === h2) {
    if (w1 > w2) {
      const diff = w1 - w2;
      const x = Math.round(diff / 2);
      return { side: 'left', filter: `-l "crop=${w2}:ih:${x}:0"` };
    } else {
      const diff = w2 - w1;
      const x = Math.round(diff / 2);
      return { side: 'right', filter: `-r "crop=${w1}:ih:${x}:0"` };
    }
  }

  // Case 3: Both dimensions differ with different aspect ratios
  // e.g. 4K letterboxed (3840x2160) vs 1080p cropped (1920x802)
  if (ar1 < ar2) {
    // Video 1 is taller (has letterbox bars relative to Video 2) -> crop Video 1 vertically
    const targetH = Math.round(w1 / ar2);
    const evenTargetH = targetH % 2 === 0 ? targetH : targetH - 1;
    const y = Math.round((h1 - evenTargetH) / 2);
    return { side: 'left', filter: `-l "crop=iw:${evenTargetH}:0:${y}"` };
  } else {
    // Video 2 is taller (has letterbox bars relative to Video 1) -> crop Video 2 vertically
    const targetH = Math.round(w2 / ar1);
    const evenTargetH = targetH % 2 === 0 ? targetH : targetH - 1;
    const y = Math.round((h2 - evenTargetH) / 2);
    return { side: 'right', filter: `-r "crop=iw:${evenTargetH}:0:${y}"` };
  }
}

function buildCommandLine(isExecution = false) {
  let val = cmdPatternInput.value.trim() || DEFAULT_PATTERN;
  const exePath = exePathInput.value.trim();

  const f1 = file1 ? `"${isExecution ? file1.path : file1.name}"` : '"<video 1>"';
  const f2 = file2 ? `"${isExecution ? file2.path : file2.name}"` : '"<video 2>"';

  let cleanPattern = val
    .replace('"{exe}"', '{exe}').replace("'{exe}'", '{exe}')
    .replace('"{file1}"', '{file1}').replace("'{file1}'", '{file1}')
    .replace('"{file2}"', '{file2}').replace("'{file2}'", '{file2}')
    .replace('video-compare.exe', '{exe}');

  let cropArg = '';
  if (chkAutocrop && chkAutocrop.checked && file1 && file2 && file1.width && file1.height && file2.width && file2.height) {
    const crop = calculateCropFilter(file1.width, file1.height, file2.width, file2.height);
    if (crop) {
      cropArg = crop.filter;
    }
  }

  let patternWithCrop = cleanPattern;
  if (cropArg) {
    if (patternWithCrop.includes('{crop}')) {
      patternWithCrop = patternWithCrop.replace('{crop}', cropArg);
    } else {
      patternWithCrop = patternWithCrop.replace('{file1}', `${cropArg} {file1}`);
    }
  } else {
    patternWithCrop = patternWithCrop.replace('{crop}', '').replace(/\s+/g, ' ');
  }

  const exeTarget = exePath ? `"${exePath}"` : '"video-compare.exe"';

  return patternWithCrop
    .replace('{exe}', exeTarget)
    .replace('{file1}', f1)
    .replace('{file2}', f2);
}

function updateCmdPreview() {
  cmdPreview.value = buildCommandLine(false);
}

// Initialization & LocalStorage Persistence for both Executable Paths
document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('version-link').addEventListener('click', (e) => {
    e.preventDefault();
    window.api.openChangelog();
  });

  document.querySelectorAll('.download-link, .update-alert-badge').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      window.api.openExternal(link.href);
    });
  });

  document.getElementById('btn-copy-cmd').addEventListener('click', () => {
    navigator.clipboard.writeText(cmdPreview.value);
  });

  const storedExePath = localStorage.getItem('videoComparePath');
  if (storedExePath) {
    exePathInput.value = storedExePath;
  } else {
    const foundExePath = await window.api.checkExePath();
    if (foundExePath) {
      exePathInput.value = foundExePath;
      localStorage.setItem('videoComparePath', foundExePath);
    }
  }

  const storedMediainfoPath = localStorage.getItem('mediainfoPath');
  if (storedMediainfoPath) {
    mediainfoPathInput.value = storedMediainfoPath;
  } else {
    let foundMediainfoPath = null;
    if (exePathInput.value) {
      const folder = exePathInput.value.split(/[/\\]/).slice(0, -1).join('/');
      const testPath = folder + (window.api.platform === 'win32' ? '/MediaInfo.exe' : '/mediainfo');
      foundMediainfoPath = testPath;
    }
    if (foundMediainfoPath) {
      mediainfoPathInput.value = foundMediainfoPath;
      localStorage.setItem('mediainfoPath', foundMediainfoPath);
    }
  }

  const storedAutocrop = localStorage.getItem('autocropEnabled');
  if (storedAutocrop !== null) {
    chkAutocrop.checked = storedAutocrop === 'true';
  } else {
    chkAutocrop.checked = true;
  }

  const storedPattern = localStorage.getItem('customCmdPattern');
  if (storedPattern && storedPattern !== DEFAULT_PATTERN && storedPattern !== OLD_DEFAULT_PATTERN) {
    cmdPatternInput.value = storedPattern;
    cmdEditedLabel.classList.remove('hidden');
    btnResetCmd.classList.remove('hidden');
  } else {
    cmdPatternInput.value = DEFAULT_PATTERN;
    if (storedPattern === OLD_DEFAULT_PATTERN) {
      localStorage.setItem('customCmdPattern', DEFAULT_PATTERN);
    }
    cmdEditedLabel.classList.add('hidden');
    btnResetCmd.classList.add('hidden');
  }

  await verifyAndToggleStatusDots();
  fetchLatestGithubVersions();
  updateCmdPreview();
});

btnToggleSettings.addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
});

document.getElementById('status-vidcompare').addEventListener('click', () => {
  settingsPanel.classList.remove('hidden');
  const group = document.getElementById('group-vidcompare');
  if (group) group.classList.remove('hidden');
});
document.getElementById('status-mediainfo').addEventListener('click', () => {
  settingsPanel.classList.remove('hidden');
  const group = document.getElementById('group-mediainfo');
  if (group) group.classList.remove('hidden');
});

exePathInput.addEventListener('input', async () => {
  localStorage.setItem('videoComparePath', exePathInput.value.trim());
  await verifyAndToggleStatusDots();
  updateCmdPreview();
});

mediainfoPathInput.addEventListener('input', async () => {
  localStorage.setItem('mediainfoPath', mediainfoPathInput.value.trim());
  await verifyAndToggleStatusDots();
});

btnBrowseExe.addEventListener('click', async () => {
  const filePath = await window.api.selectExe();
  if (filePath) {
    exePathInput.value = filePath;
    localStorage.setItem('videoComparePath', filePath);
    await verifyAndToggleStatusDots();
    updateCmdPreview();
  }
});

btnBrowseMediainfo.addEventListener('click', async () => {
  const filePath = await window.api.selectExe();
  if (filePath) {
    mediainfoPathInput.value = filePath;
    localStorage.setItem('mediainfoPath', filePath);
    await verifyAndToggleStatusDots();
  }
});

chkAutocrop.addEventListener('change', () => {
  localStorage.setItem('autocropEnabled', chkAutocrop.checked ? 'true' : 'false');
  updateCmdPreview();
});

cmdPatternInput.addEventListener('input', () => {
  const val = cmdPatternInput.value.trim();
  localStorage.setItem('customCmdPattern', val);
  if (val !== DEFAULT_PATTERN) {
    cmdEditedLabel.classList.remove('hidden');
    btnResetCmd.classList.remove('hidden');
  } else {
    cmdEditedLabel.classList.add('hidden');
    btnResetCmd.classList.add('hidden');
  }
  updateCmdPreview();
});

btnResetCmd.addEventListener('click', () => {
  cmdPatternInput.value = DEFAULT_PATTERN;
  localStorage.setItem('customCmdPattern', DEFAULT_PATTERN);
  cmdEditedLabel.classList.add('hidden');
  btnResetCmd.classList.add('hidden');
  updateCmdPreview();
});

function formatDuration(seconds, fpsStr) {
  if (!seconds || isNaN(seconds)) return 'N/A';
  const fullSeconds = Math.floor(seconds);
  const fractionalSeconds = seconds - fullSeconds;

  let fps = 25;
  if (fpsStr) {
    const cleanFps = fpsStr.replace(/[^0-9./]/g, '');
    const parts = cleanFps.split('/');
    if (parts.length === 2 && parseFloat(parts[1]) > 0) {
      fps = parseFloat(parts[0]) / parseFloat(parts[1]);
    } else if (!isNaN(parseFloat(cleanFps))) {
      fps = parseFloat(cleanFps);
    }
  }

  const h = Math.floor(fullSeconds / 3600);
  const m = Math.floor((fullSeconds % 3600) / 60);
  const s = fullSeconds % 60;
  const ff = Math.round(fractionalSeconds * fps);

  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}:${ff.toString().padStart(2, '0')}`;
}

function formatDurationSummary(seconds) {
  if (!seconds || isNaN(seconds) || seconds <= 0) return '';
  const totalSeconds = Math.round(seconds);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;

  if (h > 0) {
    const mStr = m > 0 ? (m < 10 ? `0${m}m` : `${m}m`) : (s > 0 ? '00m' : '');
    const sStr = s > 0 ? (s < 10 ? `0${s}s` : `${s}s`) : '';
    return `${h}h${mStr}${sStr}`;
  }
  if (m > 0) {
    const sStr = s > 0 ? (s < 10 ? `0${s}s` : `${s}s`) : '';
    return `${m}m${sStr}`;
  }
  return `${s}s`;
}

function formatSize(bytes) {
  if (!bytes || isNaN(bytes)) return '0 MB';
  return `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bytes / (1024 * 1024))} MB`;
}

function formatBitrateSummary(bps) {
  if (!bps || isNaN(bps) || bps <= 0) return '';
  if (bps >= 1000000) {
    const mbps = bps / 1000000;
    return `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(mbps)} Mbps`;
  }
  const kbps = Math.round(bps / 1000);
  return `${new Intl.NumberFormat('en-US').format(kbps)} kbps`;
}

function formatNumber(num) {
  return new Intl.NumberFormat('en-US').format(num);
}

function parseMetadata(metadata, isDeep = false) {
  if (!metadata || !metadata.media || !metadata.media.track) {
    return {
      video: 'No data',
      audio: 'No data',
      extra: 'None',
      fileSize: '0 MB',
      fileSizeText: '0 MB',
      durationStr: '',
      sumText: '',
      deepScanNeeded: false,
      width: 0,
      height: 0
    };
  }
  
  const tracks = metadata.media.track;
  const general = tracks.find(t => t['@type'] === 'General') || {};
  let totalDuration = parseFloat(general.Duration || 0);
  const totalFileSize = parseInt(general.FileSize || 0);
  let overallBitRate = parseInt(general.OverallBitRate || general.BitRate || 0, 10);
  
  const videoTracks = tracks.filter(t => t['@type'] === 'Video');
  const audioTracks = tracks.filter(t => t['@type'] === 'Audio');
  const subTracks = tracks.filter(t => t['@type'] === 'Text');

  if (!totalDuration || totalDuration === 0) {
    const vTrack = videoTracks.find(t => t.Duration);
    if (vTrack) {
      totalDuration = parseFloat(vTrack.Duration || 0);
    } else {
      const aTrack = audioTracks.find(t => t.Duration);
      if (aTrack) totalDuration = parseFloat(aTrack.Duration || 0);
    }
  }

  if (!overallBitRate && totalFileSize > 0 && totalDuration > 0) {
    overallBitRate = Math.round((totalFileSize * 8) / totalDuration);
  }

  const durationStr = formatDurationSummary(totalDuration);
  const baseSize = formatSize(totalFileSize);
  const bitrateStr = formatBitrateSummary(overallBitRate);
  const fileSizeText = bitrateStr ? `${baseSize} (${bitrateStr})` : baseSize;
  
  let videoText = 'None';
  let calculatedSum = 0;
  let deepScanNeeded = false;
  
  const spinnerHtml = `<span class="spinner" title="MediaInfo did not find stream size. Reading entire file in background..."></span>`;

  function getPct(size) {
    if (!totalFileSize || !size) return '';
    const pct = (size / totalFileSize) * 100;
    return ` (${pct.toFixed(1)}%)`;
  }

  let videoWidth = 0;
  let videoHeight = 0;

  if (videoTracks.length > 0) {
    const t0 = videoTracks[0];
    videoWidth = parseInt(t0.Width || t0.Sampled_Width || t0.Stored_Width || 0, 10);
    videoHeight = parseInt(t0.Height || t0.Sampled_Height || t0.Stored_Height || 0, 10);

    let videoSizes = 0;
    const details = videoTracks.map(t => {
      const dur = parseFloat(t.Duration || totalDuration);
      const br = parseInt(t.BitRate || 0);
      const size = parseInt(t.StreamSize || 0) || (br > 0 ? (br * dur) / 8 : 0);
      videoSizes += size;
      
      const depth = t.BitDepth ? `${t.BitDepth}-bit` : '8-bit';
      const fpsStr = t.FrameRate || '25';
      
      let hdr = '';
      const keys = Object.keys(t);
      const hdrCompKey = keys.find(k => k.toLowerCase() === 'hdr_format_compatibility');
      const commercialHdrKey = keys.find(k => k.toLowerCase() === 'hdr_format_commercial');
      const normalHdrKey = keys.find(k => k.toLowerCase() === 'hdr_format');
      const genericHdrKey = keys.find(k => k.toLowerCase() === 'hdr');
      
      const primaryHdr = hdrCompKey || commercialHdrKey || normalHdrKey || genericHdrKey;
      if (primaryHdr && typeof t[primaryHdr] === 'string' && t[primaryHdr].length > 0) {
        hdr = `, ${t[primaryHdr].split('/')[0].trim()}`;
      }
      
      const brText = br > 0 ? `, ${formatNumber(Math.round(br / 1000))} kbps` : '';
      const infoStr = `${(t.Format || 'Unknown').toUpperCase()}, ${formatDuration(dur, fpsStr)}, ${depth}, ${t.Width}x${t.Height}${hdr}${brText}, ${fpsStr} fps`;
      
      let sizeStr = '';
      if (t.StreamSize_String) {
        sizeStr = t.StreamSize_String;
      } else if (size > 0) {
        sizeStr = formatSize(size) + getPct(size);
      } else if (!isDeep) {
        sizeStr = spinnerHtml;
        deepScanNeeded = true;
      } else {
        sizeStr = '0 MB';
      }
      
      return `<div class="meta-row"><span class="meta-left">${infoStr}</span><span class="meta-right">${sizeStr}</span></div>`;
    });
    
    calculatedSum += videoSizes;
    videoText = details.join('');
  }
  
  let audioText = 'None';
  if (audioTracks.length > 0) {
    let audioSizes = 0;
    const details = audioTracks.map((t, i) => {
      const dur = parseFloat(t.Duration || totalDuration);
      let br = parseInt(t.BitRate || 0);
      const size = parseInt(t.StreamSize || 0) || (br > 0 ? (br * dur) / 8 : 0);
      audioSizes += size;
      
      if (br === 0 && size > 0 && dur > 0) {
        br = Math.round((size * 8) / dur);
      }
      
      const brText = br > 0 ? `${formatNumber(Math.round(br / 1000))} kbit/s` : 'N/A';
      const format = t.Format_Commercial_IfAny || t.Format || 'Unknown';
      const channels = t.Channels ? `, ${t.Channels}ch` : '';
      const lang = t.Language ? `, ${t.Language.toUpperCase()}` : '';
      const infoStr = `Track ${i + 1}: ${format}, ${formatDuration(dur)}${channels}${lang}, ${brText}`;
      
      let sizeStr = '';
      if (t.StreamSize_String) {
        sizeStr = t.StreamSize_String;
      } else if (size > 0) {
        sizeStr = formatSize(size) + getPct(size);
      } else if (!isDeep) {
        sizeStr = spinnerHtml;
        deepScanNeeded = true;
      } else {
        sizeStr = '0 MB';
      }
      
      return `<div class="meta-row"><span class="meta-left">${infoStr}</span><span class="meta-right">${sizeStr}</span></div>`;
    });
    
    calculatedSum += audioSizes;
    audioText = details.join('');
  }
  
  let extraText = '';
  let miscSizes = 0;
  
  if (subTracks.length > 0) {
    const languages = subTracks.map(t => {
      return t.Language || t.language || 'Unknown';
    });
    const infoStr = `Subtitles: ${subTracks.length} track(s) [${languages.join(', ')}]`;
    extraText += `<div class="meta-row"><span class="meta-left">${infoStr}</span><span class="meta-right">&lt; 1 MB</span></div>`;
    miscSizes += subTracks.length * 50000; // Approx 50kb per sub track
  }

  const menuTrack = tracks.find(t => t['@type'] === 'Menu');
  if (menuTrack && menuTrack.extra) {
    const chapterCount = Object.keys(menuTrack.extra).length;
    if (chapterCount > 0) {
      const infoStr = `Chapters: ${chapterCount}`;
      extraText += `<div class="meta-row"><span class="meta-left">${infoStr}</span><span class="meta-right">N/A</span></div>`;
    }
  }

  const otherTracks = tracks.filter(t => t['@type'] !== 'General' && t['@type'] !== 'Video' && t['@type'] !== 'Audio' && t['@type'] !== 'Text' && t['@type'] !== 'Menu');
  if (otherTracks.length > 0) {
    otherTracks.forEach(t => {
      const size = parseInt(t.StreamSize || 0);
      miscSizes += size;
      const infoStr = `${t['@type'] || 'Other'} tracks (${t.Format || 'Unknown'})`;
      extraText += `<div class="meta-row"><span class="meta-left">${infoStr}</span><span class="meta-right">${formatSize(size)}${getPct(size)}</span></div>`;
    });
  }
  
  calculatedSum += miscSizes;

  if (extraText === '') {
    extraText = '<div class="meta-row"><span class="meta-left">None</span><span class="meta-right">0 MB</span></div>';
  }

  let sumText = '';
  if (deepScanNeeded) {
    sumText = `SUM: <span class="spinner" title="Waiting for deep scan to calculate total size..."></span> (Actual: ${formatSize(totalFileSize)})`;
  } else {
    sumText = `SUM: ${formatSize(calculatedSum)} (Actual: ${formatSize(totalFileSize)})`;
  }
  
  return {
    video: videoText,
    audio: audioText,
    extra: extraText,
    fileSize: baseSize,
    fileSizeText: fileSizeText,
    durationStr: durationStr,
    sumText: sumText,
    deepScanNeeded: deepScanNeeded,
    width: videoWidth,
    height: videoHeight
  };
}

async function loadMetadata(file, metaVideo, metaAudio, metaExtra, fileSizeElement, metaSum, nameElement) {
  metaVideo.textContent = 'Loading...';
  metaAudio.textContent = 'Loading...';
  metaExtra.textContent = 'Loading...';
  metaSum.textContent = '';
  
  const mediainfoPath = mediainfoPathInput.value.trim();
  const metadata = await window.api.getMediainfo(file.path, mediainfoPath);
  
  const info = parseMetadata(metadata, false);
  file.width = info.width || 0;
  file.height = info.height || 0;
  file.durationStr = info.durationStr || '';
  file.fileSizeText = info.fileSizeText || info.fileSize;

  metaVideo.innerHTML = info.video;
  metaAudio.innerHTML = info.audio;
  metaExtra.innerHTML = info.extra;
  fileSizeElement.textContent = file.fileSizeText;
  fileSizeElement.title = file.fileSizeText;
  if (nameElement) {
    nameElement.textContent = file.durationStr ? `${file.name} (${file.durationStr})` : file.name;
    nameElement.title = nameElement.textContent;
  }
  metaSum.innerHTML = info.sumText;
  
  updateCmdPreview();

  if (info.deepScanNeeded) {
    window.api.getMediainfo(file.path, mediainfoPath, true).then(deepMetadata => {
      const deepInfo = parseMetadata(deepMetadata, true);
      if (deepInfo.width && deepInfo.height) {
        file.width = deepInfo.width;
        file.height = deepInfo.height;
      }
      if (deepInfo.durationStr) {
        file.durationStr = deepInfo.durationStr;
        if (nameElement) {
          nameElement.textContent = `${file.name} (${file.durationStr})`;
          nameElement.title = nameElement.textContent;
        }
      }
      if (deepInfo.fileSizeText) {
        file.fileSizeText = deepInfo.fileSizeText;
        fileSizeElement.textContent = file.fileSizeText;
        fileSizeElement.title = file.fileSizeText;
      }
      metaVideo.innerHTML = deepInfo.video;
      metaAudio.innerHTML = deepInfo.audio;
      metaExtra.innerHTML = deepInfo.extra;
      metaSum.innerHTML = deepInfo.sumText;
      updateCmdPreview();
    });
  }
}

// Global Drag/Drop intercept
['dragenter', 'dragover'].forEach(eventName => {
  document.addEventListener(eventName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.target.closest('#dropzone-1')) dropzone1.classList.add('dragging');
    if (e.target.closest('#dropzone-2')) dropzone2.classList.add('dragging');
  }, false);
});

['dragleave', 'drop'].forEach(eventName => {
  document.addEventListener(eventName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone1.classList.remove('dragging');
    dropzone2.classList.remove('dragging');
  }, false);
});

document.addEventListener('drop', async (e) => {
  e.preventDefault();
  e.stopPropagation();
  
  const files = Array.from(e.dataTransfer.files);
  if (files.length === 0) return;

  if (files.length > 2) {
    alert('Refused: Please select a maximum of 2 files.');
    return;
  }

  const blacklist = ['exe', 'bat', 'cmd', 'com', 'msi', 'py', 'vbs', 'ps1', 'js', 'sh', 'bin', 'dll', 'sys', 'vbx'];
  const validFiles = files.filter(f => {
    const ext = f.name.split('.').pop().toLowerCase();
    return !blacklist.includes(ext);
  });

  if (validFiles.length === 0) {
    alert('Refused: Executable and script files are not supported.');
    return;
  }

  if (validFiles.length === 2) {
    const p1 = window.api.getPathForFile(validFiles[0]) || validFiles[0].path;
    file1 = { path: p1, name: p1 ? p1.split(/[/\\]/).pop() : validFiles[0].name };
    loadMetadata(file1, metaVideo1, metaAudio1, metaExtra1, size1, metaSum1, name1);
    
    const p2 = window.api.getPathForFile(validFiles[1]) || validFiles[1].path;
    file2 = { path: p2, name: p2 ? p2.split(/[/\\]/).pop() : validFiles[1].name };
    loadMetadata(file2, metaVideo2, metaAudio2, metaExtra2, size2, metaSum2, name2);
    
    updateUI();
  } else if (validFiles.length === 1) {
    const p = window.api.getPathForFile(validFiles[0]) || validFiles[0].path;
    const fileObj = { path: p, name: p ? p.split(/[/\\]/).pop() : validFiles[0].name };
    
    const overDropzone2 = e.target.closest('#dropzone-2');
    if (overDropzone2) {
      file2 = fileObj;
      loadMetadata(file2, metaVideo2, metaAudio2, metaExtra2, size2, metaSum2, name2);
    } else {
      file1 = fileObj;
      loadMetadata(file1, metaVideo1, metaAudio1, metaExtra1, size1, metaSum1, name1);
    }
    updateUI();
  }
});

function setupDropzone(zone, index, onFileSelected) {
  zone.addEventListener('click', async () => {
    const filePath = await window.api.selectFile();
    if (filePath) {
      onFileSelected({
        path: filePath,
        name: filePath.split(/[/\\]/).pop()
      });
    }
  });
}

function updateUI() {
  if (file1) {
    content1.style.display = 'none';
    details1.classList.add('active');
    name1.textContent = file1.durationStr ? `${file1.name} (${file1.durationStr})` : file1.name;
    name1.title = name1.textContent;
    size1.textContent = file1.fileSizeText || '';
    size1.title = size1.textContent;
    path1.textContent = file1.path;
    path1.title = file1.path;
  } else {
    content1.style.display = 'flex';
    details1.classList.remove('active');
    size1.textContent = '';
  }

  if (file2) {
    content2.style.display = 'none';
    details2.classList.add('active');
    name2.textContent = file2.durationStr ? `${file2.name} (${file2.durationStr})` : file2.name;
    name2.title = name2.textContent;
    size2.textContent = file2.fileSizeText || '';
    size2.title = size2.textContent;
    path2.textContent = file2.path;
    path2.title = file2.path;
  } else {
    content2.style.display = 'flex';
    details2.classList.remove('active');
    size2.textContent = '';
  }

  if (file1 && file2) {
    btnCompare.classList.add('ready');
    btnCompare.scrollIntoView({ behavior: 'smooth' });
  } else {
    btnCompare.classList.remove('ready');
  }
  
  updateCmdPreview();
}

setupDropzone(dropzone1, 1, (file) => {
  file1 = file;
  updateUI();
  loadMetadata(file1, metaVideo1, metaAudio1, metaExtra1, size1, metaSum1, name1);
});

setupDropzone(dropzone2, 2, (file) => {
  file2 = file;
  updateUI();
  loadMetadata(file2, metaVideo2, metaAudio2, metaExtra2, size2, metaSum2, name2);
});

btnCompare.addEventListener('click', () => {
  if (file1 && file2) {
    const cmdStr = buildCommandLine(true);
    window.api.compareVideos(cmdStr);
  }
});

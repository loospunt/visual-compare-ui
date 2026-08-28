const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, dialog } = require('electron');

// Ensure we catch any extremely early crash
let logPath;
try {
  logPath = path.join(app.getPath('userData'), 'guivid-compare.log');
} catch (e) {
  logPath = path.join(process.env.TEMP || '/tmp', 'guivid-compare-error.log');
}

function log(message) {
  try {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] ${message}\n`;
    fs.appendFileSync(logPath, logMessage);
  } catch (e) {
    console.error('Failed to write log', e);
  }
}

log('--- App Session Started ---');
log(`Platform: ${process.platform}, Architecture: ${process.arch}`);
log(`Node version: ${process.versions.node}`);
log(`Electron version: ${process.versions.electron}`);
log(`userData path: ${app.getPath('userData')}`);

process.on('uncaughtException', (error) => {
  const errStr = error && error.stack ? error.stack : String(error);
  log(`Uncaught Exception:\n${errStr}`);
  try {
    dialog.showErrorBox('Uncaught Exception', errStr);
  } catch (e) {
    log(`Failed to show error box: ${e}`);
  }
});

process.on('unhandledRejection', (reason) => {
  const reasonStr = reason && reason.stack ? reason.stack : String(reason);
  log(`Unhandled Rejection:\n${reasonStr}`);
  try {
    dialog.showErrorBox('Unhandled Rejection', reasonStr);
  } catch (e) {
    log(`Failed to show error box: ${e}`);
  }
});

function createWindow() {
  log('Creating browser window...');
  try {
    const win = new BrowserWindow({
      width: 1412,
      height: 1075,
      resizable: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      },
      autoHideMenuBar: true,
      title: "guivid-compare"
    });

    win.loadFile('index.html');
    log('Browser window loaded index.html successfully.');
  } catch (err) {
    log(`Failed to create browser window: ${err.stack || err}`);
    throw err;
  }
}

app.whenReady().then(() => {
  log('App ready triggered.');
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      log('App reactivate triggered, creating window.');
      createWindow();
    }
  });
}).catch((err) => {
  log(`Error in app.whenReady: ${err.stack || err}`);
  dialog.showErrorBox('Initialization Error', err.stack || err.message || String(err));
});

app.on('window-all-closed', () => {
  log('All windows closed.');
  if (process.platform !== 'darwin') {
    log('Quitting application.');
    app.quit();
  }
});

// IPC Handlers

ipcMain.handle('open-changelog', async () => {
  log('IPC open-changelog received.');
  try {
    const { shell } = require('electron');
    const clPath = path.join(__dirname, 'CHANGELOG.md');
    log(`Opening changelog path: ${clPath}`);
    await shell.openPath(clPath);
    return true;
  } catch (err) {
    log(`Error in IPC open-changelog: ${err.stack || err}`);
    return false;
  }
});

ipcMain.handle('log-from-renderer', async (event, message) => {
  log(`[RENDERER] ${message}`);
  return true;
});

ipcMain.handle('open-external', async (event, url) => {
  const { shell } = require('electron');
  log(`Opening external URL: ${url}`);
  await shell.openExternal(url);
  return true;
});

ipcMain.handle('select-file', async () => {
  log('IPC select-file received.');
  try {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        { name: 'Videos', extensions: ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'webm', 'flv', 'm4v'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled) {
      log('File selection canceled by user.');
      return null;
    }
    log(`File selected: ${result.filePaths[0]}`);
    return result.filePaths[0];
  } catch (err) {
    log(`Error in IPC select-file: ${err.stack || err}`);
    throw err;
  }
});

ipcMain.handle('select-exe', async () => {
  log('IPC select-exe received.');
  try {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        { name: 'Executables', extensions: ['exe', 'bat', 'cmd', 'com'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled) {
      log('Executable selection canceled by user.');
      return null;
    }
    log(`Executable selected: ${result.filePaths[0]}`);
    return result.filePaths[0];
  } catch (err) {
    log(`Error in IPC select-exe: ${err.stack || err}`);
    throw err;
  }
});

ipcMain.handle('check-exe-path', async () => {
  log('IPC check-exe-path received.');
  try {
    const { execSync } = require('child_process');
    const cmd = process.platform === 'win32' ? 'where video-compare.exe' : 'which video-compare';
    log(`Running command to locate executable: ${cmd}`);
    const result = execSync(cmd).toString().trim();
    log(`Executable found at OS path: ${result}`);
    return result;
  } catch (err) {
    log(`Executable not found in OS path: ${err.message}`);
    return null;
  }
});

ipcMain.handle('verify-path', async (event, filePath, type) => {
  log(`IPC verify-path received for: ${filePath} (type: ${type})`);
  return new Promise((resolve) => {
    const fs = require('fs');
    const { exec } = require('child_process');
    if (!filePath) return resolve({ valid: false, version: null });
    const cleaned = filePath.replace(/^"|"$/g, '');
    if (!fs.existsSync(cleaned)) return resolve({ valid: false, version: null });
    
    if (!type) return resolve({ valid: true, version: null });

    let cmd = `"${cleaned}" --help`;
    if (type === 'mediainfo') {
      cmd = `"${cleaned}" --Version`;
    }
    
    log(`Running validation/version command: ${cmd}`);
    exec(cmd, (error, stdout, stderr) => {
      const out = stdout ? stdout.toString() : '';
      const err = stderr ? stderr.toString() : '';
      const combined = `${out}\n${err}`;
      log(`Validation output for ${type}:\n${combined}`);
      
      let version = null;
      let valid = false;

      if (type === 'vidcompare') {
        const match = combined.match(/video-compare\s+(?:version\s+|v)?([0-9a-zA-Z._-]+)/i);
        if (match) {
          version = match[1];
        }
        if (combined.includes('video-compare') || combined.includes('Jon Frydensbjerg') || !!version) {
          valid = true;
        }
      } else if (type === 'mediainfo') {
        const match = combined.match(/MediaInfo(?:Lib)?\s*(?:Command line,?\s*)?(?:MediaInfoLib\s*)?-\s*v?([0-9.]+)/i) ||
                      combined.match(/MediaInfo\s+(?:Command line,\s+)?v?([0-9.]+)/i) ||
                      combined.match(/v?([0-9]{2}\.[0-9]{2}(?:\.[0-9]+)?)/i);
        if (match) {
          version = match[1];
        }
        if (combined.includes('MediaInfo') || !!version) {
          valid = true;
        }
      }
      
      log(`Result for ${type}: valid=${valid}, version=${version}`);
      resolve({ valid, version });
    });
  });
});

ipcMain.handle('get-latest-github-version', async (event, repo) => {
  log(`IPC get-latest-github-version received for: ${repo}`);
  try {
    const url = `https://api.github.com/repos/${repo}/releases/latest`;
    log(`Fetching GitHub release from: ${url}`);
    
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'guivid-compare',
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (response.ok) {
      const data = await response.json();
      let version = data.tag_name || data.name || '';
      version = version.replace(/^v/i, '').trim();
      log(`Fetched latest release for ${repo}: ${version}`);
      return { success: true, version, url: data.html_url || `https://github.com/${repo}/releases` };
    }

    const tagsUrl = `https://api.github.com/repos/${repo}/tags`;
    log(`Fetching tags fallback from: ${tagsUrl}`);
    const tagsResponse = await fetch(tagsUrl, {
      headers: {
        'User-Agent': 'guivid-compare',
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (tagsResponse.ok) {
      const tags = await tagsResponse.json();
      if (Array.isArray(tags) && tags.length > 0) {
        let version = tags[0].name || '';
        version = version.replace(/^v/i, '').trim();
        log(`Fetched latest tag for ${repo}: ${version}`);
        return { success: true, version, url: `https://github.com/${repo}/releases` };
      }
    }

    log(`Failed to fetch release/tag for ${repo}: status ${response.status}`);
    return { success: false, error: `Status ${response.status}` };
  } catch (err) {
    log(`Error fetching GitHub version for ${repo}: ${err.message}`);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('get-mediainfo', async (event, filePath, mediainfoPath, deep = false) => {
  log(`IPC get-mediainfo received for: ${filePath} (deep: ${deep})`);
  return new Promise((resolve, reject) => {
    const { exec } = require('child_process');
    let exe = mediainfoPath || (process.platform === 'win32' ? 'MediaInfo.exe' : 'mediainfo');
    if (exe.includes(' ') && !exe.startsWith('"')) {
      exe = `"${exe}"`;
    }
    
    let cmd = `${exe} --Output=JSON "${filePath}"`;
    if (deep) {
      cmd = `${exe} --ParseSpeed=1 --Full --Output=JSON "${filePath}"`;
    }
    
    log(`Running mediainfo command: ${cmd}`);
    
    exec(cmd, (error, stdout, stderr) => {
      if (error) {
        log(`Error in get-mediainfo: ${error.message}`);
        resolve(null);
        return;
      }
      log(`mediainfo executed successfully.`);
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        log(`Failed to parse JSON: ${e.message}`);
        resolve(null);
      }
    });
  });
});

ipcMain.handle('compare-videos', async (event, cmdStr) => {
  log(`IPC compare-videos received:\nCommand: ${cmdStr}`);
  try {
    const { exec } = require('child_process');
    log(`Executing command string: ${cmdStr}`);
    
    const cp = exec(cmdStr);
    
    cp.stdout.on('data', (data) => {
      log(`[STDOUT] ${data}`);
    });
    
    cp.stderr.on('data', (data) => {
      log(`[STDERR] ${data}`);
    });
    
    cp.on('close', (code) => {
      log(`Process exited with code ${code}`);
    });

    log('Process started successfully.');
    return true;
  } catch (err) {
    log(`Error in IPC compare-videos: ${err.stack || err}`);
    throw err;
  }
});

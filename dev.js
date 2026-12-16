const path = require('node:path');
const { spawn } = require('node:child_process');

const node = process.execPath;
const apiFile = path.join(__dirname, 'server.js');
const expoCli = path.join(__dirname, 'node_modules', 'expo', 'bin', 'cli');
const api = spawn(node, [apiFile], { stdio: 'inherit', env: process.env });
const expo = spawn(node, [expoCli, 'start', ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
let stopping = false;

function stopChildren() {
  if (stopping) return;
  stopping = true;
  if (api.exitCode === null) api.kill();
  if (expo.exitCode === null) expo.kill();
}

process.on('SIGINT', stopChildren);
process.on('SIGTERM', stopChildren);
api.on('error', (error) => { console.error('Yerel veri sunucusu başlatılamadı:', error.message); stopChildren(); });
expo.on('error', (error) => { console.error('Expo başlatılamadı:', error.message); stopChildren(); });
expo.on('exit', (code) => {
  if (!stopping) {
    stopping = true;
    if (api.exitCode === null) api.kill();
  }
  process.exitCode = code || 0;
});
api.on('exit', (code) => {
  if (code && !stopping && expo.exitCode === null) {
    console.error('Yerel veri sunucusu durdu; Expo da kapatılıyor.');
    stopping = true;
    expo.kill();
    process.exitCode = code;
  }
});

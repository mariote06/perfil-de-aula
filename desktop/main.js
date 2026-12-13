// PlayRide Professor: a app do professor instalada no PC.
// Abre o mesmo site de sempre (playride-coach.web.app): as atualizações chegam quando publicas no GitHub, sem reinstalar.
// Depois da 1.ª abertura funciona sem internet (o service worker do site guarda tudo, como no Chrome).
// O que a app acrescenta: a análise de áudio em Rust (native/), fora da janela, para o Estúdio não prender.
'use strict';
const { app, BrowserWindow, ipcMain, session, shell, Menu, powerSaveBlocker } = require('electron');
const path = require('path');

const SITE = process.env.PLAYRIDE_URL || 'https://playride-coach.web.app/';
const ORIGEM = new URL(SITE).origin;
const daApp = u=>{ try{ return new URL(u).origin === ORIGEM; }catch(e){ return false; } };

// módulo nativo (Rust). Se faltar, a app funciona na mesma: o site faz as contas como no browser.
let nativo = null;
try{
  const plat = { win32: 'win32-x64-msvc', darwin: process.arch === 'arm64' ? 'darwin-arm64' : 'darwin-x64', linux: 'linux-x64-gnu' }[process.platform];
  const cand = [path.join(__dirname, 'native', 'playride-nativo.' + plat + '.node'), path.join(__dirname, 'native', 'playride-nativo.node')]
    .map(p=> p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep));
  for(const c of cand){ try{ nativo = require(c); break; }catch(e){} }
}catch(e){}

app.setName('PlayRide Professor');
if(!app.requestSingleInstanceLock()) app.quit();

let janela = null, escolhaBt = null, btCb = null;

function cria(){
  janela = new BrowserWindow({
    width: 1600, height: 950, minWidth: 1100, minHeight: 700, backgroundColor: '#0b0e13', show: false, title: 'PlayRide Professor',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false }
  });
  janela.once('ready-to-show', ()=>{ janela.maximize(); janela.show(); });
  janela.loadURL(SITE);
  // sem internet e sem cópia guardada (1.ª abertura): explica em vez de mostrar uma página em branco
  janela.webContents.on('did-fail-load', (e, cod, desc, url, principal)=>{
    if(!principal || cod === -3) return;
    janela.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<body style="background:#0b0e13;color:#e8ecf2;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0"><div style="max-width:520px;text-align:center"><h2>Sem ligação ao PlayRide</h2><p>Na primeira vez a app precisa de internet para descarregar o PlayRide. Depois disso abre sem internet.</p><button onclick="location.href=\'' + SITE + '\'" style="font:600 16px system-ui;padding:10px 18px;border-radius:10px;border:0;background:#FF8A1F;color:#111;cursor:pointer">Tentar outra vez</button></div></body>'));
  });
  // links para fora (Spotify, Google Drive…) abrem no browser do PC; o resto fica na app
  janela.webContents.setWindowOpenHandler(({ url })=>{
    if(daApp(url) || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    if(/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // 🟢 entrar no Spotify (e no Google/Apple/Facebook a partir do login do Spotify) tem de acontecer dentro da app: no fim o Spotify volta ao PlayRide
  //    com o código e a ligação fica guardada na app. Se abrisse no browser do PC, a ligação ficava no Chrome e a app continuava "não ligada".
  const LOGIN = /^https:\/\/(accounts\.spotify\.com|challenge\.spotify\.com|www\.spotify\.com\/[a-z-]*\/?(login|signup|authorize)|accounts\.google\.com|appleid\.apple\.com|(www|m)\.facebook\.com)(\/|$)/;
  janela.webContents.on('will-navigate', (e, url)=>{ if(!daApp(url) && !url.startsWith('data:') && !LOGIN.test(url)){ e.preventDefault(); if(/^https?:/.test(url)) shell.openExternal(url); } });
  janela.webContents.on('will-redirect', (e, url)=>{ if(!daApp(url) && !LOGIN.test(url) && !/^https:\/\/[a-z0-9.-]*spotify\.com\//.test(url)){ e.preventDefault(); if(/^https?:/.test(url)) shell.openExternal(url); } });
  // 💡 com a app à vista o ecrã não se apaga (projetor na aula, Estúdio a preparar a aula); minimizada, o Windows volta a poder poupar energia
  let acordado = null; const acorda = on=>{ if(on && acordado == null) acordado = powerSaveBlocker.start('prevent-display-sleep'); else if(!on && acordado != null){ powerSaveBlocker.stop(acordado); acordado = null; } };
  janela.on('show', ()=> acorda(true)); janela.on('restore', ()=> acorda(true)); janela.on('minimize', ()=> acorda(false)); janela.on('hide', ()=> acorda(false)); acorda(true);
  // ⛶ F11 (ou Alt+Enter) alterna entre ecrã inteiro e janela: no Windows a app não tem menu, por isso a tecla é tratada aqui
  janela.webContents.on('before-input-event', (e, inp)=>{ if(inp.type !== 'keyDown') return; if(inp.key === 'F11' || (inp.alt && inp.key === 'Enter')){ e.preventDefault(); janela.setFullScreen(!janela.isFullScreen()); }
    else if(inp.key === 'F5' || ((inp.control || inp.meta) && !inp.shift && (inp.key === 'r' || inp.key === 'R'))){ e.preventDefault(); janela.webContents.reload(); } });   // F5 / Ctrl+R: recarregar
  // 🛟 se a página "morrer" (falta de memória, falha da placa gráfica…) a janela ficava preta: volta a abrir sozinha
  let quedas = []; janela.webContents.on('render-process-gone', (e, d)=>{ if(d && d.reason === 'clean-exit') return; const agora = Date.now(); quedas = quedas.filter(t=> agora - t < 60000); quedas.push(agora);
    if(quedas.length <= 3) setTimeout(()=>{ if(janela && !janela.isDestroyed()) janela.webContents.reload(); }, 800); });
  janela.on('unresponsive', ()=>{ /* a página está ocupada; o Windows mostra "a aplicação não responde" — não forçamos nada */ });
  janela.on('closed', ()=>{ acorda(false); janela = null; });

  // 📡 Bluetooth (Sala → identificar as bikes): o Chrome mostra uma lista; aqui mostramos a nossa
  janela.webContents.on('select-bluetooth-device', (ev, lista, cb)=>{
    ev.preventDefault(); btCb = cb;
    if(!escolhaBt){
      escolhaBt = new BrowserWindow({ parent: janela, modal: true, width: 420, height: 460, resizable: false, minimizable: false, maximizable: false, title: 'Escolher bike', backgroundColor: '#0f141b',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
      escolhaBt.setMenu(null); escolhaBt.loadFile(path.join(__dirname, 'escolha-bluetooth.html'));
      escolhaBt.on('closed', ()=>{ escolhaBt = null; if(btCb){ btCb(''); btCb = null; } });
    }
    const envia = ()=> escolhaBt && escolhaBt.webContents.send('bt:lista', lista.map(d=> ({ id: d.deviceId, nome: d.deviceName || '(sem nome)' })));
    if(escolhaBt.webContents.isLoading()) escolhaBt.webContents.once('did-finish-load', envia); else envia();
  });
}

ipcMain.on('bt:escolhe', (e, id)=>{ if(btCb){ btCb(id || ''); btCb = null; } if(escolhaBt) escolhaBt.close(); });

// ⛶ o site pede para alternar ecrã inteiro / janela (menu Ver do Estúdio)
ipcMain.handle('nativo:ecra', (e, quer)=>{ if(!janela || !daApp(e.senderFrame && e.senderFrame.url)) return null; const v = typeof quer === 'boolean' ? quer : !janela.isFullScreen(); janela.setFullScreen(v); return v; });
ipcMain.handle('nativo:ecraEsta', ()=> !!(janela && janela.isFullScreen()));

// ✏️ pergunta com caixa de texto (o window.prompt do site): janela pequena por cima; a página fica à espera da resposta
let pergunta = null;
ipcMain.on('nativo:pergunta', (ev, msg, def)=>{
  if(!daApp(ev.senderFrame && ev.senderFrame.url) || pergunta || !janela){ ev.returnValue = null; return; }
  const w = new BrowserWindow({ parent: janela, modal: true, width: 480, height: 230, resizable: false, minimizable: false, maximizable: false, title: 'PlayRide', backgroundColor: '#0f141b', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
  pergunta = { ev, msg: String(msg || ''), def: String(def || ''), w, feito: false };
  const fim = v=>{ if(!pergunta || pergunta.feito) return; pergunta.feito = true; pergunta.ev.returnValue = v; const ww = pergunta.w; pergunta = null; if(!ww.isDestroyed()) ww.close(); };
  pergunta.fim = fim;
  w.setMenu(null); w.once('ready-to-show', ()=> w.show()); w.on('closed', ()=> fim(null));
  w.loadFile(path.join(__dirname, 'pergunta.html'));
});
ipcMain.handle('pg:dados', e=> pergunta && e.sender === pergunta.w.webContents ? { msg: pergunta.msg, def: pergunta.def } : null);
ipcMain.on('pg:resposta', (e, v)=>{ if(pergunta && e.sender === pergunta.w.webContents) pergunta.fim(v == null ? null : String(v)); });

// 🌊 onda detalhada pelo Rust. Só a página do PlayRide pode pedir.
ipcMain.handle('nativo:onda', async (e, dados, ext)=>{
  if(!daApp(e.senderFrame && e.senderFrame.url)) throw new Error('origem não autorizada');
  if(!nativo) throw new Error('módulo nativo indisponível');
  const r = await nativo.onda(Buffer.from(dados), String(ext || ''), 500);
  return { pk: new Uint8Array(r.pk), gr: new Uint8Array(r.gr), fps: r.fps, dur: r.dur, sr: r.sr };
});
ipcMain.handle('nativo:info', ()=> ({ nativo: !!nativo, versao: nativo ? nativo.versao() : null, app: app.getVersion(), so: process.platform + '-' + process.arch }));

app.whenReady().then(()=>{
  const ses = session.defaultSession;
  // pastas de música (Estúdio), microfone, Bluetooth, ecrã inteiro e notificações: só para o PlayRide
  const OK = new Set(['screen-wake-lock', 'fileSystem', 'media', 'bluetooth', 'fullscreen', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'window-management', 'speaker-selection']);
  ses.setPermissionRequestHandler((wc, perm, cb, det)=>{ return cb(OK.has(perm) && daApp(det && det.requestingUrl || wc.getURL())); });
  ses.setPermissionCheckHandler((wc, perm, origem)=> OK.has(perm) && (daApp(origem) || (wc && daApp(wc.getURL()))));
  ses.setDevicePermissionHandler(det=> daApp(det.origin));
  ses.setBluetoothPairingHandler && ses.setBluetoothPairingHandler((det, cb)=> cb({ confirmed: true }));
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]) : null);
  cria();
  app.on('activate', ()=>{ if(!BrowserWindow.getAllWindows().length) cria(); });
});
app.on('second-instance', ()=>{ if(janela){ if(janela.isMinimized()) janela.restore(); janela.focus(); } });
app.on('window-all-closed', ()=>{ if(process.platform !== 'darwin') app.quit(); });

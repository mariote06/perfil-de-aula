// Ponte entre o site do PlayRide e a parte nativa: só expõe o que o Estúdio precisa.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('playrideNativo', {
  app: true,
  info: ()=> ipcRenderer.invoke('nativo:info'),
  // dados: ArrayBuffer do ficheiro de música; ext: 'mp3', 'wav'… → { pk, gr, fps, dur, sr }
  onda: (dados, ext)=> ipcRenderer.invoke('nativo:onda', dados, ext),
  // janela de escolha da bike (Bluetooth)
  btLista: fn=> ipcRenderer.on('bt:lista', (e, l)=> fn(l)),
  btEscolhe: id=> ipcRenderer.send('bt:escolhe', id),
  // ✏️ o Electron não tem window.prompt(): esta pergunta é síncrona como o prompt do Chrome (o site troca window.prompt por ela)
  pergunta: (msg, def)=> ipcRenderer.sendSync('nativo:pergunta', String(msg == null ? '' : msg), def == null ? '' : String(def)),
  // ⛶ ecrã inteiro da janela da app (sem argumento alterna); ecraEsta() diz se está em ecrã inteiro
  ecraInteiro: quer=> ipcRenderer.invoke('nativo:ecra', quer),
  ecraEsta: ()=> ipcRenderer.invoke('nativo:ecraEsta'),
  // usados só pela janela da pergunta (pergunta.html)
  pgDados: ()=> ipcRenderer.invoke('pg:dados'),
  pgResponde: v=> ipcRenderer.send('pg:resposta', v == null ? null : String(v))
});

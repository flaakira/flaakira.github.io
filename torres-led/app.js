import { SERVICO, PREFIXO } from './protocolo.js';
import { EFEITOS } from './efeitos.js';
import { Torre, dispositivoFalso } from './torre.js';
import { pintar, foraDoNome } from './previa.js';
import { iniciarCenas } from './cenas.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...filhos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...filhos);
  return n;
};
const demo = new URLSearchParams(location.search).has('demo');
// No computador as chaves não têm prefixo; no site, outros projetos dividem o mesmo armazenamento.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const caixa = (local ? '' : 'torres:') + (demo ? 'demo:' : ''); // a demonstração não mexe nos dados reais
const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(caixa + k)) ?? padrao; } catch { return padrao; } };
const gravar = (k, v) => localStorage.setItem(caixa + k, JSON.stringify(v));

const torres = new Map();
const escolhidas = new Set();
const nomesEfeito = new Map(EFEITOS.map(([id, , nome]) => [id, nome]));
let favoritos = ler('favoritos', []);
let cenas = null; // aba Cenas, iniciada no fim
let historico = ler('historico', null); // [{ nome, ultima }] das torres já conectadas

const alvo = () => [...torres.values()].filter((t) => escolhidas.has(t.id) && (t.status === 'conectada' || t.insistindo));
// O nome Bluetooth termina com o código da torre, por exemplo "MELK-OA21   6D".
const nomePadrao = (t) => 'Torre ' + t.nome.replace(PREFIXO, '').trim();
const rotulo = (t) => t.apelido || nomePadrao(t);

let relogioAviso;
function avisar(texto, ficar = false) {
  $('aviso').textContent = texto;
  $('aviso').hidden = !texto;
  clearTimeout(relogioAviso);
  if (texto && !ficar) relogioAviso = setTimeout(() => avisar(''), 9000);
}
function paraTodas(fn) {
  // Inclui as desconectadas: o pedido fica guardado e o alerta aparece.
  const lista = [...torres.values()].filter((t) => escolhidas.has(t.id));
  if (!lista.length) return avisar(torres.size ? 'Selecione uma torre clicando nela.' : 'Adicione uma torre primeiro.');
  lista.forEach(fn);
}

/* ---------- alertas de mudança não executada ---------- */
function alertasDe(t) {
  const n = rotulo(t), as = [];
  const reconectar = t.status === 'desconectada' && !t.insistindo ? [['Reconectar', () => parear(t)]] : [];
  const descartar = ['Descartar', () => t.descartar()];
  if (t.pendente && t.status === 'conectada') as.push([`${n} não respondeu: a última mudança pode não ter sido feita.`, [['Tentar de novo', () => t.tentarAgora()], descartar]]);
  else if (t.pendente) as.push([`${n}: a última mudança não foi feita por falta de conexão.` + (reconectar.length ? ' Reconecte para enviar.' : ' Vou enviar assim que ela voltar.'), [...reconectar, descartar]]);
  else if (t.vencido) as.push([`${n}: a mudança pedida às ${new Date(t.vencido.quando).toLocaleTimeString('pt-BR', { timeStyle: 'short' })} não foi feita por falta de conexão.`, [['Aplicar agora', () => t.aplicarVencido()], descartar]]);
  else if (t.atrasado) as.push([`${n} ainda não confirmou a última mudança. O sinal está fraco.`, []]);
  if (t.agendaFalhou) as.push([`${n}: os horários não foram gravados por falta de conexão.`, [...reconectar, ['Gravar de novo', () => gravarHorarios(t)], ['Descartar', () => { t.agendaFalhou = false; mostrarAlertas(); }]]]);
  return as;
}
let alertasAntes = '';
function mostrarAlertas() {
  const lista = [...torres.values()].flatMap(alertasDe);
  const agora = JSON.stringify(lista.map(([texto, botoes]) => [texto, botoes.map((b) => b[0])]));
  if (agora === alertasAntes) return; // não repete para leitores de tela
  alertasAntes = agora;
  $('alertas').replaceChildren(...lista.map(([texto, botoes]) =>
    el('div', { className: 'alerta' }, el('p', { textContent: texto }), ...botoes.map(([nome, onclick]) => el('button', { textContent: nome, onclick })))));
  document.title = lista.length ? '⚠ Torres' : 'Torres';
}

/* ---------- torres ---------- */
const situacao = (t) => {
  if (t.status !== 'conectada' && t.insistindo) return 'Sem sinal, reconectando…';
  if (t.status === 'conectando') return 'Conectando…';
  if (t.status !== 'conectada') {
    const ultima = historico.find((h) => h.nome === t.nome)?.ultima;
    return ultima ? 'Última conexão: ' + new Date(ultima).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Desconectada';
  }
  if (!t.estado.ligada) return 'Desligada';
  return t.estado.efeito === null ? `Cor fixa, ${t.estado.brilho}%` : nomesEfeito.get(t.estado.efeito);
};

// Efeito desenhado na torre: o que está sob o mouse na lista ou, se não houver, o que está em uso.
let previaId = null;
const previas = new Map(); // torre -> etapa de cena em prévia
const previaDe = (t) => (previaId !== null && escolhidas.has(t.id) ? { tipo: 'efeito', efeito: previaId } : previas.get(t));
const efeitoNaTela = (t) => {
  const p = previaDe(t);
  if (p) return p.tipo === 'efeito' ? p.efeito : null;
  return t.status === 'conectada' && t.estado.ligada ? t.estado.efeito : null;
};
function mostrarPrevia(id) {
  if (previaId === id) return;
  previaId = id;
  torres.forEach(desenharTorre);
  animar();
}

function desenharTorre(t) {
  const { raiz, escolher, info, acao, marca, esquecer } = t.ui;
  marca.textContent = rotulo(t);
  const fora = t.status !== 'conectada', p = previaDe(t);
  raiz.className = 'torre' + (escolhidas.has(t.id) ? ' escolhida' : '') + (fora && !p ? ' fora' : '')
    + ((p ? p.tipo !== 'apagada' : t.estado.ligada) ? '' : ' apagada');
  raiz.style.setProperty('--c', `rgb(${(p?.cor ?? t.estado.cor).join()})`);
  raiz.style.setProperty('--o', 0.35 + 0.65 * (p?.brilho ?? t.estado.brilho) / 100);
  escolher.setAttribute('aria-pressed', escolhidas.has(t.id));
  const visto = efeitoNaTela(t);
  t.ui.tela.hidden = visto === null;
  if (visto === null) t.ui.luz.style.removeProperty('--c');
  info.textContent = !p ? situacao(t) : 'Prévia: ' + (p.tipo === 'efeito' ? nomesEfeito.get(p.efeito) : p.tipo === 'cor' ? 'cor fixa' : 'apagada');
  acao.textContent = fora ? 'Reconectar' : t.estado.ligada ? 'Desligar' : 'Ligar';
  acao.disabled = t.status === 'conectando';
  acao.classList.toggle('forte', fora);
  esquecer.hidden = t.status !== 'desconectada';
}

async function conectar(t) {
  // A primeira conexão às vezes cai; tenta três vezes antes de avisar.
  for (let i = 1; i <= 3; i++) {
    try { await t.conectar(); if (t.status === 'conectada') lembrar(t); return; } catch (e) { console.warn(rotulo(t), i, e); }
    if (!torres.has(t.id)) return;
    if (i < 3) await new Promise((r) => setTimeout(r, 1000));
  }
  t.insistir();
  avisar(`Ainda não consegui conectar à ${rotulo(t)}; vou continuar tentando. Veja se ela está na tomada e se o app não está aberto em outra aba ou celular. Se não voltar, use “Adicionar torre” e escolha-a de novo.`, true);
}

/* Histórico: guarda as torres já conectadas para mostrar o botão Reconectar ao abrir. */
function lembrar(t) {
  historico = [...historico.filter((h) => h.nome !== t.nome), { nome: t.nome, ultima: Date.now() }];
  gravar('historico', historico);
}
function esquecerTorre(t) {
  cenas.soltar([t]);
  t.desconectar();
  historico = historico.filter((h) => h.nome !== t.nome);
  gravar('historico', historico);
  torres.delete(t.id); escolhidas.delete(t.id);
  t.ui.raiz.remove();
  if (!torres.size) mostrarVazio();
  listarAgendas();
  mostrarAlertas();
  cenas.redesenhar();
}
const mostrarVazio = () => $('sala').replaceChildren(el('p', { textContent: 'Clique em “Adicionar torre” e escolha uma MELK-OA21. Repita para a segunda. Depois disso, elas ficam guardadas aqui.' }));

function pedirDispositivo(filtro) {
  if (demo) return Promise.resolve(dispositivoFalso(filtro.name ?? 'MELK-OA21   XX', window.registro));
  return navigator.bluetooth.requestDevice({ filters: [filtro], optionalServices: [SERVICO] });
}
// Torres que o Chrome já autorizou para esta página. Só existe com a opção descrita em #dica.
async function autorizadas() {
  const achadas = new Map();
  try {
    for (const d of await navigator.bluetooth?.getDevices?.() ?? []) {
      const t = torres.get(d.name?.replace(/\s+/g, ' ').trim());
      if (t) achadas.set(t, d);
    }
  } catch (e) { console.warn(e); }
  return achadas;
}
// Sem t, abre a lista de torres; com t, usa a já autorizada ou, sem ela, o Chrome mostra só aquela.
async function parear(t) {
  if (t && !t.dispositivo && !demo) {
    const d = (await autorizadas()).get(t);
    if (d) t.vincular(d, true);
  }
  if (t?.dispositivo) { await conectar(t); return sincronizar(); }
  try {
    const d = await pedirDispositivo(t ? { name: t.nome } : { namePrefix: PREFIXO });
    avisar('');
    const alvoNovo = incluir(d.name);
    alvoNovo.vincular(d);
    await conectar(alvoNovo);
    sincronizar();
  } catch (e) {
    if (e.name !== 'NotFoundError') avisar('O Bluetooth não respondeu: ' + e.message, true);
  }
}

function editarNome(t, botao) {
  const campo = el('input', { value: t.apelido, maxLength: 20, placeholder: nomePadrao(t), autocomplete: 'off' });
  campo.setAttribute('aria-label', `Nome da ${nomePadrao(t)}, até 20 caracteres`);
  const conta = el('small');
  const contar = () => { conta.textContent = `${campo.value.length}/20`; };
  const form = el('form', { className: 'nome' }, campo, conta, el('button', { textContent: 'Salvar nome' }));
  const fechar = () => { form.replaceWith(botao); botao.focus(); };
  campo.oninput = contar;
  campo.onkeydown = (e) => { if (e.key === 'Escape') fechar(); };
  form.onsubmit = (e) => {
    e.preventDefault();
    t.apelido = campo.value.trim().slice(0, 20);
    gravar('nome-' + t.chave, t.apelido);
    fechar(); desenharTorre(t); listarAgendas(); mostrarAlertas(); cenas.redesenhar();
  };
  contar();
  botao.replaceWith(form);
  campo.focus(); campo.select();
}

function incluir(nome) {
  const t = new Torre(nome);
  if (torres.has(t.id)) return torres.get(t.id);
  const salvo = ler('estado-' + t.chave, null);
  t.apelido = ler('nome-' + t.chave, '');
  t.ordem = ler('ordem-' + t.chave, '132'); // estas torres vêm com verde e azul invertidos
  if (salvo) Object.assign(t.estado, salvo);
  torres.set(t.id, t);
  escolhidas.add(t.id);
  const info = el('small');
  const marca = el('span', { className: 'marca' });
  const tela = el('canvas', { width: 1, height: 60, hidden: true });
  const luz = el('i', { className: 'luz' }, tela);
  const escolher = el('button', { className: 'escolher' }, luz, el('i', { className: 'base' }), marca);
  const renomear = el('button', { className: 'renomear', textContent: 'Renomear' });
  const acao = el('button');
  const esquecer = el('button', { className: 'renomear', textContent: 'Remover' });
  t.ui = { tela, luz, escolher, info, acao, marca, esquecer, raiz: el('div', {}, escolher, info, acao, el('div', { className: 'gestos' }, renomear, esquecer)) };
  esquecer.onclick = () => { if (confirm(`Remover ${rotulo(t)} do histórico? O nome e os horários continuam salvos.`)) esquecerTorre(t); };
  renomear.onclick = () => editarNome(t, renomear);
  escolher.onclick = () => {
    if (!escolhidas.delete(t.id)) escolhidas.add(t.id);
    desenharTorre(t); sincronizar(); cenas.rever();
  };
  acao.onclick = () => {
    if (t.status !== 'conectada') return parear(t);
    cenas.soltar([t]);
    t.energia(!t.estado.ligada);
  };
  let relogio;
  t.addEventListener('mudou', () => {
    desenharTorre(t);
    animar();
    mostrarAlertas();
    clearTimeout(relogio);
    relogio = setTimeout(() => gravar('estado-' + t.chave, t.estado), 400);
  });
  t.addEventListener('recuperou', () => { mostrarAlertas(); avisar(`${rotulo(t)}: a mudança pendente foi feita.`); });
  if (torres.size === 1) $('sala').replaceChildren();
  $('sala').append(t.ui.raiz);
  desenharTorre(t);
  listarAgendas();
  cenas.redesenhar();
  return t;
}

$('adicionar').onclick = () => parear();

/* ---------- cor e brilho ---------- */
function hsvRgb(h, s) {
  const f = (n) => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}
function rgbHs([r, g, b]) {
  const m = Math.max(r, g, b), d = m - Math.min(r, g, b);
  if (!d) return [0, 0];
  const h = m === r ? (g - b) / d : m === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return [(h * 60 + 360) % 360, d / m];
}
const hex = (rgb) => '#' + rgb.map((x) => x.toString(16).padStart(2, '0')).join('');
const deHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

function mostrarCor(rgb) {
  const [h, s] = rgbHs(rgb), a = h * Math.PI / 180;
  $('pino').style.left = 50 + 50 * s * Math.sin(a) + '%';
  $('pino').style.top = 50 - 50 * s * Math.cos(a) + '%';
  $('pino').style.background = $('exata').value = hex(rgb);
}
// Escolher uma cor ou um efeito tira as torres selecionadas da música e da cena.
function assumir() { pararMusica(); cenas.soltar([...torres.values()].filter((t) => escolhidas.has(t.id))); }
function usarCor(rgb) { assumir(); mostrarCor(rgb); paraTodas((t) => t.cor(rgb)); marcarEfeito(); }

const naRoda = (e) => {
  const r = $('roda').getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
  usarCor(hsvRgb((Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, Math.min(1, Math.hypot(x, y))));
};
$('roda').onpointerdown = (e) => { $('roda').setPointerCapture(e.pointerId); naRoda(e); };
$('roda').onpointermove = (e) => { if ($('roda').hasPointerCapture(e.pointerId)) naRoda(e); };
$('exata').oninput = (e) => usarCor(deHex(e.target.value));

const PRONTAS = { 'Vela': '#ff7a1a', 'Luz quente': '#ffb45e', 'Branco': '#ffffff', 'Vermelho': '#ff0000', 'Rosa': '#ff2f7d', 'Roxo': '#8a2bff', 'Azul': '#0026ff', 'Ciano': '#00d5ff', 'Verde': '#06ff00', 'Amarelo': '#ffd000' };
for (const [nome, h] of Object.entries(PRONTAS)) {
  const b = el('button', { title: nome, onclick: () => usarCor(deHex(h)) });
  b.setAttribute('aria-label', nome);
  b.style.background = h;
  $('prontas').append(b);
}

for (const [nome, rgb] of [['Vermelho', [255, 0, 0]], ['Verde', [0, 255, 0]], ['Azul', [0, 0, 255]]])
  $('provas').append(el('button', { textContent: `Testar ${nome.toLowerCase()}`, onclick: () => usarCor(rgb) }));
$('ordem').onchange = () => {
  pararMusica();
  paraTodas((t) => {
    t.ordem = $('ordem').value;
    gravar('ordem-' + t.chave, t.ordem);
    if (t.estado.efeito === null) t.cor(t.estado.cor); else t.efeito(t.estado.efeito);
  });
  listar();
};

for (const campo of ['brilho', 'velocidade']) {
  $(campo).oninput = (e) => {
    $('v-' + campo).textContent = e.target.value + '%';
    cenas.ajustar(campo, +e.target.value); // vale até a cena terminar
    paraTodas((t) => t[campo](+e.target.value));
  };
}

const sincronizarSalvo = () => sincronizar([...torres.values()][0]);
function sincronizar(t = alvo()[0]) {
  if (!t) return;
  for (const c of ['brilho', 'velocidade']) { $(c).value = t.estado[c]; $('v-' + c).textContent = t.estado[c] + '%'; }
  mostrarCor(t.estado.cor);
  $('ordem').value = t.ordem;
  marcarEfeito();
}

/* ---------- efeitos ---------- */
for (const g of ['Todos', 'Favoritos', ...new Set(EFEITOS.map((e) => e[1]))]) $('grupo').append(el('option', { textContent: g }));
$('grupo').value = 'Básicos';
const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function marcarEfeito() {
  const atual = alvo()[0]?.estado.efeito;
  document.querySelectorAll('#lista [data-id]').forEach((b) => b.classList.toggle('atual', +b.dataset.id === atual));
}
const ordemDaLista = () => ([...torres.values()].find((t) => escolhidas.has(t.id)) ?? [...torres.values()][0])?.ordem ?? '132';

/* Um só relógio anima as torres e as miniaturas visíveis, e para quando não há nada na tela. */
const minis = new Set();
const olho = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) minis.add(e.target); else minis.delete(e.target);
  animar();
}, { rootMargin: '40px' });
const parado = matchMedia('(prefers-reduced-motion: reduce)');
let quadro = 0, ultimoQuadro = 0;
function animar() { quadro ||= requestAnimationFrame(desenharQuadro); }
function desenharQuadro(agora) {
  quadro = 0;
  const comEfeito = [...torres.values()].filter((t) => efeitoNaTela(t) !== null);
  if (!comEfeito.length && !minis.size) return;
  if (agora - ultimoQuadro >= 33 || parado.matches) {
    ultimoQuadro = agora;
    const s = parado.matches ? 1.3 : agora / 1000, v = +$('velocidade').value;
    for (const t of comEfeito) t.ui.luz.style.setProperty('--c', `rgb(${pintar(t.ui.tela, efeitoNaTela(t), s, previaDe(t)?.velocidade ?? t.estado.velocidade, t.ordem).join()})`);
    const ordem = ordemDaLista();
    for (const m of minis) if (m.isConnected) pintar(m, +m.dataset.previa, s, +(m.dataset.velocidade ?? v), ordem); else { minis.delete(m); olho.unobserve(m); }
  }
  if (!parado.matches) animar();
}

function miniatura(id, velocidade) {
  const mini = el('canvas', { className: 'mini', width: 40, height: 1 });
  mini.dataset.previa = id;
  if (velocidade !== undefined) mini.dataset.velocidade = velocidade;
  mini.setAttribute('aria-hidden', 'true');
  olho.observe(mini);
  return mini;
}

function listar() {
  mostrarPrevia(null);
  document.querySelectorAll('#lista .mini').forEach((m) => { olho.unobserve(m); minis.delete(m); });
  const g = $('grupo').value, q = semAcento($('busca').value.trim());
  const itens = EFEITOS.filter(([id, grupo, nome]) =>
    (q || g === 'Todos' || (g === 'Favoritos' ? favoritos.includes(id) : g === grupo)) && semAcento(nome).includes(q));
  $('lista').replaceChildren(...itens.map(([id, , nome]) => {
    const usar = el('button', { onclick: () => { assumir(); paraTodas((t) => t.efeito(id)); marcarEfeito(); } }, miniatura(id), el('span', { textContent: nome }));
    if (foraDoNome(id, ordemDaLista())) usar.append(el('small', { textContent: 'cores diferentes do nome' }));
    usar.onpointerenter = (e) => { if (e.pointerType === 'mouse') mostrarPrevia(id); };
    usar.onpointerleave = () => mostrarPrevia(null);
    usar.onfocus = () => { if (usar.matches(':focus-visible')) mostrarPrevia(id); };
    usar.onblur = () => mostrarPrevia(null);
    usar.dataset.id = id;
    const fav = el('button', { className: 'fav', textContent: favoritos.includes(id) ? '★' : '☆' });
    fav.setAttribute('aria-label', 'Favoritar ' + nome);
    fav.setAttribute('aria-pressed', favoritos.includes(id));
    fav.onclick = () => {
      favoritos = favoritos.includes(id) ? favoritos.filter((x) => x !== id) : [...favoritos, id];
      gravar('favoritos', favoritos); listar();
    };
    return el('li', {}, usar, fav);
  }));
  if (!itens.length) $('lista').append(el('p', { textContent: g === 'Favoritos' && !q ? 'Toque na estrela de um efeito para guardá-lo aqui.' : 'Nenhum efeito com esse nome.' }));
  marcarEfeito();
}
$('grupo').onchange = () => { $('busca').value = ''; listar(); };
$('busca').oninput = listar;

/* No celular, a tela apagada congela a página: fica acesa enquanto a cena ou a música toca. */
const celular = matchMedia('(pointer: coarse)');
let vigilia = null, pedindoVigilia = false;
async function manterTela() {
  const precisa = () => celular.matches && !document.hidden && !!(musica || cenas?.ativa());
  if (!precisa()) { vigilia?.release(); vigilia = null; return; }
  if (vigilia || pedindoVigilia || !navigator.wakeLock) return;
  pedindoVigilia = true;
  try {
    const v = vigilia = await navigator.wakeLock.request('screen');
    v.addEventListener('release', () => { if (vigilia === v) vigilia = null; });
    if (!precisa()) { v.release(); vigilia = null; }
  } catch { /* economia de bateria pode recusar */ } finally { pedindoVigilia = false; }
}
document.addEventListener('visibilitychange', manterTela);

/* ---------- música ---------- */
let musica = null;
function pararMusica() {
  if (!musica) return;
  clearInterval(musica.relogio);
  musica.fluxo.getTracks().forEach((f) => f.stop());
  musica.audio.close();
  musica = null;
  manterTela();
  $('nivel').firstChild.style.width = 0;
  $('ouvir').textContent = 'Ouvir música';
}
$('ouvir').onclick = async () => {
  if (musica) return pararMusica();
  if (!alvo().length) return avisar('Conecte uma torre primeiro.');
  cenas.soltar(alvo());
  let fluxo;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch { return avisar('Permita o uso do microfone para usar o modo música.'); }
  const audio = new AudioContext(), analise = audio.createAnalyser();
  analise.fftSize = 1024;
  audio.createMediaStreamSource(fluxo).connect(analise);
  const dados = new Uint8Array(analise.frequencyBinCount);
  const hz = audio.sampleRate / analise.fftSize;
  const media = (a, b) => { const p = dados.subarray(Math.round(a / hz), Math.round(b / hz)); return p.reduce((s, x) => s + x, 0) / p.length / 255; };
  let nivel = 0, matiz = 30;
  // 6 atualizações por segundo, suavizadas: acompanha a batida sem virar estrobo.
  const relogio = setInterval(() => {
    analise.getByteFrequencyData(dados);
    const grave = media(40, 250), medio = media(250, 2000), agudo = media(2000, 8000);
    const ganho = $('sensibilidade').value / 3;
    const cru = Math.min(1, (grave * 0.6 + medio * 0.4) * ganho);
    nivel = cru > nivel ? nivel + (cru - nivel) * 0.6 : nivel * 0.85;
    const soma = grave + medio * 1.3 + agudo * 2.5;
    if (soma > 0.02) matiz += ((medio * 1.3 * 130 + agudo * 2.5 * 280) / soma - matiz) * 0.35;
    const v = 0.08 + 0.92 * nivel;
    $('nivel').firstChild.style.width = nivel * 100 + '%';
    alvo().filter((t) => t.status === 'conectada').forEach((t) => t.cor(hsvRgb(matiz, 1).map((x) => Math.round(x * v))));
  }, 160);
  musica = { audio, fluxo, relogio };
  manterTela();
  $('ouvir').textContent = 'Parar';
};

/* ---------- horários ---------- */
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const agendaPadrao = () => ({
  ligar: { ativo: false, hora: '18:00', dias: [0, 1, 2, 3, 4, 5, 6] },
  desligar: { ativo: false, hora: '23:00', dias: [0, 1, 2, 3, 4, 5, 6] },
  gravada: null,
});
const agendaDe = (t) => (t.agenda ??= ler('agenda-' + t.chave, null) ?? agendaPadrao());

function linhaHorario(t, tipo, mudou) {
  const h = agendaDe(t)[tipo], titulo = tipo === 'ligar' ? 'Ligar' : 'Desligar';
  const ativo = el('input', { type: 'checkbox', checked: h.ativo, onchange: (e) => { h.ativo = e.target.checked; mudou(); } });
  const hora = el('input', { type: 'time', value: h.hora, required: true, onchange: (e) => { if (e.target.value) { h.hora = e.target.value; mudou(); } else e.target.value = h.hora; } });
  hora.setAttribute('aria-label', `Horário de ${tipo}`);
  const dias = el('div', { className: 'dias' }, ...DIAS.map((nome, d) => {
    const b = el('button', { type: 'button', textContent: nome[0].toUpperCase(), title: nome });
    b.setAttribute('aria-label', `${titulo}: ${nome}`);
    b.setAttribute('aria-pressed', h.dias.includes(d));
    b.onclick = () => {
      h.dias = h.dias.includes(d) ? h.dias.filter((x) => x !== d) : [...h.dias, d].sort();
      b.setAttribute('aria-pressed', h.dias.includes(d)); mudou();
    };
    return b;
  }));
  return el('div', { className: 'horario' }, el('label', {}, ativo, titulo), hora, dias);
}

// Só marca como gravado depois que a torre responde.
async function gravarHorarios(t) {
  const a = agendaDe(t);
  for (const tipo of ['ligar', 'desligar']) if (a[tipo].ativo && !a[tipo].dias.length) return avisar(`Escolha pelo menos um dia para ${tipo}.`);
  try {
    await t.gravarAgenda(a);
    a.gravada = Date.now();
    gravar('agenda-' + t.chave, a);
    t.agendaFalhou = false;
    avisar(`${rotulo(t)}: horários gravados.`);
  } catch (e) {
    console.warn(e);
    t.agendaFalhou = true;
  }
  mostrarAlertas();
  listarAgendas();
}

function cartaoAgenda(t) {
  const a = agendaDe(t);
  const estado = el('small');
  const mostrar = () => {
    estado.textContent = a.gravada
      ? 'Gravado na torre em ' + new Date(a.gravada).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
      : 'Ainda não gravado na torre';
  };
  const mudou = () => { a.gravada = null; gravar('agenda-' + t.chave, a); mostrar(); };
  const salvar = el('button', { className: 'forte', textContent: 'Gravar na torre' });
  salvar.onclick = async () => {
    salvar.disabled = true;
    salvar.textContent = 'Gravando…';
    await gravarHorarios(t);
    salvar.disabled = false;
    salvar.textContent = 'Gravar na torre';
    mostrar();
  };
  const botoes = el('div', { className: 'acoes' }, salvar);
  for (const outra of torres.values()) {
    if (outra === t) continue;
    botoes.append(el('button', { textContent: `Copiar para ${rotulo(outra)}`, onclick: () => {
      outra.agenda = { ...structuredClone(a), gravada: null };
      gravar('agenda-' + outra.chave, outra.agenda);
      listarAgendas();
      avisar(`Horários copiados. Falta clicar em “Gravar na torre” em ${rotulo(outra)}.`);
    } }));
  }
  mostrar();
  return el('section', { className: 'agenda' }, el('h2', { textContent: rotulo(t) }), linhaHorario(t, 'ligar', mudou), linhaHorario(t, 'desligar', mudou), botoes, estado);
}
function listarAgendas() {
  $('agendas').replaceChildren(...[...torres.values()].map(cartaoAgenda));
  if (!torres.size) $('agendas').append(el('p', { textContent: 'Adicione uma torre para programar horários.' }));
}

/* ---------- abas e início ---------- */
const abas = [...document.querySelectorAll('[role=tab]')];
abas.forEach((aba, i) => {
  aba.onclick = () => abas.forEach((a) => {
    a.setAttribute('aria-selected', a === aba);
    a.tabIndex = a === aba ? 0 : -1;
    $(a.getAttribute('aria-controls')).hidden = a !== aba;
    $('l-brilho').hidden = aba.id === 't-horarios' || aba.id === 't-cenas';
    cenas.rever();
  });
  aba.onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { const n = abas[(i + d + abas.length) % abas.length]; n.click(); n.focus(); }
  };
});

// A torre apagou entre os dois instantes por causa do horário gravado nela?
function desligouPorHorario(t, de, ate) {
  const { gravada, desligar } = agendaDe(t);
  if (!gravada || !desligar.ativo) return false;
  return [0, -1].some((d) => {
    const q = new Date(ate);
    q.setDate(q.getDate() + d);
    q.setHours(...desligar.hora.split(':').map(Number), 0, 0);
    return q > de && q <= ate && desligar.dias.includes(q.getDay());
  });
}

cenas = iniciarCenas({
  $, el, torres, escolhidas, rotulo, ler, gravar, avisar, hex, deHex, PRONTAS, semAcento, miniatura, sincronizar, desligouPorHorario,
  favoritos: () => favoritos,
  antesDeTocar: pararMusica, manterTela,
  preverNaTorre: (t, etapa) => { previas.set(t, etapa); desenharTorre(t); animar(); },
  limparPrevias: () => { const ts = [...previas.keys()]; previas.clear(); ts.forEach(desenharTorre); },
});

listar(); listarAgendas(); mostrarCor([255, 150, 60]);
mostrarVazio();

// Versões anteriores não tinham histórico: recupera as torres pelo estado salvo.
// O nome Bluetooth real tem três espaços antes do código.
historico ??= Object.keys(localStorage)
  .map((k) => k.match(/^estado-MELK-OA21 (\w\w)$/)?.[1]).filter(Boolean).filter(() => !demo).sort()
  .map((codigo) => ({ nome: `${PREFIXO}   ${codigo}`, ultima: null }));
historico.toSorted((a, b) => a.nome.localeCompare(b.nome)).forEach((h) => incluir(h.nome));
if (torres.size) sincronizarSalvo();

// Só uma aba por vez usa o Bluetooth: ao abrir outra, esta solta as torres.
if (!demo) {
  const canal = new BroadcastChannel('torres');
  canal.onmessage = () => {
    cenas.parar();
    torres.forEach((t) => t.desconectar());
    avisar('O app foi aberto em outra aba. Esta aqui soltou as torres.', true);
  };
  canal.postMessage('abri');
}

if (demo) {
  window.registro = [];
  window.torres = torres;
  if (!torres.size) await Promise.all(['MELK-OA21   DD', 'MELK-OA21   6D'].map((name) => parear({ nome: name })));
} else if (!navigator.bluetooth) {
  $('adicionar').disabled = true;
  avisar('Este navegador não tem Bluetooth para páginas. Abra no Chrome ou Edge (Android, Windows ou Mac), por https ou localhost.', true);
} else if (navigator.bluetooth.getDevices) {
  // O Chrome lembra as torres: conecta sozinho ao abrir.
  for (const [t, d] of await autorizadas()) { t.vincular(d, true); conectar(t).then(sincronizar); }
} else if (torres.size && !ler('sem-dica', false)) {
  $('dica').hidden = false;
  $('endereco').value = 'chrome://flags/#enable-web-bluetooth-new-permissions-backend';
  $('endereco').onfocus = () => $('endereco').select();
  $('copiar').onclick = async () => {
    try { await navigator.clipboard.writeText($('endereco').value); $('copiar').textContent = 'Copiado'; } catch { $('endereco').focus(); }
  };
  $('sem-dica').onclick = () => { gravar('sem-dica', true); $('dica').hidden = true; };
}
if ('serviceWorker' in navigator && !demo) {
  navigator.serviceWorker.register('sw.js');
}

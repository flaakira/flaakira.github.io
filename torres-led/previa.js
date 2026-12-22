// Prévia aproximada dos efeitos, deduzida do grupo e do nome de cada um.
import { EFEITOS } from './efeitos.js';
import { trocarEfeito } from './torre.js';

const COR = { vermelho: [255, 0, 0], verde: [0, 255, 0], azul: [0, 40, 255], amarelo: [255, 210, 0], ciano: [0, 220, 255], roxo: [200, 0, 255], branco: [255, 255, 255] };
const SETE = ['vermelho', 'verde', 'azul', 'amarelo', 'ciano', 'roxo', 'branco'];
const ESCURO = [22, 18, 26];

const resto = (x, n = 1) => ((x % n) + n) % n;
const misturar = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const degrade = (p, x) => { const i = Math.floor(resto(x, p.length)); return misturar(p[i], p[(i + 1) % p.length], resto(x)); };
const passo = (p, x) => p[Math.floor(resto(x, p.length))];

function paleta(texto) {
  if (texto.includes('7 cores')) return SETE;
  if (texto.includes('6 cores')) return SETE.slice(0, 6);
  if (texto.includes('RGB')) return SETE.slice(0, 3);
  return texto.match(new RegExp(Object.keys(COR).join('|'), 'g')) ?? SETE;
}

function interpretar(id, trocar) {
  const [, grupo, original] = EFEITOS.find((e) => e[0] === id);
  const inverso = / invers[ao]$/.test(original);
  const nome = original.replace(/ invers[ao]$/, '');
  const cores = (texto) => paleta(texto).map((n) => trocar(COR[n]));
  let tipo = nome.split(' ')[0].toLowerCase(), pal = cores(nome), fundo = ESCURO;
  if (nome.includes(' no ')) {
    const [frente, base] = nome.split(' no ');
    tipo = 'corrida'; pal = cores(frente); fundo = cores(base)[0];
  } else if (nome.includes(' até ')) {
    const [de, para] = nome.split(' até ');
    const fim = cores(para)[0];
    tipo = 'transição';
    pal = cores(de).filter((c) => String(c) !== String(fim)).flatMap((c) => [c, fim]);
  }
  const lado = tipo === 'fechar' || nome.includes('fechando') ? 'fechar' : tipo === 'abrir' || nome.includes('abrindo') ? 'abrir' : null;
  if (grupo === 'Cortina') tipo = 'varredura';
  if (tipo === 'varredura' && pal.length === 1) pal = [pal[0], ESCURO];
  return { tipo, pal, fundo, inverso, lado };
}

// x: 0 = base, 1 = topo; u: tempo já ajustado pela velocidade; s: tempo real em segundos.
const DESENHO = {
  mágico: (e, x, u) => degrade(e.pal.slice(0, 6), x * 6 - u * 2),
  energia: (e, x, u) => misturar(ESCURO, degrade(e.pal, x * 3 - u * 1.5), 0.35 + 0.65 * Math.sin(Math.PI * resto(x * 3 - u)) ** 2),
  salto: (e, x, u) => passo(e.pal, u * 1.2),
  // De propósito mais lento e suave que o real, por causa de fotossensibilidade.
  estrobo: (e, x, u, s) => misturar(ESCURO, passo(e.pal, s * 0.5), Math.sin(Math.PI * resto(s * 0.5)) ** 2),
  gradual: (e, x, u) => degrade(e.pal, u * 0.6),
  letreiro: (e, x, u) => (resto(x * 7 - u * 2) < 0.5 ? e.pal[0] : ESCURO),
  disputa: (e, x, u) => passo(e.pal, x * Math.max(6, e.pal.length) - u * 3),
  onda: (e, x, u) => misturar(ESCURO, degrade(e.pal, x * 2 - u), 0.15 + 0.85 * Math.sin(Math.PI * resto(x * 3 - u * 1.5)) ** 2),
  varredura: (e, x, u) => {
    const n = Math.floor(u * 0.7), f = resto(u * 0.7);
    const d = e.lado === 'fechar' ? Math.min(x, 1 - x) * 2 : e.lado === 'abrir' ? Math.abs(x - 0.5) * 2 : x;
    return passo(e.pal, d < f ? n + 1 : n);
  },
  transição: (e, x, u) => {
    const n = Math.floor(u * 0.7), f = resto(u * 0.7) * 1.4;
    return misturar(passo(e.pal, n), passo(e.pal, n + 1), Math.max(0, Math.min(1, (f - x) / 0.4)));
  },
  água: (e, x, u) => misturar(ESCURO, degrade(e.pal, x * 2 - u), 0.55 + 0.45 * Math.sin(2 * Math.PI * (x * 2 - u * 0.8))),
  fluxo: (e, x, u) => misturar(e.pal[0], e.pal[1], Math.exp(-(((resto(x - u * 0.5) - 0.5) / 0.14) ** 2))),
  cauda: (e, x, u) => {
    const volta = u * 0.6, atras = resto(volta) * 1.5 - x;
    return atras < 0 ? ESCURO : misturar(ESCURO, passo(e.pal, Math.floor(volta)), Math.exp(-atras * 5));
  },
  corrida: (e, x, u) => { const p = x * 5 - u * 1.5; return resto(p) < 0.3 ? passo(e.pal, Math.floor(p)) : e.fundo; },
};
const AUTOMATICO = [1, 77, 83, 23, 181, 103];

const guardados = new Map();
function efeitoVisto(id, ordem) {
  const chave = id + '/' + ordem;
  if (!guardados.has(chave)) {
    // O que a torre mostra: o efeito enviado, com os canais trocados pela fiação dela.
    const trocar = (c) => { const r = []; [...ordem].forEach((n, i) => { r[n - 1] = c[i]; }); return r; };
    guardados.set(chave, interpretar(trocarEfeito(id, ordem), trocar));
  }
  return guardados.get(chave);
}

// Verdadeiro quando a troca de cores não tem efeito equivalente e a torre foge do nome.
export function foraDoNome(id, ordem) {
  const cores = (e) => JSON.stringify([e.pal, e.fundo].map((v) => String(v)));
  if (/7 cores|RGB|Mágico|Automático/.test(EFEITOS.find((e) => e[0] === id)[2]) && !/ (no|até) /.test(EFEITOS.find((e) => e[0] === id)[2])) return false;
  const visto = efeitoVisto(id, ordem), nome = efeitoVisto(id, '123');
  // Azul e verde puros têm tons ligeiramente diferentes na paleta: compara pela cor dominante.
  const simples = (e) => cores({ pal: e.pal.map((c) => c.map((v) => v > 127)).map(String).sort(), fundo: e.fundo.map((v) => v > 127) });
  return simples(visto) !== simples(nome);
}

export function corDoEfeito(id, x, s, velocidade = 50, ordem = '132') {
  if (id === 0) id = AUTOMATICO[Math.floor(s / 4) % AUTOMATICO.length];
  const e = efeitoVisto(id, ordem);
  return DESENHO[e.tipo](e, e.inverso ? 1 - x : x, s * (0.3 + velocidade / 60), s);
}

// Pinta uma tela de 1 pixel de largura (ou altura, se deitada) e devolve a cor média.
export function pintar(tela, id, s, velocidade, ordem) {
  const deitada = tela.width > tela.height, n = Math.max(tela.width, tela.height);
  const ctx = tela.getContext('2d'), img = ctx.createImageData(tela.width, tela.height), soma = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const c = corDoEfeito(id, (i + 0.5) / n, s, velocidade, ordem);
    const o = (deitada ? i : n - 1 - i) * 4;
    for (let k = 0; k < 3; k++) { img.data[o + k] = c[k]; soma[k] += c[k] / n; }
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return soma.map(Math.round);
}

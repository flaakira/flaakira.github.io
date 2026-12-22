// Cenas: formato salvo e execução das etapas. Não mexe na tela nem no Bluetooth.
export const TODAS = '*';
export const MINIMO = 3; // segundos; menos que isso a torre não acompanha com sinal fraco

const entre = (v, a, b, padrao) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, Math.round(+v))) : padrao);
export function novaEtapa(e = {}) {
  return {
    tipo: ['cor', 'efeito', 'apagada'].includes(e.tipo) ? e.tipo : 'cor',
    cor: Array.isArray(e.cor) && e.cor.length === 3 ? e.cor.map((x) => entre(x, 0, 255, 0)) : [255, 150, 60],
    efeito: entre(e.efeito ?? 1, 0, 255, 1),
    brilho: entre(e.brilho ?? 80, 1, 100, 80),
    velocidade: entre(e.velocidade ?? 50, 0, 100, 50),
    segundos: entre(e.segundos ?? 10, MINIMO, 86400, 10),
  };
}
export const etapaDoEstado = (s) => novaEtapa({ ...s, tipo: !s.ligada ? 'apagada' : s.efeito === null ? 'cor' : 'efeito', efeito: s.efeito ?? 1 });

export function normalizar(c) {
  // Formato antigo: { nome, torres: { chave: estado } }
  const antigas = c.torres && Object.fromEntries(Object.entries(c.torres).map(([k, s]) => [k, [etapaDoEstado(s)]]));
  const trilhas = Object.fromEntries(Object.entries(antigas ?? c.trilhas ?? {}).map(([k, es]) => [k, es.map(novaEtapa)]).filter(([, es]) => es.length));
  return {
    id: c.id ?? crypto.randomUUID(),
    nome: c.nome || 'Cena',
    modo: antigas || c.modo === 'separadas' ? 'separadas' : 'juntas',
    ordem: ['seguida', 'vaivem', 'aleatoria'].includes(c.ordem) ? c.ordem : 'seguida',
    vezes: entre(c.vezes ?? 0, 0, 999, 0), // 0 = repetir sempre
    apagarNoFim: !!c.apagarNoFim,
    suave: !!c.suave,
    trilhas,
  };
}
// Uma etapa só, sem fim: a torre mantém sozinha, sem depender do computador.
export const parada = (c) => !c.vezes && Object.values(c.trilhas).every((es) => es.length === 1);

export function ordemDaVolta(n, ordem, ultima = -1) {
  const r = Array.from({ length: n }, (_, i) => i);
  if (ordem === 'vaivem') return [...r, ...r.slice(1, -1).reverse()];
  if (ordem === 'aleatoria') {
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    if (n > 1 && r[0] === ultima) [r[0], r[n - 1]] = [r[n - 1], r[0]]; // não repete a mesma em seguida
  }
  return r;
}

// saida: { etapa(torre, etapa), mistura(torre, cor, brilho), fim(torre, apagar) }
export class Execucao {
  constructor(cena, torres, saida, inicio = 0) {
    this.cena = cena;
    this.saida = saida;
    this.pausada = null;
    this.trilhas = (cena.modo === 'juntas'
      ? [{ torres: [...torres], etapas: cena.trilhas[TODAS] ?? [] }]
      : torres.map((t) => ({ torres: [t], etapas: cena.trilhas[t.chave] ?? [] })))
      .filter((r) => r.torres.length && r.etapas.length);
    const agora = Date.now();
    for (const r of this.trilhas) {
      r.volta = 0;
      r.ordem = ordemDaVolta(r.etapas.length, cena.ordem);
      r.pos = inicio && inicio < r.etapas.length ? r.ordem.indexOf(inicio) : 0;
      this.#entrar(r, agora, null);
    }
  }
  get viva() { return this.trilhas.length > 0; }
  etapaAtual(r) { return r.etapas[r.ordem[r.pos]]; }

  #entrar(r, agora, antes) {
    const e = this.etapaAtual(r);
    // Mantém o compasso; depois de uma suspensão do computador, recomeça a contar.
    const base = antes && agora - r.proxima < 1000 ? r.proxima : agora;
    r.proxima = base + e.segundos * 1000;
    r.mistura = null;
    if (this.cena.suave && antes?.tipo === 'cor' && e.tipo === 'cor') r.mistura = { de: antes, para: e, inicio: agora, dura: Math.min(4000, e.segundos * 500) };
    else r.torres.forEach((t) => this.saida.etapa(t, e));
  }
  #avancar(r, agora) {
    const antes = this.etapaAtual(r);
    if (r.pos + 1 >= r.ordem.length) {
      if (this.cena.vezes && r.volta + 1 >= this.cena.vezes) {
        this.trilhas = this.trilhas.filter((x) => x !== r);
        r.torres.forEach((t) => this.saida.fim(t, this.cena.apagarNoFim));
        return;
      }
      r.volta++;
      r.ordem = ordemDaVolta(r.etapas.length, this.cena.ordem, r.ordem[r.pos]);
      r.pos = 0;
    } else r.pos++;
    this.#entrar(r, agora, antes);
  }
  // Devolve true quando alguma trilha mudou de etapa.
  tique(agora = Date.now()) {
    if (this.pausada) return false;
    let mudou = false;
    for (const r of [...this.trilhas]) {
      if (agora >= r.proxima) { this.#avancar(r, agora); mudou = true; continue; }
      const m = r.mistura;
      if (!m) continue;
      const f = (agora - m.inicio) / m.dura;
      if (f >= 1) { r.mistura = null; r.torres.forEach((t) => this.saida.etapa(t, m.para)); continue; }
      const meio = (a, b) => Math.round(a + (b - a) * f);
      r.torres.forEach((t) => this.saida.mistura(t, m.de.cor.map((v, i) => meio(v, m.para.cor[i])), meio(m.de.brilho, m.para.brilho)));
    }
    return mudou;
  }
  proxima() {
    if (this.pausada) this.pausar();
    const agora = Date.now();
    for (const r of [...this.trilhas]) { r.proxima = agora; this.#avancar(r, agora); }
  }
  pausar() {
    const agora = Date.now();
    if (!this.pausada) { this.pausada = agora; return; }
    const parado = agora - this.pausada;
    this.pausada = null;
    for (const r of this.trilhas) { r.proxima += parado; if (r.mistura) r.mistura.inicio += parado; }
  }
  soltar(torre) {
    for (const r of this.trilhas) r.torres = r.torres.filter((t) => t !== torre);
    this.trilhas = this.trilhas.filter((r) => r.torres.length);
  }
}

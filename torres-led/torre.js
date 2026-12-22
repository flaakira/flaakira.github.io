import * as P from './protocolo.js';
import { EFEITOS } from './efeitos.js';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Medido nas torres: a cada 45 ms os comandos se acumulam e o atraso passa de 0,5 s.
const RITMO = 140;
// Só uma conexão por vez: tentativas simultâneas falham mais.
let vez = Promise.resolve();

// Correção de cores trocadas. A ordem '132' manda o verde no lugar do azul e vice-versa.
const trocar = (rgb, ordem) => [...ordem].map((n) => rgb[n - 1]);
const CORES = { vermelho: '100', verde: '010', azul: '001', amarelo: '110', roxo: '101', ciano: '011', branco: '111' };
const NOME = Object.fromEntries(Object.entries(CORES).map(([n, c]) => [c, n]));
// Efeitos têm cor fixa: usa o equivalente com as cores trocadas, quando existe.
export function trocarEfeito(id, ordem) {
  const [, grupo, nome] = EFEITOS.find((e) => e[0] === id);
  const novo = nome.toLowerCase().replace(new RegExp(Object.keys(CORES).join('|'), 'g'), (c) => NOME[trocar([...CORES[c]], ordem).join('')]);
  if (novo === nome.toLowerCase()) return id;
  return EFEITOS.find((e) => e[1] === grupo && e[2].toLowerCase() === novo)?.[0] ?? id;
}

// Uma torre: conexão, estado conhecido e fila de envio.
// A fila guarda só o comando mais novo de cada tipo, então arrastar a cor não acumula atraso.
export class Torre extends EventTarget {
  constructor(nome) {
    super();
    this.dispositivo = null; // só existe depois que o Chrome libera a torre nesta página
    this.nome = nome;
    // O id do Chrome muda ao parear de novo; o nome Bluetooth não.
    this.id = this.chave = nome.replace(/\s+/g, ' ').trim();
    this.status = 'desconectada';
    this.estado = { ligada: true, cor: [255, 150, 60], brilho: 100, velocidade: 50, efeito: null };
    this.fila = new Map();
    this.enviando = false;
    this.manual = false;
    this.ordem = '132';
    this.pendente = null;   // mudança pedida que ainda não chegou à torre
    this.aConfirmar = null; // enviada, esperando a torre responder
    this.vencido = null;    // pendente há mais de 10 minutos
    this.atrasado = false;
    this.semResposta = 0;   // confirmações seguidas que falharam
    this.agendaFalhou = false;
  }

  // lembrado: veio da memória do Chrome, então é preciso ouvir a torre antes de conectar.
  vincular(dispositivo, lembrado = false) {
    if (this.dispositivo === dispositivo) return;
    this.dispositivo = dispositivo;
    this.lembrado = lembrado;
    dispositivo.addEventListener('gattserverdisconnected', () => { if (this.dispositivo === dispositivo) this.#caiu(); });
  }

  async #ouvir() {
    const fim = new AbortController();
    try {
      const anuncio = new Promise((r) => this.dispositivo.addEventListener('advertisementreceived', r, { once: true, signal: fim.signal }));
      await this.dispositivo.watchAdvertisements({ signal: fim.signal });
      await Promise.race([anuncio, espera(8000)]);
    } finally { fim.abort(); }
  }

  #avisar(status) {
    if (status) this.status = status;
    this.dispatchEvent(new Event('mudou'));
  }

  async conectar() {
    if (this.status === 'conectando' || this.status === 'conectada') return;
    this.manual = false;
    this.#avisar('conectando');
    const anterior = vez;
    let liberar;
    vez = new Promise((r) => { liberar = r; });
    await anterior;
    try {
      if (this.manual) throw new Error('cancelada');
      const limite = espera(25000).then(() => { throw new Error('tempo esgotado'); });
      const abrir = (async () => {
        if (this.lembrado && this.dispositivo.watchAdvertisements) await this.#ouvir();
        const gatt = await this.dispositivo.gatt.connect();
        const servico = await gatt.getPrimaryService(P.SERVICO);
        return servico.getCharacteristic(P.ESCRITA);
      })();
      abrir.catch(() => {});
      this.canal = await Promise.race([abrir, limite]);
      this.#avisar('conectada');
      this.#por('relogio', P.relogio());
      this.brilhoEnviado = false;
      this.#aplicarPendente();
      this.#esvaziar();
    } catch (e) {
      this.canal = null;
      this.#avisar('desconectada');
      this.dispositivo?.gatt.disconnect();
      throw e;
    } finally { liberar(); }
  }

  desconectar() {
    this.manual = true;
    this.pendente = this.aConfirmar = null;
    this.fila.clear();
    this.dispositivo?.gatt.disconnect();
    this.canal = null;
    this.#avisar('desconectada');
  }

  #caiu() {
    const estava = this.status === 'conectada';
    this.canal = null;
    this.fila.clear();
    if (!estava || this.manual) return;
    // O que não foi confirmado pode ter se perdido na queda.
    if (this.aConfirmar) this.pendente = this.aConfirmar;
    this.aConfirmar = null;
    this.#avisar('desconectada');
    this.insistir();
  }

  // Tenta voltar enquanto a página estiver aberta, cada vez com mais intervalo.
  async insistir() {
    if (this.insistindo) return;
    this.insistindo = true;
    this.#avisar();
    try {
      for (let i = 0; ; i++) {
        await espera(([1, 2, 4, 8, 15, 30][i] ?? 60) * 1000);
        if (this.manual || this.status !== 'desconectada' || !this.dispositivo) return;
        try { return await this.conectar(); } catch { /* tenta de novo */ }
      }
    } finally { this.insistindo = false; this.#avisar(); }
  }

  // Reaplica o que foi pedido enquanto a torre estava fora do ar.
  #aplicarPendente() {
    const p = this.pendente;
    if (!p) return;
    this.pendente = null;
    // Pedido antigo não muda a luz de surpresa: fica no alerta para a pessoa decidir.
    if (Date.now() - p.quando > 600000) { this.vencido = p; return this.#avisar(); }
    this.#reaplicar(p);
  }
  #reaplicar(p) {
    this.recuperando = true;
    if (p.ligar) this.#por('energia', P.ligar());
    this.aplicar({ ...this.estado });
  }
  tentarAgora() {
    this.semResposta = 0;
    this.#aplicarPendente();
    this.#avisar();
  }
  aplicarVencido() {
    const p = this.vencido;
    this.vencido = null;
    if (this.status === 'conectada') this.#reaplicar(p); else this.pendente = { ...p, quando: Date.now() };
    this.#avisar();
  }
  descartar() {
    this.pendente = this.vencido = null;
    this.agendaFalhou = false;
    this.#avisar();
  }

  #por(tipo, bytes) {
    const pedido = (antes) => ({ ligar: this.estado.ligada && (tipo === 'energia' || !!antes?.ligar), quando: Date.now() });
    if (this.status !== 'conectada') {
      this.pendente = pedido(this.pendente);
      return;
    }
    if (tipo !== 'relogio') { this.aConfirmar = pedido(this.aConfirmar); this.vencido = null; }
    this.fila.delete(tipo);
    this.fila.set(tipo, bytes);
    this.#esvaziar();
  }

  // A torre não confirma os comandos. Mas ela responde a uma leitura, e só depois de
  // receber tudo o que foi enviado antes: resposta recebida = comandos entregues.
  async #confirmar() {
    const lento = setTimeout(() => { this.atrasado = true; this.#avisar(); }, 4000);
    const morto = setTimeout(() => this.dispositivo?.gatt.disconnect(), 12000);
    try {
      if (!this.canal) throw new Error('a conexão caiu');
      await this.canal.readValue();
    } finally {
      clearTimeout(lento); clearTimeout(morto);
      if (this.atrasado) { this.atrasado = false; this.#avisar(); }
    }
  }

  async #esvaziar() {
    if (this.enviando) return;
    this.enviando = true;
    try {
      while (this.canal && this.fila.size) {
        while (this.canal && this.fila.size) {
          const [tipo, bytes] = this.fila.entries().next().value;
          this.fila.delete(tipo);
          await this.canal.writeValueWithoutResponse(bytes);
          await espera(RITMO);
        }
        await this.#confirmar();
      }
      if (this.canal) {
        this.aConfirmar = null;
        this.semResposta = 0;
        if (this.recuperando) { this.recuperando = false; this.dispatchEvent(new Event('recuperou')); }
      }
    } catch (e) {
      console.warn(this.nome, 'não confirmou', e);
      this.fila.clear();
      // Se caiu, #caiu cuida; se continua conectada, tenta de novo em instantes.
      if (this.aConfirmar && this.status === 'conectada') {
        this.pendente = this.aConfirmar;
        this.aConfirmar = null;
        this.#avisar();
        // Três tentativas; depois disso só repete se a pessoa pedir.
        if (++this.semResposta < 3) setTimeout(() => { if (this.status === 'conectada') this.#aplicarPendente(); }, 2000);
      }
    } finally {
      this.enviando = false;
    }
  }

  gravarAgenda(agenda) {
    return this.#sequencia([P.relogio(), P.horario('ligar', agenda.ligar), P.horario('desligar', agenda.desligar)]);
  }

  // Envia uma sequência inteira e só termina quando tudo foi escrito.
  async #sequencia(comandos) {
    while (this.enviando) await espera(20);
    if (!this.canal) throw new Error('torre desconectada');
    this.enviando = true;
    try {
      for (const b of comandos) {
        await this.canal.writeValueWithoutResponse(b);
        await espera(200);
      }
      await this.#confirmar();
    } finally {
      this.enviando = false;
      this.#esvaziar();
    }
  }

  #acender() {
    if (this.estado.ligada) return;
    this.estado.ligada = true;
    this.#por('energia', P.ligar());
  }

  energia(sim) {
    this.estado.ligada = sim;
    if (!sim) this.fila.clear();
    this.#por('energia', sim ? P.ligar() : P.desligar());
    this.#avisar();
  }
  // A torre apagou sozinha pelo horário gravado nela: só acerta o que o app sabe.
  marcarDesligada() {
    this.estado.ligada = false;
    this.fila.clear();
    this.pendente = this.vencido = null;
    this.#avisar();
  }
  // A torre pode ter guardado outro brilho; acerta uma vez por conexão, antes da cor ou do efeito.
  #acertarBrilho() {
    if (this.brilhoEnviado || this.status !== 'conectada') return;
    this.brilhoEnviado = true;
    this.#por('brilho', P.brilho(this.estado.brilho));
  }
  cor(rgb) {
    this.#acender();
    this.#acertarBrilho();
    Object.assign(this.estado, { cor: rgb, efeito: null });
    this.#por('modo', P.cor(trocar(rgb, this.ordem)));
    this.#avisar();
  }
  efeito(id) {
    this.#acender();
    this.#acertarBrilho();
    this.estado.efeito = id;
    this.#por('modo', P.efeito(trocarEfeito(id, this.ordem)));
    this.#por('velocidade', P.velocidade(this.estado.velocidade));
    this.#avisar();
  }
  brilho(p) {
    this.estado.brilho = p;
    this.#por('brilho', P.brilho(p));
    this.#avisar();
  }
  velocidade(p) {
    this.estado.velocidade = p;
    this.#por('velocidade', P.velocidade(p));
    this.#avisar();
  }
  aplicar(e) {
    if (!e.ligada) return this.energia(false);
    if (!this.estado.ligada) this.energia(true);
    this.estado.velocidade = e.velocidade;
    if (e.efeito === null) this.cor(e.cor); else this.efeito(e.efeito);
    this.brilho(e.brilho);
  }
}

// Torre falsa para testar a interface sem Bluetooth (abra com ?demo).
export function dispositivoFalso(nome, registro) {
  const d = new EventTarget();
  Object.assign(d, { id: 'demo-' + nome, name: nome });
  const canal = d.canal = {
    async readValue() { await espera(20); },
    async writeValueWithoutResponse(b) {
      registro.push([nome, [...b].map((x) => x.toString(16).padStart(2, '0')).join('')]);
    },
  };
  d.gatt = {
    async connect() { await espera(150); return { getPrimaryService: async () => ({ getCharacteristic: async () => canal }) }; },
    disconnect() { d.dispatchEvent(new Event('gattserverdisconnected')); },
  };
  return d;
}

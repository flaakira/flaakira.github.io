// Aba Cenas: lista, editor, escolha de efeitos e barra da cena em andamento.
import { EFEITOS } from './efeitos.js';
import { TODAS, novaEtapa, etapaDoEstado, normalizar, parada, Execucao } from './sequencia.js';

const nomeEfeito = new Map(EFEITOS.map(([id, , nome]) => [id, nome]));
const idDe = (nome) => EFEITOS.find((e) => e[2] === nome)[0];
const cor = (h, brilho, segundos) => novaEtapa({ tipo: 'cor', cor: [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), brilho, segundos });
const efeito = (nome, segundos, velocidade = 50, brilho = 80) => novaEtapa({ tipo: 'efeito', efeito: idDe(nome), segundos, velocidade, brilho });
const MODELOS = {
  'Relaxar': () => ({ suave: true, ordem: 'vaivem', trilhas: { [TODAS]: [cor('#ff7a1a', 45, 60), cor('#ff5a3c', 40, 60), cor('#c03a8a', 35, 60)] } }),
  'Pôr do sol': () => ({ suave: true, vezes: 1, apagarNoFim: true, trilhas: { [TODAS]: [cor('#ffd000', 90, 300), cor('#ff9a20', 70, 300), cor('#ff4a10', 50, 300), cor('#8a1a80', 25, 300)] } }),
  'Dormir em 30 minutos': () => ({ suave: true, vezes: 1, apagarNoFim: true, trilhas: { [TODAS]: [cor('#ff7a1a', 30, 900), cor('#ff2a00', 10, 900)] } }),
  'Festa': () => ({ ordem: 'aleatoria', trilhas: { [TODAS]: ['Mágico', 'Energia 7 cores', 'Salto 7 cores', 'Gradual 7 cores', 'Mágico inverso'].map((n) => efeito(n, 20, 75, 100)) } }),
  'Natal': () => ({ trilhas: { [TODAS]: [cor('#ff0000', 80, 10), efeito('Letreiro vermelho', 15), cor('#06ff00', 80, 10), efeito('Letreiro verde', 15), efeito('Letreiro branco', 15)] } }),
  'Arco-íris': () => ({ suave: true, trilhas: { [TODAS]: ['#ff0000', '#ff7a00', '#ffd000', '#06ff00', '#00d5ff', '#0026ff', '#8a2bff'].map((h) => cor(h, 80, 8)) } }),
  'Cores trocando de torre': (chaves) => ({ modo: 'separadas', trilhas: Object.fromEntries(chaves.map((k, i) => {
    const par = [cor('#0026ff', 80, 10), cor('#ff2f7d', 80, 10)];
    return [k, i % 2 ? par.reverse() : par];
  })) }),
};
const tempo = (s) => (s >= 60 && s % 60 === 0 ? `${s / 60} min` : `${s} s`);

// x: { $, el, torres, escolhidas, rotulo, ler, gravar, avisar, hex, deHex, PRONTAS, favoritos, semAcento,
//      miniatura, preverNaTorre, limparPrevias, antesDeTocar, sincronizar, desligouPorHorario }
export function iniciarCenas(x) {
  const { $, el, torres, rotulo } = x;
  let cenas = x.ler('cenas', []).map(normalizar);
  let tocando = null, previa = null, relogio = null, ultimo = 0;
  let r = null; // rascunho aberto no editor
  let antes = '', aberta = 0, trilha = TODAS;
  const salvarCenas = () => x.gravar('cenas', cenas);
  const botao = (textContent, onclick, extra = {}) => el('button', { type: 'button', textContent, onclick, ...extra });
  const rotular = (n, texto) => { n.setAttribute('aria-label', texto); return n; };

  /* ---------- tocar ---------- */
  // Um Worker marca o tempo: o Chrome atrasa os relógios comuns de abas em segundo plano.
  function ajustarRelogio() {
    const precisa = !!(tocando || previa);
    if (precisa && !relogio) {
      ultimo = Date.now();
      relogio = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 250)'], { type: 'text/javascript' })));
      relogio.onmessage = bater;
    } else if (!precisa && relogio) { relogio.terminate(); relogio = null; }
  }
  function bater() {
    const agora = Date.now(), de = ultimo;
    ultimo = agora;
    if (tocando) {
      // A torre desligou sozinha no horário programado: a cena não pode acendê-la de novo.
      for (const t of tocando.trilhas.flatMap((q) => q.torres)) if (x.desligouPorHorario(t, de, agora)) { tocando.soltar(t); t.marcarDesligada(); }
      if (tocando.tique(agora)) x.sincronizar();
      if (!tocando.viva) tocando = null;
      mostrarBarra();
    }
    if (previa) { previa.tique(agora); if (!previa.viva) pararPrevia(); }
    ajustarRelogio();
  }
  function saidaReal(ajuste) {
    return {
      etapa: (t, e) => t.aplicar({ ligada: e.tipo !== 'apagada', cor: [...e.cor], efeito: e.tipo === 'efeito' ? e.efeito : null, brilho: ajuste.brilho ?? e.brilho, velocidade: ajuste.velocidade ?? e.velocidade }),
      mistura: (t, c, b) => { t.cor(c); b = ajuste.brilho ?? b; if (t.estado.brilho !== b) t.brilho(b); },
      fim: (t, apagar) => { if (apagar) t.energia(false); },
    };
  }
  function tocar(cena, inicio = 0) {
    const alvos = [...torres.values()].filter((t) => (cena.modo === 'juntas' ? x.escolhidas.has(t.id) : cena.trilhas[t.chave]));
    if (!alvos.length) return x.avisar(cena.modo === 'juntas' ? 'Selecione uma torre clicando nela.' : 'As torres desta cena não estão mais no histórico.');
    pararPrevia();
    x.limparPrevias(); // mostra a luz de verdade, não a etapa em edição
    x.antesDeTocar();
    const ajuste = {};
    const e = new Execucao(cena, alvos, saidaReal(ajuste), inicio);
    e.ajuste = ajuste;
    tocando = parada(cena) ? null : e;
    x.sincronizar();
    mostrarBarra(); ajustarRelogio();
  }
  function parar() { tocando = null; mostrarBarra(); ajustarRelogio(); }
  // Quando a pessoa mexe numa torre, ela sai da cena; as outras continuam.
  function soltar(lista) {
    if (!tocando) return;
    lista.forEach((t) => tocando.soltar(t));
    if (!tocando.viva) tocando = null;
    mostrarBarra(); ajustarRelogio();
  }
  const bPausar = botao('Pausar', () => { tocando.pausar(); mostrarBarra(); });
  const textoBarra = el('p');
  $('tocando').append(textoBarra, bPausar, botao('Próxima etapa', () => { tocando.proxima(); if (!tocando.viva) tocando = null; x.sincronizar(); mostrarBarra(); ajustarRelogio(); }), botao('Parar', parar));
  function mostrarBarra() {
    $('tocando').hidden = !tocando;
    x.manterTela();
    if (!tocando) return;
    const [q, ...outras] = tocando.trilhas;
    const texto = `${tocando.pausada ? 'Em pausa' : 'Tocando'}: ${tocando.cena.nome}` + (outras.length ? '' : `, etapa ${q.ordem[q.pos] + 1} de ${q.etapas.length}`);
    if (textoBarra.textContent !== texto) textoBarra.textContent = texto;
    bPausar.textContent = tocando.pausada ? 'Continuar' : 'Pausar';
  }

  /* ---------- prévia na torre desenhada ---------- */
  function pararPrevia() {
    previa = null;
    ajustarRelogio();
    if (r) { $('ver-cena').textContent = 'Ver na tela'; preverEtapa(); } else x.limparPrevias();
  }
  function verCena() {
    if (previa) return pararPrevia();
    const alvos = [...torres.values()].filter((t) => r.modo === 'juntas' || r.trilhas[t.chave]?.length);
    if (!alvos.length) return x.avisar('Adicione uma torre para ver a prévia.');
    x.limparPrevias();
    let atual = new Map();
    previa = new Execucao(normalizar(structuredClone(usada())), alvos, {
      etapa: (t, e) => { atual.set(t, e); x.preverNaTorre(t, e); },
      mistura: (t, c, brilho) => x.preverNaTorre(t, { ...atual.get(t), tipo: 'cor', cor: c, brilho }),
      fim: () => {},
    });
    $('ver-cena').textContent = 'Parar prévia';
    ajustarRelogio();
  }
  // Fora da prévia completa, a torre desenhada mostra a etapa que está sendo editada.
  function preverEtapa() {
    x.limparPrevias();
    const e = etapas()[aberta];
    if (!e || $('p-cenas').hidden) return;
    for (const t of torres.values()) if (r.modo === 'juntas' ? x.escolhidas.has(t.id) : t.chave === trilha) x.preverNaTorre(t, e);
  }

  /* ---------- lista ---------- */
  function amostra(e) {
    if (e.tipo === 'efeito') return x.miniatura(e.efeito, e.velocidade);
    const n = el('i', { className: 'mini' });
    n.style.background = e.tipo === 'cor' ? x.hex(e.cor) : 'transparent';
    if (e.tipo === 'apagada') n.classList.add('vazia');
    return n;
  }
  function resumo(c) {
    const usadas = Object.values(c.trilhas), n = Math.max(...usadas.map((e) => e.length));
    const partes = [n === 1 ? '1 etapa' : `${n} etapas`, c.modo === 'juntas' ? 'torres juntas' : 'cada torre com a sua'];
    if (!parada(c)) partes.push(c.vezes ? (c.vezes === 1 ? 'toca uma vez' : `toca ${c.vezes} vezes`) + (c.apagarNoFim ? ' e apaga' : '') : 'repete sempre');
    return partes.join(', ');
  }
  function listarCenas() {
    $('cenas').replaceChildren(...cenas.map((c) => {
      const faixa = el('span', { className: 'faixas' }, ...Object.values(c.trilhas).map((es) => el('span', { className: 'faixa' }, ...es.slice(0, 12).map(amostra))));
      const b = botao('', () => tocar(c));
      b.append(el('span', { className: 'nome-cena', textContent: c.nome }), faixa, el('small', { textContent: resumo(c) }));
      rotular(b, `Tocar ${c.nome}, ${resumo(c)}`);
      return el('li', {}, b,
        rotular(botao('Editar', () => editar(c)), 'Editar ' + c.nome),
        rotular(botao('Duplicar', () => { cenas.splice(cenas.indexOf(c) + 1, 0, { ...structuredClone(c), id: crypto.randomUUID(), nome: (c.nome.slice(0, 22) + ' (cópia)') }); salvarCenas(); listarCenas(); }), 'Duplicar ' + c.nome),
        rotular(botao('Apagar', () => { if (!confirm(`Apagar a cena ${c.nome}?`)) return; cenas = cenas.filter((o) => o !== c); salvarCenas(); listarCenas(); }), 'Apagar ' + c.nome));
    }));
    if (!cenas.length) $('cenas').append(el('p', { textContent: 'Nenhuma cena salva ainda. Crie uma nova ou comece por um modelo.' }));
  }
  for (const nome of Object.keys(MODELOS)) $('modelo').append(el('option', { textContent: nome }));
  $('modelo').onchange = () => {
    const nome = $('modelo').value, chaves = [...torres.keys()];
    $('modelo').selectedIndex = 0;
    const m = MODELOS[nome](chaves);
    if (m.modo === 'separadas' && chaves.length < 2) return x.avisar('Este modelo precisa de duas torres.');
    editar({ ...m, nome }, true);
  };
  $('nova-cena').onclick = () => editar({ nome: '', trilhas: { [TODAS]: [novaEtapa()] } }, true);
  $('capturar').onclick = () => {
    const lista = [...torres.values()];
    if (!lista.length) return x.avisar('Adicione uma torre primeiro.');
    editar({ nome: '', modo: 'separadas', trilhas: Object.fromEntries(lista.map((t) => [t.chave, [etapaDoEstado(t.estado)]])) }, true);
  };

  /* ---------- editor ---------- */
  const etapas = () => (r.trilhas[r.modo === 'juntas' ? TODAS : trilha] ??= [novaEtapa()]);
  function editar(c, nova = false) {
    r = normalizar(structuredClone(c));
    if (nova) r.nome = c.nome;
    r.nova = nova;
    aberta = 0;
    trilha = Object.keys(r.trilhas).find((k) => torres.has(k)) ?? [...torres.keys()][0] ?? TODAS;
    antes = JSON.stringify(r);
    $('lista-cenas').hidden = true; $('editor').hidden = false;
    $('titulo-editor').textContent = nova ? 'Nova cena' : 'Editar cena';
    $('nome-cena').value = r.nome;
    $('ordem-cena').value = r.ordem;
    $('repetir').value = r.vezes ? 'vezes' : 'sempre';
    $('vezes').value = r.vezes || 1;
    $('no-fim').value = r.apagarNoFim ? 'apagar' : 'manter';
    $('suave').checked = r.suave;
    desenharEditor();
    $('nome-cena').focus({ preventScroll: true });
    $('controles').scrollIntoView({ block: 'nearest' });
  }
  function fechar() {
    r = null; pararPrevia(); x.limparPrevias();
    $('editor').hidden = true; $('lista-cenas').hidden = false;
    listarCenas();
    $('nova-cena').focus();
  }
  // Etapa mudou: atualiza a prévia, sem refazer os campos em uso.
  function mudou() {
    if (previa) pararPrevia(); else preverEtapa();
    $('aviso-pc').hidden = parada(usada());
  }
  // Só as trilhas do modo escolhido; as outras ficam no rascunho caso a pessoa volte atrás.
  function usada() {
    const chaves = r.modo === 'juntas' ? [TODAS] : Object.keys(r.trilhas).filter((k) => k !== TODAS);
    return { ...r, trilhas: Object.fromEntries(chaves.filter((k) => r.trilhas[k]?.length).map((k) => [k, r.trilhas[k]])) };
  }
  const nomeTrilha = (k) => (torres.has(k) ? rotulo(torres.get(k)) : k);

  function desenharEditor(foco) {
    const separadas = r.modo === 'separadas', lista = etapas();
    aberta = Math.min(aberta, lista.length - 1);
    for (const b of $('modo').children) b.setAttribute('aria-pressed', b.dataset.modo === r.modo);
    $('trilhas').hidden = !separadas;
    if (separadas) {
      $('trilhas').replaceChildren(...[...torres.values()].map((t) => {
        const b = botao(rotulo(t), () => { trilha = t.chave; aberta = 0; desenharEditor('trilha-' + t.chave); });
        b.dataset.foco = 'trilha-' + t.chave;
        b.setAttribute('aria-pressed', t.chave === trilha);
        return b;
      }), ...[...torres.keys()].filter((k) => k !== trilha).map((k) => botao(`Copiar etapas para ${nomeTrilha(k)}`, () => {
        r.trilhas[k] = structuredClone(etapas());
        mudou(); x.avisar(`Etapas copiadas para ${nomeTrilha(k)}.`);
      }, { className: 'renomear' })));
    }
    $('etapas').replaceChildren(...lista.map((e, i) => cartaoEtapa(e, i, lista)));
    mudou();
    if (foco) $('editor').querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus();
  }

  function cartaoEtapa(e, i, lista) {
    const titulo = el('span'), detalhe = el('small'), lugar = el('span', { className: 'amostra' });
    const resumir = () => {
      titulo.textContent = `${i + 1}. ` + (e.tipo === 'cor' ? 'Cor fixa' : e.tipo === 'apagada' ? 'Apagada' : nomeEfeito.get(e.efeito));
      detalhe.textContent = [e.tipo !== 'apagada' && `brilho ${e.brilho}%`, e.tipo === 'efeito' && `velocidade ${e.velocidade}%`, `dura ${tempo(e.segundos)}`].filter(Boolean).join(', ');
      lugar.replaceChildren(amostra(e));
    };
    const cabeca = botao('', () => { aberta = aberta === i ? -1 : i; desenharEditor('etapa-' + i); }, { className: 'cabeca' });
    cabeca.dataset.foco = 'etapa-' + i;
    cabeca.append(lugar, titulo, detalhe);
    cabeca.setAttribute('aria-expanded', aberta === i);
    resumir();
    const li = el('li', {}, cabeca);
    if (aberta !== i) return li;
    const mexeu = () => { resumir(); mudou(); };

    const tipos = rotular(el('div', { className: 'segmentos' }, ...[['cor', 'Cor'], ['efeito', 'Efeito'], ['apagada', 'Apagada']].map(([v, n]) => {
      const b = botao(n, () => { e.tipo = v; desenharEditor('tipo-' + v); });
      b.dataset.foco = 'tipo-' + v;
      b.setAttribute('aria-pressed', e.tipo === v);
      return b;
    })), 'Tipo da etapa');
    tipos.setAttribute('role', 'group');
    const corpo = el('div', { className: 'corpo' }, tipos);

    if (e.tipo === 'cor') {
      const exata = el('input', { type: 'color', value: x.hex(e.cor), oninput: (v) => { e.cor = x.deHex(v.target.value); mexeu(); } });
      const prontas = el('div', { className: 'prontas' }, ...Object.entries(x.PRONTAS).map(([nome, h]) => {
        const b = rotular(botao('', () => { e.cor = x.deHex(h); exata.value = h; mexeu(); }, { title: nome }), nome);
        b.style.background = h;
        return b;
      }));
      corpo.append(prontas, el('label', { className: 'linha' }, 'Cor exata ', exata));
    }
    if (e.tipo === 'efeito') corpo.append(botao('Trocar efeito', async () => {
      const [id] = await escolher(false) ?? [];
      if (id !== undefined) e.efeito = id;
      desenharEditor('trocar');
    }, { className: 'trocar' }));
    const faixa = (nome, campo, min) => {
      const v = el('output', { textContent: e[campo] + '%' });
      return el('label', { className: 'linha' }, nome + ' ', el('input', { type: 'range', min, max: 100, value: e[campo], oninput: (ev) => { e[campo] = +ev.target.value; v.textContent = e[campo] + '%'; mexeu(); } }), v);
    };
    if (e.tipo !== 'apagada') corpo.append(faixa('Brilho', 'brilho', 1));
    if (e.tipo === 'efeito') corpo.append(faixa('Velocidade', 'velocidade', 0));

    const minutos = e.segundos >= 60 && e.segundos % 60 === 0;
    const numero = el('input', { type: 'number', min: 1, max: 999, value: minutos ? e.segundos / 60 : e.segundos });
    const unidade = rotular(el('select', {}, el('option', { value: 1, textContent: 'segundos' }), el('option', { value: 60, textContent: 'minutos' })), 'Unidade da duração');
    unidade.value = minutos ? 60 : 1;
    const durar = () => { e.segundos = novaEtapa({ segundos: (+numero.value || 10) * unidade.value }).segundos; numero.value = e.segundos / unidade.value; mexeu(); };
    numero.onchange = unidade.onchange = durar;
    corpo.append(el('div', { className: 'linha' }, el('label', {}, 'Duração ', numero), unidade));

    const mover = (d) => () => { [lista[i], lista[i + d]] = [lista[i + d], lista[i]]; aberta = i + d; desenharEditor('etapa-' + (i + d)); };
    corpo.append(el('div', { className: 'acoes' },
      botao('Subir', mover(-1), { disabled: i === 0 }),
      botao('Descer', mover(1), { disabled: i === lista.length - 1 }),
      botao('Duplicar', () => { lista.splice(i + 1, 0, structuredClone(e)); aberta = i + 1; desenharEditor('etapa-' + (i + 1)); }),
      botao('Remover', () => { lista.splice(i, 1); aberta = Math.max(0, i - 1); desenharEditor('etapa-' + aberta); }, { disabled: lista.length === 1 }),
      botao('Usar este brilho e duração em todas', () => { lista.forEach((o) => { o.brilho = e.brilho; o.segundos = e.segundos; }); desenharEditor('etapa-' + i); x.avisar('Brilho e duração copiados para todas as etapas.'); }, { disabled: lista.length === 1 })));
    li.append(corpo);
    return li;
  }

  const juntar = (novas) => {
    const lista = etapas(), modelo = lista.at(-1);
    lista.push(...novas.map((n) => novaEtapa({ brilho: modelo.brilho, velocidade: modelo.velocidade, segundos: modelo.segundos, ...n })));
    aberta = novas.length === 1 ? lista.length - 1 : -1;
    desenharEditor('etapa-' + (lista.length - novas.length));
  };
  $('mais-cor').onclick = () => juntar([{ tipo: 'cor', cor: x.deHex(Object.values(x.PRONTAS)[etapas().length % 10]) }]);
  $('mais-efeitos').onclick = async () => { const ids = await escolher(true); if (ids?.length) juntar(ids.map((id) => ({ tipo: 'efeito', efeito: id }))); };
  $('mais-apagada').onclick = () => juntar([{ tipo: 'apagada' }]);
  for (const b of $('modo').children) b.onclick = () => {
    if (r.modo === b.dataset.modo) return;
    if (b.dataset.modo === 'separadas') {
      if (!torres.size) return x.avisar('Adicione uma torre primeiro.');
      for (const k of torres.keys()) r.trilhas[k] ??= structuredClone(r.trilhas[TODAS]);
    } else r.trilhas[TODAS] ??= structuredClone(etapas());
    r.modo = b.dataset.modo;
    if (!torres.has(trilha)) trilha = [...torres.keys()][0] ?? TODAS;
    aberta = 0;
    desenharEditor();
  };
  function lerOpcoes() {
    const v = $('repetir').value === 'vezes';
    $('l-vezes').hidden = $('l-fim').hidden = !v;
    if (!r) return;
    r.ordem = $('ordem-cena').value;
    r.vezes = v ? Math.min(999, Math.max(1, Math.round(+$('vezes').value) || 1)) : 0;
    r.apagarNoFim = v && $('no-fim').value === 'apagar';
    r.suave = $('suave').checked;
  }
  for (const id of ['ordem-cena', 'repetir', 'vezes', 'no-fim', 'suave']) $(id).onchange = () => { lerOpcoes(); $('vezes').value = r.vezes || $('vezes').value; mudou(); };
  $('ver-cena').onclick = verCena;
  $('testar-cena').onclick = () => { const c = normalizar(structuredClone(usada())); c.nome = r.nome || 'Teste'; tocar(c); };
  $('nome-cena').oninput = (e) => { r.nome = e.target.value; };
  $('cancelar-cena').onclick = () => { if (JSON.stringify(r) === antes || confirm('Sair sem salvar esta cena?')) fechar(); };
  $('form-cena').onsubmit = (ev) => {
    ev.preventDefault();
    r.nome = r.nome.trim();
    if (!r.nome) { $('nome-cena').value = ''; return $('nome-cena').reportValidity(); }
    const pronta = normalizar(structuredClone(usada()));
    const i = cenas.findIndex((c) => c.id === pronta.id);
    if (i < 0) cenas.push(pronta); else cenas[i] = pronta;
    salvarCenas(); fechar();
    x.avisar(`Cena ${pronta.nome} salva.`);
  };

  /* ---------- escolha de efeitos ---------- */
  for (const o of $('grupo').options) $('grupo-escolha').append(el('option', { textContent: o.textContent }));
  function escolher(varios) {
    const d = $('escolha'), marcados = [];
    $('grupo-escolha').value = 'Básicos'; $('busca-escolha').value = '';
    $('titulo-escolha').textContent = varios ? 'Escolha um ou mais efeitos' : 'Escolha o efeito';
    $('confirmar-escolha').hidden = $('marcar-todos').hidden = !varios;
    const visiveis = () => {
      const g = $('grupo-escolha').value, q = x.semAcento($('busca-escolha').value.trim()), favs = x.favoritos();
      return EFEITOS.filter(([id, grupo, nome]) => (q || g === 'Todos' || (g === 'Favoritos' ? favs.includes(id) : g === grupo)) && x.semAcento(nome).includes(q));
    };
    const contar = () => {
      const itens = visiveis();
      $('confirmar-escolha').disabled = !marcados.length;
      $('confirmar-escolha').textContent = marcados.length > 1 ? `Adicionar ${marcados.length} efeitos` : 'Adicionar efeito';
      $('marcar-todos').disabled = !itens.length;
      $('marcar-todos').textContent = itens.length && itens.every(([id]) => marcados.includes(id)) ? 'Desmarcar todos' : 'Marcar todos desta lista';
    };
    const listar = () => {
      const itens = visiveis();
      $('lista-escolha').replaceChildren(...itens.map(([id, , nome]) => {
        const mini = x.miniatura(id);
        if (!varios) { const b = botao('', () => { marcados.push(id); d.close('ok'); }, { className: 'opcao' }); b.append(mini, el('span', { textContent: nome })); return el('li', {}, b); }
        const caixa = el('input', { type: 'checkbox', checked: marcados.includes(id), onchange: () => { if (caixa.checked) marcados.push(id); else marcados.splice(marcados.indexOf(id), 1); contar(); } });
        return el('li', {}, el('label', { className: 'opcao' }, caixa, mini, el('span', { textContent: nome })));
      }));
      if (!itens.length) $('lista-escolha').append(el('p', { textContent: 'Nenhum efeito aqui.' }));
      contar();
    };
    $('grupo-escolha').onchange = () => { $('busca-escolha').value = ''; listar(); };
    $('busca-escolha').oninput = listar;
    $('marcar-todos').onclick = () => {
      const ids = visiveis().map((e) => e[0]);
      if (ids.every((id) => marcados.includes(id))) ids.forEach((id) => marcados.splice(marcados.indexOf(id), 1));
      else ids.forEach((id) => { if (!marcados.includes(id)) marcados.push(id); });
      listar();
    };
    $('confirmar-escolha').onclick = () => d.close('ok');
    $('cancelar-escolha').onclick = () => d.close('');
    listar();
    d.returnValue = '';
    d.showModal();
    return new Promise((ok) => { d.onclose = () => { $('lista-escolha').replaceChildren(); ok(d.returnValue === 'ok' ? marcados : null); }; });
  }

  lerOpcoes(); listarCenas();
  return {
    soltar, parar,
    ativa: () => !!tocando,
    ajustar: (campo, v) => { if (tocando) tocando.ajuste[campo] = v; },
    // Trocar de aba ou de torre selecionada atualiza a etapa desenhada.
    rever: () => { if (!r) return; if ($('p-cenas').hidden) { if (previa) pararPrevia(); x.limparPrevias(); } else if (!previa) preverEtapa(); },
    redesenhar: () => { if (r) desenharEditor(); else listarCenas(); },
  };
}

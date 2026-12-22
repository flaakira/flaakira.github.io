// Protocolo Bluetooth LE das torres MELK-OA21 (app Magic Lantern).
// Todo comando tem 9 bytes: 7E ... EF, escritos na característica FFF3.
export const SERVICO = '0000fff0-0000-1000-8000-00805f9b34fb';
export const ESCRITA = '0000fff3-0000-1000-8000-00805f9b34fb';
export const PREFIXO = 'MELK-OA21';

const byte = (v, max = 255) => Math.max(0, Math.min(max, Math.round(v)));

export const ligar = () => Uint8Array.of(0x7e, 4, 4, 0xf0, 0, 1, 0xff, 0, 0xef);
export const desligar = () => Uint8Array.of(0x7e, 4, 4, 0, 0, 0, 0xff, 0, 0xef);
export const cor = ([r, g, b]) => Uint8Array.of(0x7e, 7, 5, 3, byte(r), byte(g), byte(b), 0x10, 0xef);
export const brilho = (p) => Uint8Array.of(0x7e, 4, 1, byte(p, 100), 0xff, 0xff, 0xff, 0, 0xef);
export const velocidade = (p) => Uint8Array.of(0x7e, 4, 2, byte(p, 100), 0xff, 0xff, 0xff, 0, 0xef);
export const efeito = (id) => Uint8Array.of(0x7e, 5, 3, byte(id), 6, 0xff, 0xff, 0, 0xef);

// Agendamento: fica gravado na torre, que tem relógio próprio.
// Cada torre guarda um horário de ligar e um de desligar.
// As fontes públicas divergem sobre o primeiro dia da semana; testado na torre real: segunda.
const bitDoDia = (d) => (d + 6) % 7; // d: 0 = domingo ... 6 = sábado; na torre, bit 0 = segunda

export const relogio = (t = new Date()) => Uint8Array.of(0x7e, 7, 0x83, t.getHours(), t.getMinutes(), t.getSeconds(),
  t.getDay() || 7, 0xff, 0xef);

export function horario(tipo, { ativo, hora, dias }) {
  const [h, m] = hora.split(':').map(Number);
  const semana = dias.reduce((s, d) => s | (1 << bitDoDia(d)), 0);
  return Uint8Array.of(0x7e, 8, 0x82, h, m, 0, tipo === 'ligar' ? 0 : 1, (ativo ? 0x80 : 0) | semana, 0xef);
}

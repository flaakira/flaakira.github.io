// Pede a senha antes de carregar o app. Aqui fica só um resumo dela, nunca a senha.
// É uma tranca simples: o código do site é público e roda no navegador de quem abre.
const SAL = '189d0d6ac460ff78e130fc2f3aa4d3c5';
const RESUMO = '6c6ca283327d4ba2112d3080d24b6fa3b1d9ad1d5e74a3594d98b8737d0ffcb4';
const CHAVE = 'torres:entrada';
const $ = (id) => document.getElementById(id);

async function resumir(senha) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  const salt = Uint8Array.from(SAL.match(/../g), (x) => parseInt(x, 16));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, chave, 256);
  return [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function abrir() {
  $('entrada').remove();
  $('app').hidden = false;
  return import('./app.js');
}

// Recarregar a mesma aba não pede de novo; uma aba nova pede.
if (sessionStorage.getItem(CHAVE) === RESUMO) abrir();
else {
  $('entrada').hidden = false;
  $('senha').focus();
  $('entrada').onsubmit = async (e) => {
    e.preventDefault();
    $('entrar').disabled = true;
    $('erro-senha').textContent = '';
    const certa = await resumir($('senha').value.trim()) === RESUMO;
    $('entrar').disabled = false;
    if (certa) { sessionStorage.setItem(CHAVE, RESUMO); return abrir(); }
    $('erro-senha').textContent = 'Senha incorreta. Tente de novo.';
    $('senha').value = '';
    $('senha').focus();
  };
}

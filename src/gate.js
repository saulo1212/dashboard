import './style.css';
// Tela de acesso: o dashboard só carrega depois do código correto.
// Obs.: proteção do lado do cliente (impede acesso casual, não é segurança forte).
const HASH = 'c1de46ac5d801e709515d61717fa1d19b0008b2ecc0ddc284b8ef4adbaae6737';
const KEY = 'dash_auth';

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function unlock() {
  document.getElementById('gate').remove();
  document.body.classList.remove('locked');
  await import('./main.js');
}

function showGate() {
  const form = document.getElementById('gate-form');
  const input = document.getElementById('gate-input');
  const err = document.getElementById('gate-error');
  input.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if ((await sha256(input.value.trim())) === HASH) {
      try { sessionStorage.setItem(KEY, '1'); } catch {}
      unlock();
    } else {
      err.hidden = false;
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
      input.select();
    }
  });
}

let ok = false;
try { ok = sessionStorage.getItem(KEY) === '1'; } catch {}
ok ? unlock() : showGate();

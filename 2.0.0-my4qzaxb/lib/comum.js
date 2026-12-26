// Peças comuns às páginas do app (index.html e, desde a 1.31.0, janela.html): avisos, confirmação e paleta de cor.
// Vieram do shell.js; o visual está no shell.css e no fluido.css.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
export const animMs = () => (reducedMotion.matches ? 0 : 180);

// Tira o prefixo do IPC ("Error invoking remote method ...: Error: [CODIGO] ") para o Lucas ler só a frase.
const semPrefixo = (message) => String(message).replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '').replace(/^\[[A-Z_]+\]\s*/, '');

// Aviso que some sozinho. action = { label, onClick } (1.17.0): botão no aviso, ex.: "Ver" leva à conversa; fecha ao clicar.
export function createToast(box) {
  return function toast(message, { type = 'info', timeout = 3200, action = null } = {}) {
    const t = document.createElement('div');
    t.className = `toast toast-${type}${action ? ' has-action' : ''}`;
    const text = document.createElement('span');
    text.textContent = semPrefixo(message);
    t.append(text);
    const leave = () => {
      if (t.classList.contains('is-leaving')) return;
      t.classList.add('is-leaving');
      setTimeout(() => t.remove(), animMs());
    };
    if (action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'toast-action';
      b.textContent = action.label;
      b.addEventListener('click', () => { leave(); action.onClick(); });
      t.append(b);
    }
    box.append(t);
    setTimeout(leave, timeout);
  };
}

// Confirmação dentro da página (nunca janela do sistema): confirm({ title, message, ... }) -> Promise<bool>.
// confirm.aberta diz se há uma na tela; confirm.cancelar() responde "não" (Esc, painel fechando).
export function createConfirm(layer, { onOpen = null } = {}) {
  let resposta = null;
  function confirm({ title = 'Confirmar', message = '', confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false } = {}) {
    if (resposta) resposta(false);
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'confirm';
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-modal', 'true');
      const h = document.createElement('h2');
      h.textContent = title;
      const p = document.createElement('p');
      p.textContent = message;
      const actions = document.createElement('div');
      actions.className = 'confirm-actions';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn btn-ghost';
      cancel.textContent = cancelLabel;
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.className = `btn btn-primary${danger ? ' btn-danger' : ''}`;
      ok.textContent = confirmLabel;
      actions.append(cancel, ok);
      box.append(h, p, actions);

      const done = (value) => {
        if (resposta !== done) return; // já respondida ou substituída
        resposta = null;
        layer.hidden = true;
        layer.replaceChildren();
        resolve(value);
      };
      resposta = done;
      cancel.addEventListener('click', () => done(false));
      ok.addEventListener('click', () => done(true));
      layer.replaceChildren(box);
      layer.hidden = false;
      if (onOpen) onOpen();
      ok.focus();
    });
  }
  confirm.cancelar = () => { if (resposta) resposta(false); };
  Object.defineProperty(confirm, 'aberta', { get: () => !!resposta });
  return confirm;
}

// Paletas de cor (1.19.0). As cores ficam no theme.css; aqui só o nome vai para <html data-palette>.
export function applyPalette(name) {
  if (name && name !== 'folhinha') document.documentElement.dataset.palette = name;
  else delete document.documentElement.dataset.palette;
}

// Paletas de cor (1.19.0): nome, rótulo e as três cores da amostra. As cores de verdade ficam no theme.css.
export const PALETTES = [
  ['folhinha', 'Folhinha', ['#EEF0EC', '#2340C8', '#F6D924']],
  ['oceano', 'Oceano', ['#E6EFF1', '#0B6A86', '#FF8A5B']],
  ['floresta', 'Floresta', ['#EAEFE6', '#2E6A39', '#E9B949']],
  ['lavanda', 'Lavanda', ['#EEECF5', '#6A3FC8', '#F28CC0']],
  ['terracota', 'Terracota', ['#F2EDE4', '#B4502C', '#D97757']],
  ['grafite', 'Grafite', ['#EBEBEC', '#1D1D1F', '#2EC4B6']],
  ['pb', 'Preto e branco', ['#E3E6DE', '#0B0E0D', '#9A9E9C']], // 1.51.0
];

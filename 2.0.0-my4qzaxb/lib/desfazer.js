// Desfazer (1.29.0, recurso "desfazer"): depois de concluir, apagar, adiar ou mover para Feito, o aviso ganha o
// botão Desfazer por 8 s. snap vem do store (organizer().toggleTask etc.); org.undo(snap) regrava o quadro como
// estava, se ninguém mexeu nele depois. Com o recurso desligado, mostra só o aviso de sempre (ou nada).
import * as recursos from './recursos.js';

export function offerUndo(api, org, snap, message, { always = false } = {}) {
  const on = recursos.ligado('desfazer') && !!snap;
  if (!on) { if (always && message) api.ui.toast(message, { type: 'ok' }); return; }
  api.ui.toast(message, {
    type: 'ok',
    timeout: 8000,
    action: {
      label: 'Desfazer',
      onClick: () => org.undo(snap)
        .then(() => api.ui.toast('Desfeito.', { type: 'ok' }))
        .catch((err) => api.ui.toast(err.message, { type: 'error' })),
    },
  });
}

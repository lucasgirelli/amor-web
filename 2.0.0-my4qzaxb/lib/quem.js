// Os desenhos de quem trabalha (1.46.0): o bonequinho do Claude (com pernas que mexem), a estrela do Gemini, o cubo do Nemotron (1.48.0) e a baleia do DeepSeek (1.52.0).
// Usados na aba Claude (limites e respostas) e na aba Agentes. SVG fixo do app, nunca dado do usuário.
import { h } from './dom.js';

const ESTRELA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c.9 5.6 4.4 9.1 10 10-5.6.9-9.1 4.4-10 10-.9-5.6-4.4-9.1-10-10 5.6-.9 9.1-4.4 10-10z"/></svg>';
const BONECO = '<svg viewBox="0 0 16 12" shape-rendering="crispEdges" aria-hidden="true"><g class="cc-bn-corpo"><path fill="#D97757" d="M2 1h12v7H2zM0 3h2v3H0zM14 3h2v3h-2z"/><path fill="#1C2027" d="M5 3h1v2H5zM10 3h1v2h-1z"/></g><path class="cc-bn-a" fill="#D97757" d="M3 8h1v3H3zM10 8h1v3h-1z"/><path class="cc-bn-b" fill="#D97757" d="M5 8h1v3H5zM12 8h1v3h-1z"/></svg>';
const desenho = (svg) => (cls) => { const s = h('span', { class: cls, 'aria-hidden': 'true' }); s.innerHTML = svg; return s; };
export const estrela = desenho(ESTRELA);
export const boneco = desenho(BONECO);
const CUBO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l8.7 5L12 12 3.3 7z"/><path fill="currentColor" opacity=".7" d="M2.6 8.6l8.5 4.9v8.6l-8.5-4.9z"/><path fill="currentColor" opacity=".45" d="M21.4 8.6l-8.5 4.9v8.6l8.5-4.9z"/></svg>';
export const cubo = desenho(CUBO);
const BALEIA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M1.8 12.2C1.8 8.6 4.8 6.8 8.2 6.8c4 0 5.6 3.1 8 3.1 1.5 0 2.2-1 2.2-2.4-2-.2-3.3-1.4-3.5-3.5 1.9-.3 3.3.2 4.2 1.5.9-1.3 2.2-1.8 4-1.5-.1 2-1.1 3.2-2.6 3.5.3 7-4 12.5-10.5 12.5-4.9 0-8.2-3.2-8.2-7.8zM6.3 10.3a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6z"/></svg>';
export const baleia = desenho(BALEIA);
// Quem responde além do Claude: nome e desenho. A cor vem do CSS (--gem), que o Nemotron e o DeepSeek trocam pela deles.
export const DE_FORA = Object.freeze({ gemini: { nome: 'Gemini', ico: estrela }, nemotron: { nome: 'Nemotron', ico: cubo }, deepseek: { nome: 'DeepSeek', ico: baleia } });
// O DeepSeek não tem limite divulgado: mostra quantas mensagens foram hoje.
export const mensagensHoje = (n) => (n ? `${n} ${n === 1 ? 'mensagem' : 'mensagens'} hoje` : 'nenhuma mensagem hoje');

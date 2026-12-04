// Notebook view: opens and closes the detective's notebook (#notebook in index.html, drawn by js/notebook.js) over the
// first-person game. Same overlay pattern as the examination view: movement pauses, the pointer is released, and
// Escape or N closes it again (captured, so the pause menu does not react to the same key).
//
//   const view = createNotebookView({ host, canOpen, onOpen, onClose });
//   view.open({ tab?, force? })   true if it opened. `force` skips the paused check (used by the pause menu button).
//   view.close()  view.toggle()  view.isOpen()  view.hasNew()  view.dispose()
// While open, ArrowLeft / ArrowRight turn the page and Ctrl+Z undoes the last mark.
import { Notebook } from '../notebook.js';

const FADE_MS = 340;
let shared = null;   // the notebook binds its tools to the page once; later games reuse it through setHost()

function notebookFor(host) {
  if (!shared) shared = new Notebook(host);
  else shared.setHost(host);
  shared.attach();
  return shared;
}

export function createNotebookView({ host, canOpen, onOpen, onClose } = {}) {
  const root = document.getElementById('notebook');
  if (!root) throw new Error('#notebook is missing from index.html');
  const closeBtn = document.getElementById('nb-close');
  const notebook = notebookFor(host);
  let opened = false;
  let hideTimer = 0;

  const api = {
    root,
    notebook,
    isOpen: () => opened,
    hasNew: () => notebook.hasNew(),

    open(o = {}) {
      if (opened) return false;
      if (canOpen && !canOpen(!!o.force)) return false;
      opened = true;
      clearTimeout(hideTimer);
      root.classList.remove('hidden');
      void root.offsetWidth;                       // let the fade start from the hidden state
      root.classList.add('in');
      if (onOpen) onOpen();
      notebook.open({ tab: o.tab, id: o.id });
      return true;
    },

    /** `silent` closes the pad without handing control back to the game (used when another overlay opens straight after). */
    close(o = {}) {
      if (!opened) return false;
      opened = false;
      root.classList.remove('in');
      notebook.onClose();
      hideTimer = setTimeout(() => { if (!opened) root.classList.add('hidden'); }, FADE_MS);
      if (onClose && !o.silent) onClose();         // runs inside the key press or click, so pointer lock can be re-acquired
      return true;
    },

    toggle() { return opened ? api.close() : api.open(); },

    dispose() {
      window.removeEventListener('keydown', onKey, true);
      if (closeBtn) closeBtn.removeEventListener('click', onCloseClick);
      clearTimeout(hideTimer);
      if (opened) { opened = false; notebook.onClose(); }
      root.classList.remove('in');
      root.classList.add('hidden');
    },
  };

  function onKey(e) {
    if (e.target && e.target.tagName === 'INPUT') return;          // the pen is writing a note: the field handles its own keys
    if (opened) {
      if (e.code === 'Escape' || e.code === 'KeyN') {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) api.close();
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault(); e.stopImmediatePropagation();
        notebook.flip(e.code === 'ArrowLeft' ? -1 : 1);
      } else if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault(); e.stopImmediatePropagation();
        notebook.undo();
      }
      return;
    }
    if (e.code === 'KeyN' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (api.open()) { e.preventDefault(); e.stopImmediatePropagation(); }
    }
  }
  const onCloseClick = () => api.close();
  window.addEventListener('keydown', onKey, true);
  if (closeBtn) closeBtn.addEventListener('click', onCloseClick);
  return api;
}

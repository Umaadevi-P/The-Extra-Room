// The arrival card: a short title sequence when a Level is first entered. The Level number, its name, the first line of
// what Ari notices, and Mother's greeting, letterboxed over the live view. Any key or click skips it.
//
//   showArrival({ levelId, beat, onDone, reduceMotion })   beat comes from LEVEL_BEATS in data/story.js
export const ARRIVAL_SECONDS = 5.5;

export function showArrival({ levelId, beat, onDone, reduceMotion = false, parent } = {}) {
  const host = parent || document.getElementById('app') || document.body;
  const root = document.createElement('section');
  root.id = 'fp-arrival';
  root.className = reduceMotion ? 'calm' : '';
  root.setAttribute('role', 'status');
  root.innerHTML = `
    <i class="ar-bar top"></i><i class="ar-bar bottom"></i>
    <div class="ar-body">
      <span class="ar-num">${String(levelId).padStart(2, '0')}</span>
      <div class="ar-text">
        <span class="ar-kicker"></span>
        <h2 class="ar-title"></h2>
        <p class="ar-line"></p>
        <p class="ar-mother"></p>
      </div>
    </div>`;
  root.querySelector('.ar-kicker').textContent = beat.kicker;
  root.querySelector('.ar-title').textContent = beat.title;
  root.querySelector('.ar-line').textContent = beat.arrival;
  root.querySelector('.ar-mother').textContent = `MOTHER: ${beat.mother}`;
  host.appendChild(root);

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    window.removeEventListener('keydown', onKey, true);
    root.removeEventListener('pointerdown', finish);
    root.classList.add('out');
    setTimeout(() => root.remove(), 500);
    if (onDone) onDone();
  };
  const onKey = (e) => { if (e.repeat) return; e.preventDefault(); e.stopImmediatePropagation(); finish(); };
  // wait a beat before accepting a key, so the press that walked through the exit does not skip the card
  setTimeout(() => { if (!done) window.addEventListener('keydown', onKey, true); }, 700);
  root.addEventListener('pointerdown', finish);
  const timer = setTimeout(finish, ARRIVAL_SECONDS * 1000);
  return { finish, element: root };
}

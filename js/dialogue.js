// Builds occupant answers from authored voice lines plus what the player has actually done.
// Nothing here labels anyone as AI. Tells are behavioural: over-precise numbers, knowing the player's name,
// repeated phrasing, no tiredness. Human occupants can be wrong, scared or misleading too.
import { fmtClock } from './util.js';
import { PLAYER_NAME } from './data/story.js';

const lowerFirst = (s) => (/^(I |I'|I\u2019)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const joinVoice = (pre, line) => (pre ? pre + lowerFirst(line) : line);

function fill(str, c, occ) {
  const off = fmtClock(c.bt + (occ.timeOffset || 0));
  const q = Math.round((c.bt + (occ.timeOffset || 0)) / 15) * 15;
  return str
    .replace('{t}', fmtClock(c.bt))
    .replace('{off}', off)
    .replace('{approx}', 'About ' + fmtClock(q).replace(/^0/, ''));
}

function truthLine(round, t) {
  if (round <= 2) return `There is a door ${t.where} that is not on your plan. I did not go in. The light under it looks the wrong colour.`;
  if (round === 3) return `There is more space behind the wall ${t.where} than the plan allows. Look for a panel.`;
  return `Of the doors that are not on the plan, the one ${t.where} never changes. I went away and came back and not a thing had moved.`;
}
function decoyLine(round, d) {
  if (round <= 3) return `There is something wrong with the ${d.name}. I would start there.`;
  return `It is the one ${d.where}. I stood and watched the clock in there for a full minute. It ran backwards.`;
}
function vagueLine(c) {
  const dirs = ['south', 'east', 'north', 'west'];
  return `Something does not add up toward the ${dirs[Math.floor(c.rng.next() * 4)]}. Or perhaps it is only me.`;
}

function strangeAnswer(c, occ) {
  const mode = (occ.truth && occ.truth[c.round]) || 'honest';
  const v = occ.say.voiceClue;
  let line;
  if (mode === 'honest') line = truthLine(c.round, c.extra);
  else if (mode === 'confused') line = c.rng.next() < 0.5 ? truthLine(c.round, c.extra) : vagueLine(c);
  else line = decoyLine(c.round, c.decoyFor(occ.id));
  // honest answers from a human can still be hedged by the player's own reading of them
  return joinVoice(v.pre, line) + v.post;
}

function sawAnswer(c, occ) {
  const evs = c.log.filter((e) => e.type === 'room' || e.type === 'plan' || e.type === 'run').slice(-8);
  if (!evs.length) return occ.ai
    ? `I have not logged you yet, ${PLAYER_NAME}. You are still arriving.`
    : 'I only heard you. You walk like someone trying not to be heard.';
  const ev = c.rng.pick(evs);
  const accurate = c.rng.next() < (occ.reliability || 0.8);
  let name = ev.name;
  if (ev.type === 'room' && !accurate) name = c.rng.pick(c.roomNames.filter((n) => n !== ev.name));
  const clock = fmtClock(ev.bt);
  const dur = Math.max(2, Math.round(ev.dur || 6));
  let text;
  if (occ.ai) {
    if (ev.type === 'room') text = `You entered ${name} at ${clock} and stayed ${dur} seconds. You looked at the wall clock.`;
    else if (ev.type === 'plan') text = `You consulted your plan at ${clock}, for ${dur} seconds. Twice before that, if you count the first time.`;
    else text = `You ran through the ${ev.where || 'corridor'} at ${clock}. Pace: 3.4 metres per second.`;
    if (occ.id === 'hollis') text += ' Noted.';
  } else {
    if (ev.type === 'room') text = c.rng.pick([
      `I saw you go into ${name}. You did not stay long. You came out like someone who had heard something.`,
      `You went through the door of ${name}, a while ago. I think. It all runs together.`,
      `You ducked into ${name} and shut it behind you. I remember because it is the only door I have seen anyone close.`]);
    else if (ev.type === 'plan') text = c.rng.pick([
      'You keep unfolding that plan. Like it might change if you stop looking at it.',
      'I saw you with your plan out. You looked at it like it had said something rude.']);
    else text = c.rng.pick([
      `You were running in the ${ev.where || 'corridor'}. Nobody runs in here. Not twice.`,
      `I heard you in the ${ev.where || 'corridor'} first, and then I saw you. Somebody was in a hurry.`]);
  }
  return text;
}

function othersAnswer(c, occ) {
  const map = occ.say.others || {};
  const present = c.present.filter((o) => o.id !== occ.id && map[o.id]);
  if (!present.length) return 'I do not know anyone well enough to say. Is that strange? It feels strange.';
  const pick = c.rng.shuffle(present).slice(0, 2);
  return pick.map((o) => `${o.name.split(' ')[0]}: ${map[o.id]}`).join('  ');
}

/** Returns {text, mood}. */
export function answer(c, occ, qid) {
  const say = occ.say;
  switch (qid) {
    case 'where': return { text: fill(say.where[0], c, occ), mood: occ.mood };
    case 'self': return { text: fill(say.self[0], c, occ), mood: occ.mood === 'worry' ? 'worry' : 'neutral' };
    case 'human': return { text: say.human[0], mood: occ.ai ? 'cold' : 'worry' };
    case 'time': return { text: fill(say.time[0], c, occ), mood: 'neutral' };
    case 'others': return { text: othersAnswer(c, occ), mood: occ.mood };
    case 'saw': return { text: sawAnswer(c, occ), mood: occ.ai ? 'smile' : 'neutral' };
    case 'strange': return { text: strangeAnswer(c, occ), mood: occ.mood };
    default: return { text: '...', mood: 'neutral' };
  }
}

/**
 * Lines for the Examination_View when the player speaks with a character (Req 5.8).
 * Pure: builds [{ speaker, text, mood }] from the occupant's authored voice in cast.js / story.js.
 * Greeting and self-introduction always appear; once the player has found any Clue the occupant also says
 * what they saw and what they find strange, and with several findings adds the time.
 * @param {object} occ        occupant from OCCUPANTS
 * @param {object} [opts]     { round=1, cluesFound=Set|Array, extraWhere='along this corridor', clockBase=0 }
 */
export function characterLines(occ, opts = {}) {
  if (!occ || !occ.say) return [];
  const found = opts.cluesFound ? (opts.cluesFound.size ?? opts.cluesFound.length ?? 0) : 0;
  let seed = 7;
  const next = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const rng = { next, pick: (a) => a[Math.floor(next() * a.length)], shuffle: (a) => a.slice() };
  const c = {
    round: opts.round || 1, rng, bt: opts.clockBase || 0, log: [], present: [], roomNames: [],
    extra: { where: opts.extraWhere || 'along this corridor' },
    decoyFor: () => ({ name: 'clock', where: 'along this corridor' }),
  };
  const speaker = occ.name;
  const line = (qid) => { const a = answer(c, occ, qid); return { speaker, text: a.text, mood: a.mood }; };
  const out = [{ speaker, text: occ.say.join[0], mood: occ.mood }, line('self')];
  if (found > 0) out.push(line('saw'), line('strange'));
  if (found > 2) out.push(line('time'));
  return out;
}

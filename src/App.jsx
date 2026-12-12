import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Scene from './Scene.jsx';
import { createGame, levelBpm } from './game.js';
import * as audio from './audio.js';
import { wordmarkSVG } from './wordmark.js';

const MARK = wordmarkSVG('THUMPER', 'glyph');

function Beats({ qs }) {
  const slots = Array.from({ length: 8 }, (_, i) => qs[qs.length - 8 + i]);
  return (
    <div className="beats" aria-hidden="true">
      {slots.map((q, i) => (
        <span key={i} className={q === undefined ? 'beat empty' : q < 0.35 ? 'beat miss' : 'beat'} style={q === undefined ? null : { '--q': q }} />
      ))}
    </div>
  );
}

export default function App() {
  const game = useMemo(() => createGame(), []);
  const s = useSyncExternalStore(game.subscribe, game.snapshot);
  const [muted, setMuted] = useState(false);
  const [shared, setShared] = useState(false);

  useEffect(() => {
    window.__game = game;
    const onKey = (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      if (e.target.closest?.('button')) return;
      e.preventDefault();
      if (e.repeat) return;
      audio.ensureAudio();
      if (game.phase === 'calling' || game.phase === 'listen') game.tap();
      else if (game.phase === 'idle') game.plant(0, -14);
      else if (game.phase === 'done' || (game.phase === 'lost' && game.lostShown)) game.reset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game]);

  const share = async () => {
    const r = s.result;
    const url = 'https://mariiateslia.github.io/thumper/';
    const text = r.won
      ? `I called the sandworm at ${r.target} BPM in ${r.seconds.toFixed(1)} s (level ${r.level}). Can you keep the beat? ${url}`
      : `I called ${r.level - 1} sandworm${r.level - 1 === 1 ? '' : 's'} in a row before one lost interest. Can you keep the beat? ${url}`;
    try {
      await navigator.clipboard.writeText(text);
      setShared(true); setTimeout(() => setShared(false), 1800);
    } catch { /* clipboard refused */ }
  };

  let title = null, hint = null;
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  let warn = false;
  const tapHow = touch ? 'Tap the sand' : 'Tap space, or click the sand';
  if (s.phase === 'idle') {
    title = 'Plant a thumper';
    hint = `${touch ? 'Tap' : 'Click'} anywhere on the sand · Level ${s.level}, ${s.target} BPM`;
  } else if (s.phase === 'listen') {
    title = 'Listen. It drums the tempo';
    hint = `${s.target} BPM · play along when you’re ready`;
  } else if (s.phase === 'calling' && s.beats === 0) {
    title = 'Your turn. Keep the beat';
    hint = `${tapHow} at ${s.target} BPM`;
  } else if (s.phase === 'calling') {
    if (s.offBeat) { title = s.drift > 0 ? 'Too fast' : s.drift < 0 ? 'Too slow' : 'Off the beat'; warn = true; }
    else if (s.interest < 0.45) { title = 'It’s losing interest'; warn = true; }
    else title = 'Keep the beat';
  } else if (s.phase === 'swell') { title = 'Here it comes'; }
  else if (s.phase === 'lost' && !s.lostShown) { title = 'It turned away'; warn = true; }
  const bpmClass = s.bpm == null ? '' : Math.abs(s.bpm - s.target) <= 10 ? 'on' : 'off';

  return (
    <div className="app" data-phase={s.phase}>
      <Scene game={game} />
      <header className="top">
        <div className="brand">
          <span className="mark" dangerouslySetInnerHTML={{ __html: MARK }} />
          <span className="sub">Level {s.level} · {s.target} BPM{s.best ? ` · Best: level ${s.best}` : ''}</span>
        </div>
        <button
          className="sound"
          onClick={() => { audio.ensureAudio(); audio.setMuted(!muted); setMuted(!muted); }}
          aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
        >
          {muted ? 'Sound off' : 'Sound on'}
        </button>
      </header>

      <div className={`hero ${s.phase === 'idle' ? 'show' : ''}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: MARK }} />
      <div className={`prompt ${title ? 'show' : ''}`} aria-live="polite">
        <div className={`title ${warn ? 'warn' : ''}`}>{title}</div>
        {hint && <div className="hint">{hint}</div>}
        {s.phase === 'listen' && (
          <div className="count" aria-hidden="true">
            {[1, 2, 3, 4].map((n) => <span key={n} className={n <= s.countBeat ? 'on' : ''} />)}
          </div>
        )}
      </div>

      <footer className={`hud ${(s.phase === 'calling' || s.phase === 'listen') && s.beats > 0 ? 'show' : ''}`}>
        <Beats qs={s.lastQ} />
        <div className="stat"><span className="k">Tempo</span><span className={`v bpm ${bpmClass}`}>{s.bpm ?? '—'}<small> / {s.target}</small></span></div>
        <div className="stat"><span className="k">Worm</span><span className="v">{s.distance}<small> m</small></span></div>
      </footer>

      {s.phase === 'done' && s.result && (
        <div className="card" role="dialog" aria-label="Result">
          <div className="k">Level {s.result.level} · The worm answered</div>
          <div className="big">{s.result.seconds.toFixed(1)} <span>s to call it</span></div>
          <div className="row">
            <div><span className="k">Your tempo</span><span className="v">{s.result.bpm} <small>/ {s.result.target} BPM</small></span></div>
            <div><span className="k">Best</span><span className="v">{s.result.newBest ? 'New!' : `Level ${s.result.best}`}</span></div>
          </div>
          <div className="actions">
            <button className="primary" onClick={() => game.reset()}>Next · {levelBpm(s.result.level + 1)} BPM</button>
            <button onClick={share}>{shared ? 'Copied' : 'Copy score'}</button>
          </div>
        </div>
      )}
      {s.phase === 'lost' && s.lostShown && s.result && (
        <div className="card" role="dialog" aria-label="Result">
          <div className="k">It didn’t hear you</div>
          <div className="big">{s.result.level - 1} <span>{s.result.level - 1 === 1 ? 'worm' : 'worms'} called in a row</span></div>
          <div className="row">
            <div><span className="k">Lost at</span><span className="v">{levelBpm(s.result.level)} <small>BPM</small></span></div>
            <div><span className="k">Best</span><span className="v">{s.result.best ? `Level ${s.result.best}` : '—'}</span></div>
          </div>
          <div className="actions">
            <button className="primary" onClick={() => game.reset()}>Start over</button>
            <button onClick={share}>{shared ? 'Copied' : 'Copy score'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

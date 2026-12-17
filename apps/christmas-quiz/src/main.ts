import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './styles.css';
import {
  ACCESSORIES,
  BOTTOM_COLORS,
  HAIR_COLORS,
  HATS,
  renderAvatarSvg,
  SKIN_COLORS,
  TOP_COLORS,
} from './avatar';
import { createRoom, RoomSocket, roomInfo } from './net';
import {
  MODE_LABELS,
  QUESTION_EXAMPLES,
  type AvatarLook,
  type GameMode,
  type Question,
  type RoomPublicState,
  type RoomSize,
  type ServerMessage,
} from './shared/protocol';
import {
  addMoney,
  getPlayerId,
  grantPlacementRewards,
  loadAvatar,
  loadMoney,
  loadNickname,
  loadUnlocks,
  markTutorialSeen,
  saveAvatar,
  saveNickname,
  saveUnlocks,
  tutorialSeen,
} from './storage';

type Screen =
  | 'nickname'
  | 'room_size'
  | 'tutorial_ask'
  | 'tutorial'
  | 'home'
  | 'room'
  | 'shop';

const app = document.querySelector<HTMLDivElement>('#app')!;
const playerId = getPlayerId();
const assetBase = import.meta.env.BASE_URL;
document.documentElement.style.setProperty('--cq-bg', `url("${assetBase}bg-festive.webp")`);
document.documentElement.style.setProperty('--cq-lights', `url("${assetBase}lights.webp")`);
document.documentElement.style.setProperty('--cq-cane', `url("${assetBase}ornament-cane.webp")`);
document.documentElement.style.setProperty('--cq-bell', `url("${assetBase}ornament-bell.webp")`);
document.documentElement.style.setProperty('--cq-gift', `url("${assetBase}ornament-gift.webp")`);

let screen: Screen = 'nickname';
let nickname = loadNickname().nickname;
let remember = loadNickname().remember;
let avatar: AvatarLook = loadAvatar();
let roomSize: RoomSize = 'small';
let roomCode = '';
let asHost = false;
let state: RoomPublicState | null = null;
let toast = '';
let toastBad = false;
let hackBoxes: Array<'money' | 'hack'> | null = null;
let answerDraft = '';
let rewarded = false;
let shopMsg = '';

const socket = new RoomSocket({
  onOpen: () => {
    socket.send({
      type: 'hello',
      playerId,
      nickname,
      avatar,
      asHost,
    });
  },
  onClose: () => {
    if (screen === 'room') {
      toast = 'Disconnected. Check your network and rejoin.';
      toastBad = true;
      render();
    }
  },
  onMessage: (msg) => onServer(msg),
});

function onServer(msg: ServerMessage) {
  if (msg.type === 'welcome' || msg.type === 'state') {
    state = msg.state;
    if (msg.type === 'welcome') screen = 'room';
    maybeGrantRewards();
    render();
    return;
  }
  if (msg.type === 'error') {
    toast = msg.message;
    toastBad = true;
    render();
    return;
  }
  if (msg.type === 'answer_result') {
    toast = msg.correct ? `Correct! +${msg.points}` : 'Not quite — try the next one!';
    toastBad = !msg.correct;
    render();
    return;
  }
  if (msg.type === 'hack_boxes') {
    hackBoxes = msg.boxes;
    render();
  }
}

function maybeGrantRewards() {
  if (!state || state.phase !== 'results' || rewarded || asHost) return;
  const me = state.players.find((p) => p.id === playerId);
  if (!me) return;
  const place = state.winners.findIndex((w) => w === me.nickname) + 1;
  if (place > 0) grantPlacementRewards(place);
  if (state.mode === 'cafe' || state.mode === 'hack') {
    addMoney(me.money);
  }
  rewarded = true;
}

function heroBlock(titleHtml: string): string {
  return `<div class="hero">
    <img src="${import.meta.env.BASE_URL}hero-banner.webp" alt="" />
    <div class="hero-scrim"><h1 class="brand">${titleHtml}</h1></div>
  </div>`;
}

function shell(body: string, opts?: { heroTitle?: string }): string {
  const hero = opts?.heroTitle ? heroBlock(opts.heroTitle) : '';
  return `<div class="scene">
    <div class="lights" aria-hidden="true"></div>
    <div class="float-ornament a" aria-hidden="true"></div>
    <div class="float-ornament b" aria-hidden="true"></div>
    <div class="float-ornament c" aria-hidden="true"></div>
    <div class="shell flash">${hero}${body}${
      toast
        ? `<div class="toast ${toastBad ? 'bad' : ''}">${escapeHtml(toast)}</div>`
        : ''
    }</div>
  </div>`;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderNickname() {
  return shell(
    `
    <p class="lede">A bright Christmas party quiz for friends and family.</p>
    <div class="stack">
      <label>Your nickname
        <input id="nick" type="text" maxlength="16" value="${escapeHtml(nickname)}" placeholder="e.g. Goji" />
      </label>
      <label class="checkbox">
        <input id="remember" type="checkbox" ${remember ? 'checked' : ''} />
        Remember me
      </label>
      <button class="btn" id="nick-go">Continue</button>
    </div>
  `,
    { heroTitle: 'Christmas <span>Quiz</span>' },
  );
}

function renderRoomSize() {
  const opts: Array<{ id: RoomSize; title: string; desc: string }> = [
    { id: 'small', title: 'Small room', desc: '2–4 players' },
    { id: 'medium', title: 'Medium room', desc: '4–8 players' },
    { id: 'large', title: 'Large room', desc: '10+ players' },
  ];
  return shell(`
    <h1 class="brand">Pick a <span>room</span></h1>
    <p class="lede">How big should the Christmas party be?</p>
    <div class="choice-grid">
      ${opts
        .map(
          (o) => `
        <button class="choice ${roomSize === o.id ? 'selected' : ''}" data-size="${o.id}">
          <strong>${o.title}</strong>
          <div class="muted">${o.desc}</div>
        </button>`,
        )
        .join('')}
    </div>
    <div class="row" style="margin-top:1rem">
      <button class="btn" id="size-go">Next</button>
    </div>
  `);
}

function renderTutorialAsk() {
  return shell(`
    <h1 class="brand">First <span>time?</span></h1>
    <p class="lede">Want a quick lesson on how to play?</p>
    <div class="row">
      <button class="btn gold" id="tut-yes">Yes</button>
      <button class="btn secondary" id="tut-no">No</button>
    </div>
  `);
}

function renderTutorial() {
  return shell(`
    <h1 class="brand">How to <span>play</span></h1>
    <div class="stack panel">
      <p><strong>1.</strong> Host makes a room and shares the code.</p>
      <p><strong>2.</strong> Friends join, then dress up their character.</p>
      <p><strong>3.</strong> Host writes Christmas questions.</p>
      <p><strong>4.</strong> Host picks one fun mode and presses Start.</p>
      <p><strong>5.</strong> Players answer and play — host watches like a teacher.</p>
    </div>
    <button class="btn" id="tut-done">Got it!</button>
  `);
}

function renderHome() {
  return shell(
    `
    <p class="lede">Hi ${escapeHtml(nickname)}! Coins in your pocket: <strong>${loadMoney()}</strong></p>
    <div class="stack">
      <button class="btn" id="host-btn">I am the host — create room</button>
      <div class="panel stack">
        <label>Join with room code
          <input id="join-code" type="text" inputmode="numeric" maxlength="4" placeholder="1234" />
        </label>
        <button class="btn secondary" id="join-btn">Join room</button>
      </div>
      <button class="btn gold" id="shop-btn">Visit the little shop</button>
    </div>
  `,
    { heroTitle: 'Christmas <span>Quiz</span>' },
  );
}

function renderShop() {
  const unlocks = loadUnlocks();
  const money = loadMoney();
  const items = [
    { key: 'hat:top-hat', label: 'Top hat', cost: 30, kind: 'hats' as const, value: 'crown' },
    { key: 'acc:candy', label: 'Candy cane', cost: 20, kind: 'accessories' as const, value: 'candy' },
    { key: 'acc:bells', label: 'Jingle bells', cost: 25, kind: 'accessories' as const, value: 'bells' },
  ];
  return shell(`
    <h1 class="brand">Little <span>shop</span></h1>
    <p class="lede">You have <strong>${money}</strong> coins. ${escapeHtml(shopMsg)}</p>
    <div class="shop-grid">
      ${items
        .map((item) => {
          const owned = unlocks[item.kind].includes(item.value);
          return `<button class="choice" data-buy="${item.key}" ${owned ? 'disabled' : ''}>
            <strong>${item.label}</strong>
            <div class="muted">${owned ? 'Owned' : `${item.cost} coins`}</div>
          </button>`;
        })
        .join('')}
    </div>
    <button class="btn ghost" id="shop-back" style="margin-top:1rem">Back</button>
  `);
}

function me() {
  return state?.players.find((p) => p.id === playerId);
}

function renderRoom() {
  if (!state) {
    return shell(`<h1 class="brand">Connecting…</h1><p class="lede">Room ${escapeHtml(roomCode)}</p>`);
  }

  const phase = state.phase;
  const self = me();
  const hostView = Boolean(self?.isHost);

  let body = `
    <div class="row" style="justify-content:space-between">
      <div>
        <h1 class="brand" style="font-size:1.8rem">Room <span>${escapeHtml(state.code)}</span></h1>
        <p class="muted">${escapeHtml(state.message)}</p>
      </div>
      <span class="pill">${hostView ? 'Host' : 'Player'} · ${state.players.filter((p) => !p.isHost).length}/${state.maxPlayers}</span>
    </div>
  `;

  if (phase === 'lobby') {
    body += `
      <div class="code-xl">${escapeHtml(state.code)}</div>
      <div class="player-list panel">
        ${state.players
          .map(
            (p) => `<div class="player-chip">${renderAvatarSvg(p.avatar, 42)} <strong>${escapeHtml(p.nickname)}</strong> ${p.isHost ? '<span class="pill">host</span>' : ''}</div>`,
          )
          .join('')}
      </div>
      ${
        hostView
          ? `<button class="btn" id="open-dress">Everyone dress up</button>`
          : `<p class="lede">Waiting for the host…</p>`
      }
    `;
  }

  if (phase === 'dress') {
    body += renderDress(hostView);
  }

  if (phase === 'prep') {
    body += hostView ? renderPrep() : `<div class="panel"><p class="lede">Host is writing Christmas questions. Hang tight!</p></div>`;
  }

  if (phase === 'mode_select') {
    body += hostView ? renderModeSelect() : `<div class="panel"><p class="lede">Host is picking a mode…</p></div>`;
  }

  if (phase === 'playing' && state.mode) {
    body += renderPlaying(hostView, state.mode);
  }

  if (phase === 'results') {
    body += renderResults(hostView);
  }

  return shell(body);
}

function renderDress(hostView: boolean) {
  if (hostView) {
    const waiting = state!.players.filter((p) => !p.isHost && !p.dressed);
    return `
      <div class="panel">
        <p class="lede">Players are dressing up…</p>
        <div class="player-list">
          ${state!.players
            .filter((p) => !p.isHost)
            .map(
              (p) =>
                `<div class="player-chip">${renderAvatarSvg(p.avatar, 42)} ${escapeHtml(p.nickname)} — ${p.dressed ? 'ready' : 'still picking'}</div>`,
            )
            .join('')}
        </div>
        ${waiting.length ? '' : '<p class="muted">All ready — moving to questions…</p>'}
      </div>`;
  }

  const unlocks = loadUnlocks();
  return `
    <div class="avatar-stage">${renderAvatarSvg(avatar, 140)}
      <strong>${escapeHtml(nickname)}</strong>
    </div>
    <div class="stack">
      <div><div class="muted">Skin</div><div class="swatches" data-key="skin">${SKIN_COLORS.map((c) => swatch(c, avatar.skin)).join('')}</div></div>
      <div><div class="muted">Hair</div><div class="swatches" data-key="hair">${HAIR_COLORS.map((c) => swatch(c, avatar.hair)).join('')}</div></div>
      <div><div class="muted">Top</div><div class="swatches" data-key="top">${TOP_COLORS.map((c) => swatch(c, avatar.top)).join('')}</div></div>
      <div><div class="muted">Pants</div><div class="swatches" data-key="bottom">${BOTTOM_COLORS.map((c) => swatch(c, avatar.bottom)).join('')}</div></div>
      <label>Hat
        <select id="hat">${HATS.filter((h) => unlocks.hats.includes(h) || h === 'none' || h === 'santa' || h === 'beanie' || h === 'earmuffs').map((h) => `<option value="${h}" ${avatar.hat === h ? 'selected' : ''}>${h}</option>`).join('')}</select>
      </label>
      <label>Accessory
        <select id="acc">${ACCESSORIES.filter((a) => unlocks.accessories.includes(a) || a === 'none' || a === 'scarf' || a === 'glasses').map((a) => `<option value="${a}" ${avatar.accessory === a ? 'selected' : ''}>${a}</option>`).join('')}</select>
      </label>
      <button class="btn" id="dress-done">I'm ready!</button>
    </div>`;
}

function swatch(color: string, current: string) {
  return `<button type="button" class="swatch ${color === current ? 'on' : ''}" data-color="${color}" style="background:${color}"></button>`;
}

function renderPrep() {
  return `
    <div class="stack">
      <div class="panel">
        <strong>Question examples (demo only — write your own)</strong>
        <ul>
          ${QUESTION_EXAMPLES.map((q) => `<li class="muted">${escapeHtml(q.prompt)}</li>`).join('')}
        </ul>
      </div>
      <div class="panel stack">
        <label>Type
          <select id="q-kind"><option value="choice">Multiple choice</option><option value="text">Type the answer</option></select>
        </label>
        <label>Question
          <input id="q-prompt" type="text" placeholder="About Christmas…" />
        </label>
        <div id="q-choices">
          <label>A <input data-choice="0" type="text" /></label>
          <label>B <input data-choice="1" type="text" /></label>
          <label>C <input data-choice="2" type="text" /></label>
          <label>D <input data-choice="3" type="text" /></label>
          <label>Correct answer (copy one choice)
            <input id="q-answer" type="text" />
          </label>
        </div>
        <div id="q-text-answer" class="stack" hidden>
          <label>Correct answer <input id="q-answer-text" type="text" /></label>
        </div>
        <button class="btn secondary" id="add-q">Add question</button>
      </div>
      <div class="panel">
        <strong>${state!.questions.length} questions ready</strong>
        <div class="player-list" style="margin-top:0.5rem">
          ${state!.questions
            .map(
              (q) =>
                `<div class="player-chip"><span>${escapeHtml(q.prompt)}</span><button class="btn ghost" data-del-q="${q.id}" style="padding:0.35rem 0.7rem;width:auto">Remove</button></div>`,
            )
            .join('') || '<p class="muted">No questions yet</p>'}
        </div>
      </div>
      <button class="btn" id="to-modes" ${state!.questions.length < 1 ? 'disabled' : ''}>Pick a mode</button>
    </div>`;
}

function renderModeSelect() {
  const modes = Object.entries(MODE_LABELS) as Array<[GameMode, string]>;
  return `
    <div class="choice-grid">
      ${modes
        .map(
          ([id, label]) => `
        <button class="choice mode-card ${state!.mode === id ? 'selected' : ''}" data-mode="${id}">
          <strong>${label}</strong>
          <span class="muted">${modeBlurb(id)}</span>
        </button>`,
        )
        .join('')}
    </div>
    <div class="row" style="margin-top:1rem">
      <button class="btn" id="start-game" ${state!.mode ? '' : 'disabled'}>Start game</button>
    </div>`;
}

function modeBlurb(mode: GameMode): string {
  switch (mode) {
    case 'classic':
      return 'Fast & correct answers win';
    case 'workshop':
      return 'Teams craft + quiz';
    case 'race':
      return 'Keep running; correct answers dash ahead';
    case 'icebergs':
      return 'Correct = jump; wrong = wait';
    case 'snowball':
      return 'Hit others; answer to revive';
    case 'cafe':
      return 'Cook treats, sell for money';
    case 'hack':
      return 'Boxes of money or hack passwords';
  }
}

function currentQuestion(): Question | null {
  if (!state) return null;
  return state.questions[state.questionIndex] ?? null;
}

function renderPlaying(hostView: boolean, mode: GameMode) {
  const q = currentQuestion();
  let extra = '';

  if (mode === 'race') {
    extra += `<div class="track">${state!.players
      .filter((p) => !p.isHost)
      .map(
        (p) =>
          `<div class="racer" style="left:${Math.min(92, p.position)}%">${renderAvatarSvg(p.avatar, 36)}<div>${escapeHtml(p.nickname)}</div></div>`,
      )
      .join('')}</div>`;
  }

  if (mode === 'icebergs') {
    extra += state!.players
      .filter((p) => !p.isHost)
      .map((p) => {
        const cells = Array.from({ length: 11 }, (_, i) => {
          const cls = i === 10 ? 'ice goal' : 'ice';
          return `<div class="${cls} ${i === Math.floor(p.position) ? 'on' : ''}"></div>`;
        }).join('');
        return `<div><strong>${escapeHtml(p.nickname)}</strong><div class="ice-path">${cells}</div></div>`;
      })
      .join('');
  }

  if (mode === 'workshop') {
    const self = me();
    extra += `
      <div class="panel">
        <p><strong>Guest order:</strong> ${escapeHtml(state!.guestOrder || '…')}</p>
        <div class="player-list">
          ${state!.teams.map((t) => `<div class="pill">${escapeHtml(t.name)} · ${t.score} pts</div>`).join('')}
        </div>
        ${
          !hostView && self
            ? `<div class="row" style="margin-top:0.75rem">
                ${self.isLeader ? `<button class="btn secondary" id="get-mug">Find mug</button>` : ''}
                <button class="btn secondary" id="get-mat">Find materials</button>
                <button class="btn" id="craft">Put in mug & craft</button>
              </div>
              <p class="muted">Materials: ${self.materials} · Crafts: ${self.crafts} · Mug: ${
                state!.players.find((p) => p.teamId === self.teamId && p.isLeader)?.hasMug ? 'yes' : 'no'
              }</p>`
            : ''
        }
      </div>`;
  }

  if (mode === 'snowball') {
    const self = me();
    extra += `
      <div class="arena">
        ${state!.players
          .filter((p) => !p.isHost)
          .map(
            (p) => `
          <div class="fighter ${p.alive ? '' : 'down'}">
            ${renderAvatarSvg(p.avatar, 64)}
            <div><strong>${escapeHtml(p.nickname)}</strong></div>
            <div class="muted">hits ${p.hits}</div>
            ${
              !hostView && self?.alive && p.id !== self.id && p.alive
                ? `<button class="btn" data-throw="${p.id}" style="margin-top:0.4rem;padding:0.45rem 0.7rem">Throw!</button>`
                : ''
            }
          </div>`,
          )
          .join('')}
      </div>
      <p class="muted">Time left: ${
        state!.roundEndsAt ? Math.max(0, Math.ceil((state!.roundEndsAt - Date.now()) / 1000)) : '—'
      }s</p>`;
  }

  if (mode === 'cafe') {
    const self = me();
    extra += `
      <div class="arena">
        ${state!.players
          .filter((p) => !p.isHost)
          .map(
            (p) => `
          <div class="fighter">
            ${renderAvatarSvg(p.avatar, 56)}
            <div><strong>${escapeHtml(p.nickname)}'s stall</strong></div>
            <div class="muted">Food ×${p.stallFood} · tier ${p.foodTier} · $${p.money}</div>
            ${
              !hostView && self && p.id !== self.id && p.stallFood > 0
                ? `<button class="btn secondary" data-buy-stall="${p.id}">Buy</button>`
                : ''
            }
          </div>`,
          )
          .join('')}
      </div>`;
  }

  if (mode === 'hack') {
    const self = me();
    if (!hostView && self && !self.passwordSet) {
      extra += `
        <div class="panel stack">
          <label>Set your secret password
            <input id="hack-pass" type="text" placeholder="blah blah blah" />
          </label>
          <button class="btn" id="set-pass">Save password</button>
        </div>`;
    }
    if (!hostView && self?.waitingBoxes && hackBoxes) {
      extra += `
        <p class="lede">Pick a secret box!</p>
        <div class="boxes">
          <button class="box" data-box="0">1</button>
          <button class="box" data-box="1">2</button>
          <button class="box" data-box="2">3</button>
        </div>`;
    }
    if (!hostView && self?.canHack) {
      extra += `
        <div class="panel stack">
          <label>Guess someone's password
            <select id="hack-target">${state!.players
              .filter((p) => !p.isHost && p.id !== self.id)
              .map((p) => `<option value="${p.id}">${escapeHtml(p.nickname)}</option>`)
              .join('')}</select>
          </label>
          <input id="hack-guess" type="text" placeholder="password guess" />
          <button class="btn" id="do-hack">Hack!</button>
        </div>`;
    }
    extra += `<div class="panel"><div class="muted">Money board</div>${state!.players
      .filter((p) => !p.isHost)
      .map((p) => `<div>${escapeHtml(p.nickname)}: $${p.money}</div>`)
      .join('')}</div>`;
  }

  const showQuiz =
    q &&
    !hostView &&
    !(mode === 'hack' && me() && !me()!.passwordSet) &&
    !(mode === 'snowball' && me()?.alive && false) &&
    (mode !== 'snowball' || !me()?.alive || true);

  let quiz = '';
  if (hostView) {
    quiz = `<div class="panel"><p class="lede">You are the host — watch the players. Current Q: ${
      q ? escapeHtml(q.prompt) : '—'
    }</p>
    <button class="btn ghost" id="end-round">End round now</button></div>`;
  } else if (showQuiz && q) {
    const needRevive = mode === 'snowball' && me() && !me()!.alive;
    quiz = `
      <div class="panel">
        ${needRevive ? `<p class="toast bad">You're hit! Answer to revive.</p>` : ''}
        <p class="q-prompt">${escapeHtml(q.prompt)}</p>
        ${
          q.kind === 'choice' && q.choices
            ? `<div class="choice-grid">${q.choices
                .map(
                  (c) =>
                    `<button class="choice" data-answer="${escapeHtml(c)}">${escapeHtml(c)}</button>`,
                )
                .join('')}</div>`
            : `<div class="row">
                <input id="text-ans" type="text" value="${escapeHtml(answerDraft)}" placeholder="Type your answer" style="flex:1" />
                <button class="btn" id="submit-ans">Send</button>
              </div>`
        }
      </div>`;
  }

  return extra + quiz;
}

function renderResults(hostView: boolean) {
  return `
    <div class="panel stack">
      <h2 style="margin:0">Results</h2>
      <p class="lede">${escapeHtml(state!.message)}</p>
      <ol>
        ${state!.winners.map((w) => `<li><strong>${escapeHtml(w)}</strong></li>`).join('')}
      </ol>
      <div class="player-list">
        ${state!.players
          .filter((p) => !p.isHost)
          .map(
            (p) =>
              `<div class="player-chip">${renderAvatarSvg(p.avatar, 40)} ${escapeHtml(p.nickname)} · score ${p.score}${
                typeof p.money === 'number' && (state!.mode === 'cafe' || state!.mode === 'hack')
                  ? ` · $${p.money}`
                  : ''
              }</div>`,
          )
          .join('')}
      </div>
      ${hostView ? `<button class="btn" id="play-again">Play again</button>` : `<p class="muted">Waiting for host…</p>`}
      <button class="btn ghost" id="leave-room">Leave room</button>
    </div>`;
}

function render() {
  let html = '';
  switch (screen) {
    case 'nickname':
      html = renderNickname();
      break;
    case 'room_size':
      html = renderRoomSize();
      break;
    case 'tutorial_ask':
      html = renderTutorialAsk();
      break;
    case 'tutorial':
      html = renderTutorial();
      break;
    case 'home':
      html = renderHome();
      break;
    case 'shop':
      html = renderShop();
      break;
    case 'room':
      html = renderRoom();
      break;
  }
  app.innerHTML = html;
  bind();
}

function afterNickname() {
  if (tutorialSeen()) {
    screen = 'home';
  } else {
    screen = 'tutorial_ask';
  }
  render();
}

function bind() {
  const nickGo = document.querySelector('#nick-go');
  if (nickGo) {
    nickGo.addEventListener('click', () => {
      const input = document.querySelector<HTMLInputElement>('#nick')!;
      const rem = document.querySelector<HTMLInputElement>('#remember')!;
      nickname = input.value.trim();
      if (!nickname) {
        toast = 'Please enter a nickname';
        toastBad = true;
        render();
        return;
      }
      remember = rem.checked;
      saveNickname(nickname, remember);
      toast = '';
      screen = 'room_size';
      render();
    });
  }

  document.querySelectorAll<HTMLButtonElement>('[data-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      roomSize = btn.dataset.size as RoomSize;
      render();
    });
  });

  document.querySelector('#size-go')?.addEventListener('click', () => {
    afterNickname();
  });

  document.querySelector('#tut-yes')?.addEventListener('click', () => {
    screen = 'tutorial';
    render();
  });
  document.querySelector('#tut-no')?.addEventListener('click', () => {
    markTutorialSeen();
    screen = 'home';
    render();
  });
  document.querySelector('#tut-done')?.addEventListener('click', () => {
    markTutorialSeen();
    screen = 'home';
    render();
  });

  document.querySelector('#host-btn')?.addEventListener('click', async () => {
    try {
      toast = 'Creating room…';
      toastBad = false;
      render();
      const room = await createRoom(roomSize);
      roomCode = room.code;
      asHost = true;
      rewarded = false;
      socket.connect(roomCode);
    } catch (e) {
      toast = e instanceof Error ? e.message : 'Could not create room';
      toastBad = true;
      render();
    }
  });

  document.querySelector('#join-btn')?.addEventListener('click', async () => {
    const code = document
      .querySelector<HTMLInputElement>('#join-code')!
      .value.replace(/\D/g, '')
      .slice(0, 4);
    if (!/^\d{4}$/.test(code)) {
      toast = 'Enter a 4-digit room code';
      toastBad = true;
      render();
      return;
    }
    try {
      const info = await roomInfo(code);
      if (!info.ok) {
        throw new Error('Room not found. Ask the host to create the room again.');
      }
      if (!info.hasHost) {
        throw new Error('Host is still opening the room. Wait a second and try again.');
      }
      roomCode = code;
      asHost = false;
      rewarded = false;
      socket.connect(code);
      toast = 'Joining…';
      toastBad = false;
      render();
    } catch (e) {
      toast = e instanceof Error ? e.message : 'Could not join';
      toastBad = true;
      render();
    }
  });

  document.querySelector('#shop-btn')?.addEventListener('click', () => {
    shopMsg = '';
    screen = 'shop';
    render();
  });
  document.querySelector('#shop-back')?.addEventListener('click', () => {
    screen = 'home';
    render();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.buy!;
      const unlocks = loadUnlocks();
      const money = loadMoney();
      const catalog: Record<string, { cost: number; apply: () => void }> = {
        'hat:top-hat': {
          cost: 30,
          apply: () => {
            unlocks.hats.push('crown');
          },
        },
        'acc:candy': {
          cost: 20,
          apply: () => {
            unlocks.accessories.push('candy');
          },
        },
        'acc:bells': {
          cost: 25,
          apply: () => {
            unlocks.accessories.push('bells');
          },
        },
      };
      const item = catalog[key];
      if (!item) return;
      if (money < item.cost) {
        shopMsg = 'Not enough coins yet.';
        render();
        return;
      }
      addMoney(-item.cost);
      item.apply();
      saveUnlocks(unlocks);
      shopMsg = 'Bought!';
      render();
    });
  });

  document.querySelector('#open-dress')?.addEventListener('click', () => {
    socket.send({ type: 'open_dress' });
  });

  document.querySelectorAll<HTMLElement>('.swatches').forEach((group) => {
    const key = group.getAttribute('data-key') as keyof AvatarLook;
    group.querySelectorAll<HTMLButtonElement>('.swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.color!;
        avatar = { ...avatar, [key]: color };
        saveAvatar(avatar);
        socket.send({ type: 'set_avatar', avatar });
        render();
      });
    });
  });

  document.querySelector('#hat')?.addEventListener('change', (ev) => {
    avatar = { ...avatar, hat: (ev.target as HTMLSelectElement).value };
    saveAvatar(avatar);
    socket.send({ type: 'set_avatar', avatar });
    render();
  });
  document.querySelector('#acc')?.addEventListener('change', (ev) => {
    avatar = { ...avatar, accessory: (ev.target as HTMLSelectElement).value };
    saveAvatar(avatar);
    socket.send({ type: 'set_avatar', avatar });
    render();
  });

  document.querySelector('#dress-done')?.addEventListener('click', () => {
    saveAvatar(avatar);
    socket.send({ type: 'set_avatar', avatar });
    socket.send({ type: 'ready_dressed' });
  });

  const kind = document.querySelector<HTMLSelectElement>('#q-kind');
  kind?.addEventListener('change', () => {
    const choice = document.querySelector<HTMLElement>('#q-choices')!;
    const text = document.querySelector<HTMLElement>('#q-text-answer')!;
    const isText = kind.value === 'text';
    choice.hidden = isText;
    text.hidden = !isText;
  });

  document.querySelector('#add-q')?.addEventListener('click', () => {
    const kindEl = document.querySelector<HTMLSelectElement>('#q-kind')!;
    const prompt = document.querySelector<HTMLInputElement>('#q-prompt')!.value.trim();
    if (!prompt) {
      toast = 'Write a question';
      toastBad = true;
      render();
      return;
    }
    let question: Question;
    if (kindEl.value === 'choice') {
      const choices = [...document.querySelectorAll<HTMLInputElement>('[data-choice]')].map(
        (i) => i.value.trim(),
      );
      const answer = document.querySelector<HTMLInputElement>('#q-answer')!.value.trim();
      if (choices.some((c) => !c) || !answer) {
        toast = 'Fill all choices and the correct answer';
        toastBad = true;
        render();
        return;
      }
      question = {
        id: crypto.randomUUID(),
        kind: 'choice',
        prompt,
        choices,
        answer,
      };
    } else {
      const answer = document.querySelector<HTMLInputElement>('#q-answer-text')!.value.trim();
      if (!answer) {
        toast = 'Add the correct answer';
        toastBad = true;
        render();
        return;
      }
      question = { id: crypto.randomUUID(), kind: 'text', prompt, answer };
    }
    socket.send({ type: 'add_question', question });
    toast = 'Question added';
    toastBad = false;
  });

  document.querySelectorAll<HTMLButtonElement>('[data-del-q]').forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.send({ type: 'remove_question', questionId: btn.dataset.delQ! });
    });
  });

  document.querySelector('#to-modes')?.addEventListener('click', () => {
    socket.send({ type: 'go_mode_select' });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.send({ type: 'select_mode', mode: btn.dataset.mode as GameMode });
    });
  });

  document.querySelector('#start-game')?.addEventListener('click', () => {
    hackBoxes = null;
    rewarded = false;
    socket.send({ type: 'start_game' });
  });

  document.querySelector('#end-round')?.addEventListener('click', () => {
    socket.send({ type: 'end_round' });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-answer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.send({ type: 'submit_answer', answer: btn.dataset.answer || btn.textContent || '' });
    });
  });

  document.querySelector('#submit-ans')?.addEventListener('click', () => {
    const v = document.querySelector<HTMLInputElement>('#text-ans')!.value;
    answerDraft = '';
    socket.send({ type: 'submit_answer', answer: v });
  });

  document.querySelector('#get-mug')?.addEventListener('click', () => {
    socket.send({ type: 'workshop_collect', kind: 'mug' });
  });
  document.querySelector('#get-mat')?.addEventListener('click', () => {
    socket.send({ type: 'workshop_collect', kind: 'material' });
  });
  document.querySelector('#craft')?.addEventListener('click', () => {
    socket.send({ type: 'workshop_craft' });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-throw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.send({ type: 'snowball_throw', targetId: btn.dataset.throw! });
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-buy-stall]').forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.send({ type: 'cafe_buy', sellerId: btn.dataset.buyStall! });
    });
  });

  document.querySelector('#set-pass')?.addEventListener('click', () => {
    const password = document.querySelector<HTMLInputElement>('#hack-pass')!.value;
    socket.send({ type: 'hack_set_password', password });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-box]').forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.send({ type: 'hack_pick_box', boxIndex: Number(btn.dataset.box) });
      hackBoxes = null;
    });
  });

  document.querySelector('#do-hack')?.addEventListener('click', () => {
    const targetId = document.querySelector<HTMLSelectElement>('#hack-target')!.value;
    const password = document.querySelector<HTMLInputElement>('#hack-guess')!.value;
    socket.send({ type: 'hack_guess', targetId, password });
  });

  document.querySelector('#play-again')?.addEventListener('click', () => {
    rewarded = false;
    socket.send({ type: 'play_again' });
  });

  document.querySelector('#leave-room')?.addEventListener('click', () => {
    socket.close();
    state = null;
    screen = 'home';
    toast = '';
    render();
  });
}

render();

// Refresh snowball timer UI
setInterval(() => {
  if (screen === 'room' && state?.phase === 'playing' && state.mode === 'snowball') {
    render();
  }
}, 1000);

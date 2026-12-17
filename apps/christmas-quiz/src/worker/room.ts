import { DurableObject } from 'cloudflare:workers';
import {
  answersMatch,
  MODE_LABELS,
  ROOM_CAPS,
  TEAM_NAMES,
  type AvatarLook,
  type ClientMessage,
  type GameMode,
  type Phase,
  type PublicPlayer,
  type Question,
  type RoomPublicState,
  type RoomSize,
  type ServerMessage,
  type TeamInfo,
} from '../shared/protocol';

interface Env {
  QUIZ_ROOM: DurableObjectNamespace<QuizRoom>;
  ASSETS: Fetcher;
}

interface ConnMeta {
  playerId: string;
}

interface PlayerRec {
  id: string;
  nickname: string;
  isHost: boolean;
  avatar: AvatarLook;
  dressed: boolean;
  teamId?: string;
  isLeader?: boolean;
  score: number;
  money: number;
  hits: number;
  position: number;
  alive: boolean;
  foodTier: number;
  stallFood: number;
  hasMug: boolean;
  materials: number;
  crafts: number;
  password: string;
  passwordSet: boolean;
  answeredThisQuestion: boolean;
  raceBoostUntil: number;
  waitingBoxes: boolean;
  canHack: boolean;
}

const GUEST_ORDERS = [
  'Make a warm cocoa!',
  'Build a toy train!',
  'Wrap a gift!',
  'Bake cookies!',
  'Sew a tiny scarf!',
];

interface PersistedRoom {
  created: boolean;
  code: string;
  size: RoomSize;
  phase: Phase;
  mode: GameMode | null;
  hostId: string | null;
  players: PlayerRec[];
  questions: Question[];
  questionIndex: number;
  questionStartedAt: number | null;
  guestOrder: string | null;
  winners: string[];
  message: string;
  roundEndsAt: number | null;
}

export class QuizRoom extends DurableObject<Env> {
  private phase: Phase = 'lobby';
  private size: RoomSize = 'small';
  private code = '';
  private mode: GameMode | null = null;
  private hostId: string | null = null;
  private players = new Map<string, PlayerRec>();
  private sessions = new Map<WebSocket, ConnMeta>();
  private questions: Question[] = [];
  private questionIndex = 0;
  private questionStartedAt: number | null = null;
  private guestOrder: string | null = null;
  private winners: string[] = [];
  private message = '';
  private roundEndsAt: number | null = null;
  private created = false;
  private hackBoxCache = new Map<string, Array<'money' | 'hack'>>();
  private ready: Promise<void>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ready = this.ctx.blockConcurrencyWhile(async () => {
      await this.hydrate();
    });
    this.ctx.getWebSockets().forEach((ws) => {
      const meta = ws.deserializeAttachment() as ConnMeta | null;
      if (meta?.playerId) this.sessions.set(ws, meta);
    });
  }

  private async hydrate() {
    const saved = await this.ctx.storage.get<PersistedRoom>('room');
    if (!saved?.created) return;
    this.created = true;
    this.code = saved.code;
    this.size = saved.size;
    this.phase = saved.phase;
    this.mode = saved.mode;
    this.hostId = saved.hostId;
    this.players = new Map((saved.players || []).map((p) => [p.id, p]));
    this.questions = saved.questions || [];
    this.questionIndex = saved.questionIndex || 0;
    this.questionStartedAt = saved.questionStartedAt;
    this.guestOrder = saved.guestOrder;
    this.winners = saved.winners || [];
    this.message = saved.message || '';
    this.roundEndsAt = saved.roundEndsAt;
  }

  private async persist() {
    if (!this.created) return;
    const data: PersistedRoom = {
      created: this.created,
      code: this.code,
      size: this.size,
      phase: this.phase,
      mode: this.mode,
      hostId: this.hostId,
      players: [...this.players.values()],
      questions: this.questions,
      questionIndex: this.questionIndex,
      questionStartedAt: this.questionStartedAt,
      guestOrder: this.guestOrder,
      winners: this.winners,
      message: this.message,
      roundEndsAt: this.roundEndsAt,
    };
    await this.ctx.storage.put('room', data);
  }

  async fetch(request: Request): Promise<Response> {
    await this.ready;
    const url = new URL(request.url);

    if (url.pathname.endsWith('/create') && request.method === 'POST') {
      const body = (await request.json()) as { code: string; size: RoomSize };
      if (this.created && this.hostId) {
        return Response.json({ ok: false, error: 'Room already exists' }, { status: 409 });
      }
      this.created = true;
      this.code = body.code;
      this.size = body.size;
      this.phase = 'lobby';
      this.hostId = null;
      this.players.clear();
      this.questions = [];
      this.mode = null;
      this.message = 'Waiting for friends…';
      await this.persist();
      return Response.json({ ok: true, code: this.code, size: this.size });
    }

    if (url.pathname.endsWith('/info')) {
      return Response.json({
        ok: this.created,
        code: this.code,
        size: this.size,
        phase: this.phase,
        players: this.players.size,
        hasHost: Boolean(this.hostId),
      });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected websocket', { status: 426 });
    }

    if (!this.created) {
      return new Response('Room not found', { status: 404 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string') return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(message) as ClientMessage;
    } catch {
      this.send(ws, { type: 'error', message: 'Bad message' });
      return;
    }

    try {
      this.handle(ws, msg);
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Something went wrong';
      this.send(ws, { type: 'error', message: text });
    }
  }

  async webSocketClose(ws: WebSocket) {
    this.sessions.delete(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.sessions.delete(ws);
  }

  private handle(ws: WebSocket, msg: ClientMessage) {
    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong' });
      return;
    }

    if (msg.type === 'hello') {
      this.onHello(ws, msg);
      return;
    }

    const meta = this.sessions.get(ws);
    if (!meta) {
      this.send(ws, { type: 'error', message: 'Say hello first' });
      return;
    }
    const player = this.players.get(meta.playerId);
    if (!player) {
      this.send(ws, { type: 'error', message: 'Player missing' });
      return;
    }

    switch (msg.type) {
      case 'set_avatar':
        player.avatar = msg.avatar;
        this.broadcastState();
        break;
      case 'open_dress':
        this.requireHost(player);
        if (this.phase !== 'lobby') throw new Error('Not in lobby');
        if ([...this.players.values()].filter((p) => !p.isHost).length < 1) {
          throw new Error('Wait for at least 1 friend');
        }
        this.phase = 'dress';
        this.message = 'Time to dress up!';
        this.broadcastState();
        break;
      case 'ready_dressed':
        if (player.isHost) break;
        player.dressed = true;
        if ([...this.players.values()].filter((p) => !p.isHost).every((p) => p.dressed)) {
          this.phase = 'prep';
          this.message = 'Host is writing Christmas questions…';
        }
        this.broadcastState();
        break;
      case 'add_question':
        this.requireHost(player);
        if (this.phase !== 'prep') throw new Error('Not in prep');
        this.questions.push(msg.question);
        this.broadcastState();
        break;
      case 'remove_question':
        this.requireHost(player);
        this.questions = this.questions.filter((q) => q.id !== msg.questionId);
        this.broadcastState();
        break;
      case 'go_mode_select':
        this.requireHost(player);
        if (this.questions.length < 1) throw new Error('Add at least 1 question');
        this.phase = 'mode_select';
        this.message = 'Host picks a mode';
        this.broadcastState();
        break;
      case 'select_mode':
        this.requireHost(player);
        if (this.phase !== 'mode_select') throw new Error('Pick mode later');
        this.mode = msg.mode;
        this.message = `Mode: ${MODE_LABELS[msg.mode]}`;
        this.broadcastState();
        break;
      case 'start_game':
        this.requireHost(player);
        this.beginMatch();
        break;
      case 'end_round':
        this.requireHost(player);
        if (this.phase === 'playing') this.finishGame();
        break;
      case 'submit_answer':
        this.onAnswer(ws, player, msg.answer);
        break;
      case 'workshop_collect':
        this.onWorkshopCollect(player, msg.kind);
        break;
      case 'workshop_craft':
        this.onWorkshopCraft(player);
        break;
      case 'snowball_throw':
        this.onSnowball(player, msg.targetId);
        break;
      case 'cafe_buy':
        this.onCafeBuy(player, msg.sellerId);
        break;
      case 'hack_set_password':
        if (player.isHost) break;
        player.password = msg.password.trim();
        player.passwordSet = player.password.length > 0;
        if (
          this.mode === 'hack' &&
          this.phase === 'playing' &&
          [...this.players.values()].filter((p) => !p.isHost).every((p) => p.passwordSet)
        ) {
          this.beginQuestionRound();
        }
        this.broadcastState();
        break;
      case 'hack_pick_box':
        this.onHackBox(ws, player, msg.boxIndex);
        break;
      case 'hack_guess':
        this.onHackGuess(player, msg.targetId, msg.password);
        break;
      case 'play_again':
        this.requireHost(player);
        this.resetForLobby();
        this.broadcastState();
        break;
      default:
        break;
    }
  }

  private onHello(ws: WebSocket, msg: Extract<ClientMessage, { type: 'hello' }>) {
    const existing = this.players.get(msg.playerId);
    if (existing) {
      this.sessions.set(ws, { playerId: existing.id });
      ws.serializeAttachment({ playerId: existing.id });
      this.send(ws, { type: 'welcome', playerId: existing.id, state: this.publicState() });
      this.broadcastState();
      return;
    }

    if (msg.asHost) {
      if (this.hostId) throw new Error('This room already has a host');
      const host = this.makePlayer(msg.playerId, msg.nickname, msg.avatar, true);
      this.players.set(host.id, host);
      this.hostId = host.id;
      this.sessions.set(ws, { playerId: host.id });
      ws.serializeAttachment({ playerId: host.id });
      this.phase = 'lobby';
      this.message = 'Share the room code with friends';
      this.send(ws, { type: 'welcome', playerId: host.id, state: this.publicState() });
      this.broadcastState();
      return;
    }

    const playersOnly = [...this.players.values()].filter((p) => !p.isHost);
    if (playersOnly.length >= ROOM_CAPS[this.size]) {
      throw new Error('Room is full');
    }
    if (this.phase !== 'lobby' && this.phase !== 'dress') {
      throw new Error('Game already started');
    }
    if (!this.hostId) {
      throw new Error('Host has not joined yet');
    }

    const player = this.makePlayer(msg.playerId, msg.nickname, msg.avatar, false);
    this.players.set(player.id, player);
    this.sessions.set(ws, { playerId: player.id });
    ws.serializeAttachment({ playerId: player.id });
    this.send(ws, { type: 'welcome', playerId: player.id, state: this.publicState() });
    this.broadcastState();
  }

  private makePlayer(
    id: string,
    nickname: string,
    avatar: AvatarLook,
    isHost: boolean,
  ): PlayerRec {
    return {
      id,
      nickname: nickname.trim().slice(0, 16) || 'Friend',
      isHost,
      avatar,
      dressed: isHost,
      score: 0,
      money: 0,
      hits: 0,
      position: 0,
      alive: true,
      foodTier: 0,
      stallFood: 0,
      hasMug: false,
      materials: 0,
      crafts: 0,
      password: '',
      passwordSet: false,
      answeredThisQuestion: false,
      raceBoostUntil: 0,
      waitingBoxes: false,
      canHack: false,
    };
  }

  private requireHost(player: PlayerRec) {
    if (!player.isHost) throw new Error('Only the host can do that');
  }

  private beginMatch() {
    if (this.phase !== 'mode_select') throw new Error('Cannot start yet');
    if (!this.mode) throw new Error('Pick a mode first');
    const players = [...this.players.values()].filter((p) => !p.isHost);
    if (players.length < 1) throw new Error('Need at least 1 player');

    this.resetMatchStats();
    if (this.mode === 'workshop') this.assignTeams();

    this.phase = 'playing';
    this.message = `Playing ${MODE_LABELS[this.mode]}`;

    if (this.mode === 'hack') {
      this.message = 'Everyone set a secret password!';
      this.broadcastState();
      return;
    }

    if (this.mode === 'race') {
      void this.ctx.storage.setAlarm(Date.now() + 500);
    }
    if (this.mode === 'snowball') {
      this.roundEndsAt = Date.now() + 90_000;
      void this.ctx.storage.setAlarm(Date.now() + 1000);
    }
    if (this.mode === 'workshop') {
      this.guestOrder =
        GUEST_ORDERS[Math.floor(Math.random() * GUEST_ORDERS.length)] ?? GUEST_ORDERS[0]!;
    }

    this.beginQuestionRound();
    this.broadcastState();
  }

  private beginQuestionRound() {
    if (this.questions.length === 0) return;
    if (this.questionIndex >= this.questions.length) {
      this.finishGame();
      return;
    }
    for (const p of this.players.values()) {
      if (!p.isHost) p.answeredThisQuestion = false;
    }
    this.questionStartedAt = Date.now();
    this.message = `Question ${this.questionIndex + 1} / ${this.questions.length}`;
  }

  private onAnswer(ws: WebSocket, player: PlayerRec, answer: string) {
    if (player.isHost) throw new Error('Host does not answer');
    if (this.phase !== 'playing' || !this.mode) throw new Error('Not playing');
    if (this.mode === 'hack' && !player.passwordSet) throw new Error('Set password first');

    const q = this.questions[this.questionIndex];
    if (!q) throw new Error('No question');

    if (this.mode === 'snowball' && !player.alive) {
      const revive = answersMatch(answer, q.answer);
      if (revive) {
        player.alive = true;
        player.score += 5;
        this.send(ws, { type: 'answer_result', correct: true, points: 5 });
        this.message = `${player.nickname} is back!`;
        this.broadcastState();
      } else {
        this.send(ws, { type: 'answer_result', correct: false, points: 0 });
      }
      return;
    }

    if (player.answeredThisQuestion) throw new Error('Already answered');

    const correct = answersMatch(answer, q.answer);
    player.answeredThisQuestion = true;

    if (!correct) {
      this.send(ws, { type: 'answer_result', correct: false, points: 0 });
      this.maybeAdvanceQuestion();
      this.broadcastState();
      return;
    }

    const elapsed = Date.now() - (this.questionStartedAt ?? Date.now());
    const speedBonus = Math.max(0, 20 - Math.floor(elapsed / 1000));
    let points = 0;

    switch (this.mode) {
      case 'classic':
        points = 10 + speedBonus;
        player.score += points;
        break;
      case 'workshop':
        points = 8;
        player.score += points;
        break;
      case 'race': {
        points = 10;
        player.score += points;
        const maxPos = Math.max(
          0,
          ...[...this.players.values()].filter((p) => !p.isHost).map((p) => p.position),
        );
        player.position = maxPos + 8;
        player.raceBoostUntil = Date.now() + 2500;
        break;
      }
      case 'icebergs':
        points = 10;
        player.score += points;
        player.position = Math.min(10, player.position + 1);
        break;
      case 'cafe':
        points = 5;
        player.score += points;
        player.foodTier = Math.min(5, player.foodTier + 1);
        player.stallFood += 1;
        break;
      case 'hack': {
        points = 5;
        player.score += points;
        player.waitingBoxes = true;
        const boxes = this.shuffleBoxes();
        this.hackBoxCache.set(player.id, boxes);
        this.send(ws, { type: 'hack_boxes', boxes });
        this.send(ws, { type: 'answer_result', correct: true, points });
        this.broadcastState();
        return;
      }
      default:
        points = 10;
        player.score += points;
    }

    this.send(ws, { type: 'answer_result', correct: true, points });

    if (this.mode === 'icebergs' && player.position >= 10) {
      this.finishGame();
      return;
    }

    this.maybeAdvanceQuestion();
    this.broadcastState();
  }

  private maybeAdvanceQuestion() {
    if (!this.mode || this.mode === 'snowball') return;
    const active = [...this.players.values()].filter((p) => !p.isHost);
    const waitingHack = active.some((p) => p.waitingBoxes);
    if (waitingHack) return;
    if (!active.every((p) => p.answeredThisQuestion)) return;

    this.questionIndex += 1;
    if (this.questionIndex >= this.questions.length) {
      this.finishGame();
    } else {
      this.beginQuestionRound();
    }
  }

  private assignTeams() {
    const players = [...this.players.values()].filter((p) => !p.isHost);
    players.forEach((p, i) => {
      p.teamId = `t${i % 4}`;
    });
    for (let t = 0; t < 4; t++) {
      const members = players.filter((p) => p.teamId === `t${t}`);
      members.forEach((m, idx) => {
        m.isLeader = idx === 0;
      });
    }
  }

  private teamInfos(): TeamInfo[] {
    return TEAM_NAMES.map((name, i) => {
      const id = `t${i}`;
      const members = [...this.players.values()].filter((p) => p.teamId === id);
      return {
        id,
        name,
        crafts: members.reduce((s, m) => s + m.crafts, 0),
        quizScore: members.reduce((s, m) => s + m.score, 0),
        score: members.reduce((s, m) => s + m.score + m.crafts * 12, 0),
      };
    }).filter((t) => [...this.players.values()].some((p) => p.teamId === t.id));
  }

  private onWorkshopCollect(player: PlayerRec, kind: 'material' | 'mug') {
    if (this.mode !== 'workshop' || this.phase !== 'playing') throw new Error('Not in workshop');
    if (player.isHost) return;
    if (kind === 'mug') {
      if (!player.isLeader) throw new Error('Only the leader finds the mug');
      player.hasMug = true;
      this.message = `${player.nickname} found the mug!`;
    } else {
      player.materials += 1;
      this.message = `${player.nickname} found materials!`;
    }
    this.broadcastState();
  }

  private onWorkshopCraft(player: PlayerRec) {
    if (this.mode !== 'workshop' || this.phase !== 'playing') throw new Error('Not in workshop');
    if (player.isHost) return;
    const members = [...this.players.values()].filter((p) => p.teamId === player.teamId);
    const leader = members.find((m) => m.isLeader);
    if (!leader?.hasMug) throw new Error('Team needs a mug first');
    if (player.materials < 1) throw new Error('Need materials');
    player.materials -= 1;
    player.crafts += 1;
    this.message = `${player.nickname} crafted for the guest!`;
    if (Math.random() < 0.35) {
      this.guestOrder =
        GUEST_ORDERS[Math.floor(Math.random() * GUEST_ORDERS.length)] ?? this.guestOrder;
    }
    this.broadcastState();
  }

  private onSnowball(player: PlayerRec, targetId: string) {
    if (this.mode !== 'snowball' || this.phase !== 'playing') throw new Error('Not fighting');
    if (!player.alive || player.isHost) throw new Error('Cannot throw');
    if (this.roundEndsAt && Date.now() > this.roundEndsAt) {
      this.finishGame();
      return;
    }
    const target = this.players.get(targetId);
    if (!target || target.isHost || !target.alive || target.id === player.id) {
      throw new Error('Bad target');
    }
    target.alive = false;
    target.answeredThisQuestion = false;
    player.hits += 1;
    player.score += 3;
    this.message = `${player.nickname} hit ${target.nickname}!`;
    // ensure a question is available for revive
    if (this.questionIndex >= this.questions.length) this.questionIndex = 0;
    if (!this.questionStartedAt) this.beginQuestionRound();
    this.broadcastState();
  }

  private onCafeBuy(buyer: PlayerRec, sellerId: string) {
    if (this.mode !== 'cafe' || this.phase !== 'playing') throw new Error('Not cafe');
    if (buyer.isHost) return;
    const seller = this.players.get(sellerId);
    if (!seller || seller.isHost || seller.id === buyer.id) throw new Error('Bad stall');
    if (seller.stallFood < 1) throw new Error('Sold out');
    const price = 5 + seller.foodTier * 3;
    seller.stallFood -= 1;
    seller.money += price;
    seller.score += price;
    this.message = `${buyer.nickname} bought from ${seller.nickname}'s stall!`;
    this.broadcastState();
  }

  private shuffleBoxes(): Array<'money' | 'hack'> {
    const boxes: Array<'money' | 'hack'> = ['money', 'money', 'hack'];
    for (let i = boxes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = boxes[i]!;
      boxes[i] = boxes[j]!;
      boxes[j] = tmp;
    }
    return boxes;
  }

  private onHackBox(ws: WebSocket, player: PlayerRec, boxIndex: number) {
    if (this.mode !== 'hack' || !player.waitingBoxes) throw new Error('No boxes');
    const boxes = this.hackBoxCache.get(player.id) ?? this.shuffleBoxes();
    const pick = boxes[boxIndex] ?? boxes[0]!;
    player.waitingBoxes = false;
    this.hackBoxCache.delete(player.id);
    if (pick === 'money') {
      player.money += 15;
      this.message = `${player.nickname} found money!`;
      this.send(ws, { type: 'answer_result', correct: true, points: 15 });
    } else {
      player.canHack = true;
      this.message = `${player.nickname} got a HACK!`;
    }
    this.maybeAdvanceQuestion();
    this.broadcastState();
  }

  private onHackGuess(player: PlayerRec, targetId: string, password: string) {
    if (this.mode !== 'hack') throw new Error('Not hack');
    if (!player.canHack) throw new Error('No hack token');
    const target = this.players.get(targetId);
    if (!target || target.isHost || target.id === player.id) throw new Error('Bad target');
    player.canHack = false;
    if (answersMatch(password, target.password)) {
      const myMoney = player.money;
      player.money = target.money;
      target.money = myMoney;
      this.message = `${player.nickname} cracked ${target.nickname}'s password! Money swapped!`;
    } else {
      player.money = Math.max(0, player.money - 10);
      this.message = `${player.nickname} guessed wrong (−10).`;
    }
    this.broadcastState();
  }

  async alarm() {
    if (this.phase === 'playing' && this.mode === 'race') {
      const now = Date.now();
      for (const p of this.players.values()) {
        if (p.isHost) continue;
        const boost = now < p.raceBoostUntil ? 2.2 : 1;
        p.position += 0.35 * boost;
      }
      const leaderPos = Math.max(
        0,
        ...[...this.players.values()].filter((p) => !p.isHost).map((p) => p.position),
      );
      if (leaderPos >= 100 || this.questionIndex >= this.questions.length) {
        this.finishGame();
        return;
      }
      this.broadcastState();
      await this.ctx.storage.setAlarm(Date.now() + 500);
    }
    if (this.phase === 'playing' && this.mode === 'snowball' && this.roundEndsAt) {
      if (Date.now() >= this.roundEndsAt) {
        this.finishGame();
      } else {
        await this.ctx.storage.setAlarm(Date.now() + 1000);
      }
    }
  }

  private finishGame() {
    this.phase = 'results';
    this.roundEndsAt = null;
    const players = [...this.players.values()].filter((p) => !p.isHost);

    if (this.mode === 'workshop') {
      const teams = this.teamInfos().sort((a, b) => b.score - a.score);
      this.winners = teams.slice(0, 3).map((t) => t.name);
      this.message = teams[0] ? `Team ${teams[0].name} wins!` : 'Done!';
    } else if (this.mode === 'snowball') {
      players.sort((a, b) => b.hits - a.hits || b.score - a.score);
      this.winners = players.slice(0, 3).map((p) => p.nickname);
      this.message = players[0] ? `${players[0].nickname} hit the most!` : 'Done!';
    } else if (this.mode === 'cafe' || this.mode === 'hack') {
      players.sort((a, b) => b.money - a.money || b.score - a.score);
      this.winners = players.slice(0, 3).map((p) => p.nickname);
      this.message = players[0] ? `${players[0].nickname} has the most money!` : 'Done!';
    } else if (this.mode === 'race' || this.mode === 'icebergs') {
      players.sort((a, b) => b.position - a.position || b.score - a.score);
      const n = this.mode === 'icebergs' ? 4 : 3;
      this.winners = players.slice(0, n).map((p) => p.nickname);
      this.message = players[0] ? `${players[0].nickname} finishes first!` : 'Done!';
    } else {
      players.sort((a, b) => b.score - a.score);
      this.winners = players.slice(0, 3).map((p) => p.nickname);
      this.message = players[0] ? `${players[0].nickname} wins!` : 'Done!';
    }
    this.broadcastState();
  }

  private resetMatchStats() {
    this.questionIndex = 0;
    this.questionStartedAt = null;
    this.winners = [];
    this.guestOrder = null;
    this.hackBoxCache.clear();
    for (const p of this.players.values()) {
      if (p.isHost) continue;
      p.score = 0;
      p.money = this.mode === 'cafe' || this.mode === 'hack' ? 20 : 0;
      p.hits = 0;
      p.position = 0;
      p.alive = true;
      p.foodTier = 0;
      p.stallFood = 0;
      p.hasMug = false;
      p.materials = 0;
      p.crafts = 0;
      p.password = '';
      p.passwordSet = false;
      p.answeredThisQuestion = false;
      p.raceBoostUntil = 0;
      p.waitingBoxes = false;
      p.canHack = false;
      p.teamId = undefined;
      p.isLeader = false;
    }
  }

  private resetForLobby() {
    this.phase = 'lobby';
    this.mode = null;
    this.questions = [];
    this.questionIndex = 0;
    this.winners = [];
    this.message = 'New round — dress up again, then host prep';
    this.roundEndsAt = null;
    for (const p of this.players.values()) {
      if (!p.isHost) p.dressed = false;
    }
    this.resetMatchStats();
  }

  private publicState(): RoomPublicState {
    const players: PublicPlayer[] = [...this.players.values()].map((p) => ({
      id: p.id,
      nickname: p.nickname,
      isHost: p.isHost,
      avatar: p.avatar,
      dressed: p.dressed,
      teamId: p.teamId,
      isLeader: p.isLeader,
      score: p.score,
      money: p.money,
      hits: p.hits,
      position: Math.round(p.position * 10) / 10,
      alive: p.alive,
      foodTier: p.foodTier,
      stallFood: p.stallFood,
      hasMug: p.hasMug,
      materials: p.materials,
      crafts: p.crafts,
      passwordSet: p.passwordSet,
      canHack: p.canHack,
      waitingBoxes: p.waitingBoxes,
    }));

    const hideAnswers = this.phase === 'playing';
    return {
      code: this.code,
      size: this.size,
      maxPlayers: ROOM_CAPS[this.size],
      phase: this.phase,
      mode: this.mode,
      hostId: this.hostId,
      players,
      teams: this.mode === 'workshop' ? this.teamInfos() : [],
      questions: this.questions.map((q) =>
        hideAnswers ? { ...q, answer: '' } : q,
      ),
      questionIndex: this.questionIndex,
      questionStartedAt: this.questionStartedAt,
      guestOrder: this.guestOrder,
      winners: this.winners,
      message: this.message,
      roundEndsAt: this.roundEndsAt,
    };
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* closed */
    }
  }

  private broadcastState() {
    void this.persist();
    const payload: ServerMessage = { type: 'state', state: this.publicState() };
    const raw = JSON.stringify(payload);
    for (const ws of this.sessions.keys()) {
      try {
        ws.send(raw);
      } catch {
        /* closed */
      }
    }
  }
}

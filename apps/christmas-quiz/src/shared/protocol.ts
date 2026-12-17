export type RoomSize = 'small' | 'medium' | 'large';
export type Phase =
  | 'lobby'
  | 'dress'
  | 'prep'
  | 'mode_select'
  | 'playing'
  | 'results';
export type GameMode =
  | 'classic'
  | 'workshop'
  | 'race'
  | 'icebergs'
  | 'snowball'
  | 'cafe'
  | 'hack';

export type QuestionKind = 'choice' | 'text';

export interface AvatarLook {
  skin: string;
  hair: string;
  top: string;
  bottom: string;
  hat: string;
  accessory: string;
}

export interface Question {
  id: string;
  kind: QuestionKind;
  prompt: string;
  choices?: string[];
  answer: string;
}

export interface PublicPlayer {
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
  passwordSet: boolean;
  canHack: boolean;
  waitingBoxes: boolean;
}

export interface TeamInfo {
  id: string;
  name: string;
  score: number;
  crafts: number;
  quizScore: number;
}

export interface RoomPublicState {
  code: string;
  size: RoomSize;
  maxPlayers: number;
  phase: Phase;
  mode: GameMode | null;
  hostId: string | null;
  players: PublicPlayer[];
  teams: TeamInfo[];
  questions: Question[];
  questionIndex: number;
  questionStartedAt: number | null;
  guestOrder: string | null;
  winners: string[];
  message: string;
  roundEndsAt: number | null;
}

export type ClientMessage =
  | { type: 'hello'; playerId: string; nickname: string; avatar: AvatarLook; asHost: boolean }
  | { type: 'set_avatar'; avatar: AvatarLook }
  | { type: 'open_dress' }
  | { type: 'ready_dressed' }
  | { type: 'add_question'; question: Question }
  | { type: 'remove_question'; questionId: string }
  | { type: 'go_mode_select' }
  | { type: 'select_mode'; mode: GameMode }
  | { type: 'start_game' }
  | { type: 'end_round' }
  | { type: 'submit_answer'; answer: string }
  | { type: 'workshop_collect'; kind: 'material' | 'mug' }
  | { type: 'workshop_craft' }
  | { type: 'snowball_throw'; targetId: string }
  | { type: 'cafe_buy'; sellerId: string }
  | { type: 'hack_set_password'; password: string }
  | { type: 'hack_pick_box'; boxIndex: number }
  | { type: 'hack_guess'; targetId: string; password: string }
  | { type: 'play_again' }
  | { type: 'ping' };

export type ServerMessage =
  | { type: 'welcome'; playerId: string; state: RoomPublicState }
  | { type: 'state'; state: RoomPublicState }
  | { type: 'error'; message: string }
  | { type: 'answer_result'; correct: boolean; points: number }
  | { type: 'hack_boxes'; boxes: Array<'money' | 'hack'> }
  | { type: 'pong' };

export const ROOM_CAPS: Record<RoomSize, number> = {
  small: 4,
  medium: 8,
  large: 16,
};

export const TEAM_NAMES = ['Reindeers', 'Snowmen', 'Elves', 'Candy Canes'] as const;

export const MODE_LABELS: Record<GameMode, string> = {
  classic: 'Classic',
  workshop: "Santa's Workshop",
  race: 'Race',
  icebergs: 'Icebergs',
  snowball: 'Snowball Fight',
  cafe: 'Cafe',
  hack: 'Hack',
};

export const QUESTION_EXAMPLES: Array<Omit<Question, 'id'>> = [
  {
    kind: 'choice',
    prompt: 'What does Santa ride?',
    choices: ['A bike', 'A sleigh', 'A boat', 'A train'],
    answer: 'A sleigh',
  },
  {
    kind: 'choice',
    prompt: 'What color is a candy cane usually?',
    choices: ['Blue and yellow', 'Red and white', 'Green only', 'Purple'],
    answer: 'Red and white',
  },
  {
    kind: 'text',
    prompt: 'Name one reindeer (any spelling OK).',
    answer: 'rudolph',
  },
];

export function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function answersMatch(given: string, expected: string): boolean {
  const a = normalizeAnswer(given);
  const b = normalizeAnswer(expected);
  if (a === b) return true;
  // soft match for reindeer example and short text answers
  return a.includes(b) || b.includes(a);
}

export const DEFAULT_AVATAR: AvatarLook = {
  skin: '#f0c7a0',
  hair: '#4a2f1b',
  top: '#c23b2e',
  bottom: '#1f4d3a',
  hat: 'none',
  accessory: 'none',
};

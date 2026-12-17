import { QuizRoom } from './room';
import type { RoomSize } from '../shared/protocol';
import { ROOM_CAPS } from '../shared/protocol';

export { QuizRoom };

export interface Env {
  QUIZ_ROOM: DurableObjectNamespace<QuizRoom>;
  ASSETS: Fetcher;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
    },
  });
}

function randomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,POST,OPTIONS',
          'access-control-allow-headers': 'content-type',
        },
      });
    }

    // API under both /api and /christmas-quiz/api for goji.land path prefix
    const path = url.pathname.replace(/^\/christmas-quiz/, '') || '/';

    if (path === '/api/health') {
      return json({ ok: true, app: 'christmas-quiz' });
    }

    if (path === '/api/room/create' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { size?: RoomSize };
      const size: RoomSize = body.size && body.size in ROOM_CAPS ? body.size : 'small';

      for (let attempt = 0; attempt < 12; attempt++) {
        const code = randomCode();
        const stub = env.QUIZ_ROOM.getByName(code);
        const res = await stub.fetch(
          new Request('https://room/create', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code, size }),
          }),
        );
        if (res.ok) {
          return json({ ok: true, code, size, maxPlayers: ROOM_CAPS[size] });
        }
      }
      return json({ ok: false, error: 'Could not create room' }, 500);
    }

    if (path === '/api/room/info' && request.method === 'GET') {
      const code = (url.searchParams.get('code') || '').trim();
      if (!/^\d{4}$/.test(code)) return json({ ok: false, error: 'Bad code' }, 400);
      const stub = env.QUIZ_ROOM.getByName(code);
      const res = await stub.fetch(new Request('https://room/info'));
      const data = await res.json();
      return json(data);
    }

    if (path === '/api/room/ws') {
      const code = (url.searchParams.get('code') || '').trim();
      if (!/^\d{4}$/.test(code)) return new Response('Bad code', { status: 400 });
      const stub = env.QUIZ_ROOM.getByName(code);
      return stub.fetch(request);
    }

    // Static assets (SPA)
    return env.ASSETS.fetch(request);
  },
};

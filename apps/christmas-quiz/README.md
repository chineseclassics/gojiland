# Christmas Quiz

聖誕節多人答題派對：房間號碼進房、打扮角色、房主出題，再選七種模式之一一起玩。

## 開發

```bash
cd apps/christmas-quiz
npm install
npm run build:worker
npx wrangler dev
```

本機請用 `wrangler dev`（需要 Durable Object 房間）。純 `vite` 沒有 API／WebSocket。

## 部署

Worker：`gojiland-christmas-quiz`  
網址：`https://goji.land/christmas-quiz/`

```bash
npm run build:worker
# 通常 push main 觸發 Workers Builds；必要時：
npm run deploy
```

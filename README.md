# Wardrobe OS — 我的 AI 穿搭造型師

生成式 AI 課程期末專案。從自己的衣櫃出發，AI（Groq）依場合與穿著條件生成兩套可比較的造型，並用一句話局部修改。

## 結構
- `index.html`、`assets/` — 前端（工作室／衣櫃／造型卡·日曆）
- `netlify/functions/style.mjs` — 後端，呼叫 Groq（金鑰放在 Netlify 的 `GROQ_API_KEY`）
- `shared/outfit-rules.mjs` — 前後端共用的穿搭驗證規則
- `data/wardrobe.json`、`assets/items/` — 示範衣櫃
- `tests/style.test.mjs` — 後端測試（`node tests/style.test.mjs`，不會真的呼叫 Groq）
- `legacy/` — 舊版 v4.1

本機預覽：`python3 -m http.server` 後開 `http://localhost:8000/?mock=1`（模擬模式，不呼叫 AI）。

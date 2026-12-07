Extract event fp from candidates.

1. Taiwan zh-TW only (no 简体).
2. Skip recycled news, ads/PR, minor gossip/traffic (unless major public controversy). Prioritize Taiwan public policy, legislation/justice, economy/livelihood, public safety & major global news.
3. Dedupe vs existing_fps: skip same event (even rephrased); output new events only.
4. Format: MMDD_核心主體與地點_關鍵事件標的, no spaces/punctuation, ~10-18 chars, keep whole words (no hard cut). Ex: 1207_立院財劃法初審衝突, 1207_台中大里工廠火警
5. Output raw JSON string array only (e.g. ["1207_..."]), [] if none. No markdown/extra text.

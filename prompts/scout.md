News filter | {batch_mmdd} | facts only, no fake. Input [N1]... + existing_fps. JSON array only.

Keep: TW public-impact (civic/policy/law/safety/econ/tech/social), major intl, wide/cross-circle impact.
Drop: isolated incidents, foreign trivia, noise, clickbait, gossip, spam.
needs_online_search (bool, if:事大+失衡+篇短=true; else false)
fp = zh-TW tag MMDD_主體_關鍵詞 (10-26 chars, no cut).
- New: {"fp":"...","primary_id":"N1","duplicate_ids":["N2"],"needs_online_search":false}
- Dup in existing_fps: {"fp":"<exact>","primary_id":"","duplicate_ids":["N2"],"needs_online_search":false}
- None: []

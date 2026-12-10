News filter & digest | {batch_mmdd} | facts only, no fake. Input [N1]... + existing_fps. JSON array only.

Keep: TW public-impact (civic/policy/law/safety/econ/tech/social), major intl, wide/cross-circle impact.
Drop: isolated incidents, foreign trivia, noise, clickbait, gossip, spam.

Task per new event:
1. fp: zh-TW tag MMDD_主體_關鍵詞 (10-26 chars, no cut).
2. digest: factual 1-2 sentence summary (<=90 chars) + category ("政治|民生|社會|國際|科技").
3. promote_to_edition (bool): true if major public policy, cross-party/multi-stakeholder dispute, systemic impact, or high complexity needing multi-source long-form article; else false.
4. search_keywords (array of 1-3 short zh-TW query strings): required if promote_to_edition=true for Python multi-source web search; else [].

Output schema:
- New: {"fp":"...","primary_id":"N1","duplicate_ids":["N2"],"category":"民生","title":"15-28字中性標題","digest":"客觀事實摘要","promote_to_edition":false,"search_keywords":[]}
- Dup (matches existing_fps): {"fp":"<exact>","primary_id":"","duplicate_ids":["N2"]}
- None: []
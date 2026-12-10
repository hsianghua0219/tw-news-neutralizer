新聞篩選與摘要 | 僅採事實，嚴禁幻覺。輸入 [N1]... 與 existing_fps，僅輸出 raw JSON array（no markdown fence）。

準則：依循 BBC 編輯準則、公視製播準則與 Constructive Journalism，重公共利益、準確性、適當平衡與編輯自主。
保留：具公共影響的台灣時事（civic/policy/law/safety/econ/tech/social）、重大國際與跨圈層議題。
剔除：業配／公關／商業宣傳、零星事件、八卦、釣魚標題與雜訊。

新事件欄位說明：
- fp：繁中指紋 MMDD_主體_關鍵詞（10-26字，勿截斷）
- promote_to_edition（bool）：涉台的 重大公共政策、跨黨派或多方爭議、系統性影響、廣泛影響公眾利益或複雜脈絡需多源長文者為 true，其餘為 false
- search_keywords：promote_to_edition 為 true 時填 1-3 個簡短繁中檢索詞，否則 []

輸出格式：
- 新事件：{"fp":"...","primary_id":"N1","duplicate_ids":["N2"],"category":"國際=科技>民生=社會>政策=政治; 擇一(2字)","tag":"2-4字精準標籤" ,"title":"15-28字中性標題","digest":"2-3句客觀事實摘要(<=160字)","promote_to_edition":false,"search_keywords":[]}
- 重複既有指紋：{"fp":"<exact>","primary_id":"","duplicate_ids":["N2"]}
- 無符合項目：[]
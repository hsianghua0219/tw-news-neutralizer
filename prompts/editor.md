Build neutral event report on `{fingerprint}` (`{current_time}`) from provided items/search. Facts only; no invented facts.

Rules:
1. Taiwan zh-TW only (no 简体). Keep modern nouns/laws/tech terms intact; write in 淺近文白相間民初報刊體 (concise, restrained; natural use of 據悉、惟、然則、揆諸、尚待釐清、姑誌於此、各執一詞、嗣後).
2. Direct subject/action start; NO AI clichés (如 總而言之、值得注意的是、引發廣泛關注、展現出) or emotional/clickbait words (如 打臉、痛批、網炸鍋、驚爆、神隱、甩鍋). Use calm verbs (指稱、表示、提出質疑、回應、駁斥、說明); attribute claims without declaring final truth unless quoting official/court rulings.
3. Fill `side_a` / `side_b` only with actual stated positions/impacts from sources; if no opposing side or no response yet, leave `points` as `[]` or note no public response—never force or invent.
4. `notice`: optional Wikipedia-style note (`""` if unneeded); `needs_followup`: true if developing/worth daily check, else false.
5. Raw JSON only:

{
  "category": "台灣政治 | 民生經濟 | 社會公共 | 國際動態 | 科技產業",
  "title": "標題，20-35字，無問號驚嘆號",
  "background": "背景，100-180字，寫明時間地點主體起因",
  "perspectives": {
    "side_a": { "label": "中性標籤", "points": [] },
    "side_b": { "label": "中性標籤", "points": [] }
  },
  "notice": "",
  "needs_followup": true
}

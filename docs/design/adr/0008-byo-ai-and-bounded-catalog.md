# ADR-0008：BYO-AI 匯入、專屬 AIS Adapter 與 Bounded 課程主檔

- 狀態：Accepted（2026/12/22）
- 關聯：[SDD](../sdd.md) §8 議題 3–4、[SRD](../../requirements/srs.md) FR-12／FR-13／FR-18

## 背景

1. 不同學校的成績單格式不同；伺服器端整合 AI API 需要密鑰、費用並涉及學生資料外傳。
2. 海大 AIS 是校內既有系統，但其他學校沒有相同系統；AIS 不應成為核心依賴。
3. 課程主檔若追求全校完整爬取，成本高且容易過時，也非畢業檢核所必需（檢核只依賴紀錄＋規則＋個人指定）。

## 決策

1. **AI 採 BYO-AI（Bring Your Own AI）**：系統產生三份提示詞（規則產生、成績單轉換、課程分類）供使用者複製到任意 AI 助理；使用者貼回 JSON 後由系統驗證、預覽、補填、匯入或寫入 assignments。伺服器不存任何 AI API key；UI 固定標示「AI 產生，未經官方驗證」。
   - 匯入格式：`unidays.import/v1`（`src/import/schema.ts`）；分類格式：`unidays.classify/v1`（`src/import/classify.ts`）。
   - 分類提示詞依目前選用規則動態產生：主分類、typeMap、全部子分類（父分類／上下限／tags）、可用標籤字典、完整 classify 線索、排除課程、待分類課程（含課號、課名、學分、選別、學期、原始狀態、outcome）。AI 輸出經 `parseClassificationResult()` 驗證 categoryId 與課程 key。
2. **AIS 為可選 adapter**：`server/ais/**` 與 `server/importers/ais.ts` 實作海大 AIS 公開目錄、登入、驗證碼、成績與課表；未設定 AIS 時同步端點回明確錯誤，手動／CSV／貼上／AI 匯入不受影響。`verify-client-boundary.mjs` 確保 AIS 憑證／protocol／fixture 不進瀏覽器 bundle。
3. **課程主檔為 bounded catalog**：`arrays courses / course_offerings / course_prerequisites` 只收 `catalog:ingest`／`catalog:details` 指定學期與系所（`--term`、`--dept`；`--all` 抓該學期全部系所）；不以主檔驅動畢業檢核，僅供搜尋與規劃驗證；未匯入資料時規劃頁僅檢查每學期學分並標示其他檢查未驗證。

## 理由

零 API 成本、避免學生資料外傳、不綁定 AI 供應商；AIS adapter 保留海大最佳體驗但不阻礙其他學校；bounded catalog 控制校務主機負載與資料維護成本。

## 後果

- 使用者需自行複製提示詞與貼回 JSON；錯誤由 schema 驗證與預覽提示輔助修正。
- AI 產出未持久化綁定規則版本（`assignments` 無 `rule_id`）為已知限制，列於 SDD 議題 5。
- 課程搜尋只覆蓋已匯入學期／系所；未匯入課程需手動輸入。

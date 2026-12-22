# 貢獻與開發流程（CONTRIBUTING）

本文件定義 UniDays（NTOUER Academic Planner）的 Issue、分支、commit、PR、CI、審閱與合併規範。所有組員與 AI 協作都遵守同一套規則；目的在於讓每個變更都可追溯、可重現、可回滾。

## 1. 角色與責任

| 角色 | 成員 | 負責範圍 |
| --- | --- | --- |
| 組長（Tech Lead） | `tky-kevin` | 架構與跨領域整合、開 PR、審閱、確認 CI 後合併回 `main`、維護 GitHub Projects 與里程碑 |
| 後端／資料庫 | `Fritzcoding` | API、認證授權、DB migration、catalog ingestion、效能 |
| 前端／設計系統／管理端 | `MickXie` | 設計 tokens、共用元件、規則編輯器、管理頁、帳戶與設定 |
| 前端／學生端頁面 | `OscarAFK-code` | 進度、成績、規劃、修課紀錄頁與學生 API 串接 |
| 規則／測試 | `Yili-code` | 規則引擎、schema、規則資料、測試計畫與驗證證據 |

- 每位成員都要有程式碼貢獻，不可只做文件。
- 組長不直接 push `main`；所有變更都透過 PR 並在 CI 通過後合併。
- 跨領域變更（例如規則＋前端＋測試）拆成多個小 commit，各自使用該領域負責人的 author；由組長在 PR 中彙整。

## 2. 分支策略（GitHub Flow）

- `main`：永遠可部署、可通過 CI 的穩定分支；受分支保護，禁止 force push 與直接 push。
- 功能分支命名：
  - `feat/<scope>-<short-desc>`（新功能，例：`feat/rules-tag-classification`）
  - `fix/<scope>-<short-desc>`（缺陷修正）
  - `docs/<short-desc>`（文件）
  - `test/<scope>-<short-desc>`（測試）
  - `chore/<short-desc>`（工具、CI、依賴）
  - 成果整合分支可用 `pr/<nn>-<scope>`（彈性；最終仍以 PR 合併）。
- 分支生命週期：從最新 `main` 開分支 → 小步 commit → push → 開 PR → CI 綠 → 組長審閱 → Squash/Merge → 刪除分支。
- 同一分支有新推送時 CI 會取消舊 run（concurrency）。

## 3. Issue 與 GitHub Projects 規範

- 所有 PR 都必須對應至少一個 Issue；Issue 標題 `[AP-I3-xx]` 或 `[bug]`，使用 `.github/ISSUE_TEMPLATE/` 表單建立。
- 一張 Issue 只做一件事，估時 0.5–1.5 天（半天為單位，Estimate 1–3）；超過就拆成子 Issue 並掛在 Epic 下。
- GitHub Projects（[看板](https://github.com/users/tky-kevin/projects/2)）欄位：
  - **Status**：Backlog → Ready → In Progress → In Review → Done（PR 合併後才可移到 Done）。
  - **Area**：frontend／backend／db／rules／infra（對應 `area:*` label）。
  - **Estimate**：半天數。
  - **Iteration**：I1／I2／I3（或 Backlog）。
  - **Priority**：high／medium／low（對應 label）。
- 每個 Issue 的 Acceptance Criteria（AC）必須可執行／可驗證；DoD 見 §6。
- 看板統一使用 GitHub Projects（[I3 看板](https://github.com/users/tky-kevin/projects/2)）；規劃與回顧紀錄見 GitHub Projects 與 PR。

## 4. Commit 規範與作者分派

### 4.1 Commit message（Conventional Commits）

```
<type>(<scope>): <簡短說明，繁體中文>

<選填：為什麼、影響、驗證方式>
```

- `type`：`feat`、`fix`、`docs`、`test`、`refactor`、`perf`、`chore`、`ci`。
- `scope`：`rules`、`engine`、`api`、`db`、`ui`、`pages`、`import`、`ai`、`catalog`、`docs`、`ci`、`deploy`。
- 一個 commit 一件事；不要混合無關重排。變更行為時同一次提交應包含對應測試；文件可獨立 commit。
- 建議在訊息中提及 Issue／PR：`Closes #123`、`Refs #120`。

### 4.2 作者（author 與 committer 一致）

依過往任務型別分派（GitHub noreply 地址）：

| 成員 | Name | Email | 負責領域 |
| --- | --- | --- | --- |
| tky-kevin | `tky-kevin` | `131161010+tky-kevin@users.noreply.github.com` | 架構、契約、整合、文件、PR |
| Yili-code | `Yili-code` | `215601951+Yili-code@users.noreply.github.com` | 規則、引擎、schema、測試 |
| Fritzcoding | `Fritzcoding` | `185609185+Fritzcoding@users.noreply.github.com` | 後端 API、DB、認證、catalog |
| MickXie | `MickXie` | `121679767+MickXie@users.noreply.github.com` | 設計系統、共用元件、管理頁 |
| OscarAFK-code | `OscarAFK-code` | `187854499+OscarAFK-code@users.noreply.github.com` | 學生端頁面、學生 API 整合 |

PowerShell 範例：

```powershell
$env:GIT_AUTHOR_NAME="Yili-code"; $env:GIT_AUTHOR_EMAIL="215601951+Yili-code@users.noreply.github.com"
$env:GIT_COMMITTER_NAME="Yili-code"; $env:GIT_COMMITTER_EMAIL="215601951+Yili-code@users.noreply.github.com"
git commit -m "test(rules): 補齊規則邊界案例"
Remove-Item Env:GIT_AUTHOR_NAME, Env:GIT_AUTHOR_EMAIL, Env:GIT_COMMITTER_NAME, Env:GIT_COMMITTER_EMAIL
```

- 文件／需求／SDD／TD／README 類 commit → `tky-kevin`。
- 規則引擎／seed 規則測試／測試文件中的測試案例 → `Yili-code`（與 `tky-kevin` 協調）。
- 後端、DB migration、catalog、CI API job → `Fritzcoding`。
- 前端元件、設計系統、管理頁 → `MickXie`。
- 學生端頁面（Progress/Grades/Plan/Records）→ `OscarAFK-code`。
- 不允許用未登錄的個人名義 commit；不得用 `git commit --author` 冒用未參與成員。

## 5. PR 與合併規範

1. 組員 push 功能分支到 origin。
2. **由組長（`tky-kevin`）開 PR**（或由組員開 draft、組長接手整理）；PR 標題符合 `<type>(<scope>): <摘要>`，填入 `.github/PULL_REQUEST_TEMPLATE.md`：
   - 對應 Issue（`Closes #n`）
   - 變更摘要與影響範圍
   - 實際執行的驗證指令與結果
   - 對應 FR／TC／NFR
   - 是否更新 SRD／SDD／TD／README
3. GitHub Actions CI 必須全綠：
   - `web`：前端／後端型別檢查、`npm run build`（client boundary）、`npm test`、`npm run verify:perf`
   - `docs`：規則 spike、`npm run check:docs`、規則覆蓋對照、OpenAPI lint
   - `api`：migration、seed、`npm run test:db`、`npm run test:migrations`
4. 審閱：至少 1 位非作者（以組長為主）核准；`.github/CODEOWNERS` 要求 `@tky-kevin` review。討論修正以新 commit 推回同一分支，CI 重跑。
5. 合併：僅組長按 **Squash and merge**（或 Merge commit，依 repo 設定）合併回 `main`；確認 CI 綠、無 conflict、文件與測試同步後才 merge；合併後刪除 feature branch、Issue 自動關閉、Projects Status 移至 Done。
6. 分支保護（GitHub Settings → Branches → `main`）：
   - Require a pull request before merging（required approvals: 1，dismiss stale approvals）
   - Require status checks to pass before merging：`web`、`docs`、`api`
   - Require conversation resolution
   - Do not allow bypassing the above settings（含管理員）
   - 禁止 force push 與刪除 `main`

## 6. Definition of Done（DoD）

- [ ] Issue 的 Acceptance Criteria 全部滿足。
- [ ] 程式碼符合既有結構與命名；沒有 debug 程式碼、密鑰或個資。
- [ ] 新增／修改行為有對應自動測試；缺陷修正附迴歸測試。
- [ ] `npm run build`、`npm test`、`npm run test:db`、`npm run test:migrations`、`npm run check:docs` 全數通過（依變更範圍）。
- [ ] 需求／設計／測試／README 文件已同步更新，無過時描述或壞連結。
- [ ] PR 已由組長審閱並在 CI 綠燈後合併至 `main`；對應 Issue 關閉且 Projects 狀態為 Done。
- [ ] 部署相關變更已確認 `/healthz` 與 Docker build（若適用）。

## 7. 本機驗證指令

```powershell
npm ci
npm run db:migrate
npm run db:seed
npx tsc -p tsconfig.app.json --noEmit
npx tsc -p tsconfig.server.json --noEmit
npm test
npm run test:db
npm run test:migrations
npm run verify:perf
npm run build
npm run check:docs
node scripts/verify-rule-coverage.mjs
npx --yes @redocly/cli@latest lint docs/design/openapi.yaml
```

## 8. AI 協作規範

- AI 僅產生草案或實作建議，必須人工閱讀、驗證與納入 review；不得在程式碼、Issue、PR 或文件中放入真實密碼、token 或個資。
- AI 產生的規則／提示詞需標示「AI 產生，未經官方驗證」，且經 schema 驗證與測試案例通過才可發布。
- 使用 AI 輔助的變更仍適用本文件所有 commit／PR／CI／DoD 規範；commit 作者為實際負責該領域的組員。

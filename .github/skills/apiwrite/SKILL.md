---
name: apiwrite
description: >
  API 文件生成 Agent。當使用者提供程式碼（路由定義、Controller、OpenAPI YAML、Postman Collection 或任何 API 相關原始碼），
  並要求「產生 API 文件」、「寫 API 說明」、「整理端點清單」、「產出 Swagger」或「建立開發者文件」時觸發此技能。
  支援 REST、GraphQL、WebSocket 等協定，輸出格式可為 Markdown、OpenAPI 3.0 YAML 或 HTML。
license: MIT
---

# API 文件生成 Agent Skill

此技能引導 Agent 從程式碼、設計稿或口述需求，自動產出專業、完整、開發者友善的 API 參考文件。

使用者提供：程式碼檔案 / 路由定義 / 現有文件草稿 / 口頭描述，可選擇性指定目標受眾（前端工程師、第三方開發者、內部團隊）與輸出格式。

文件旨在提供開發者一個清晰的實作指引與維護參考，包含資料流、資料流程圖、互動邏輯與 API 規格。

---

## Phase 1｜資訊萃取

### 1-1 程式碼解析

若使用者上傳程式碼，**依序執行**：

```
優先掃描以下關鍵模式：
├── 路由定義       @app.route / router.get / app.use / @Controller
├── 請求參數       query / body / params / headers / path variables
├── 回應結構       return / res.json / ResponseEntity / schema 定義
├── 驗證規則       @Valid / zod / Joi / middleware 攔截
├── 錯誤代碼       throw / HttpException / status code mapping
└── 認證機制       JWT / OAuth / API Key / Session
```

**欄位萃取表（每個端點）：**

| 欄位 | 來源位置 | 若找不到的處理 |
|------|---------|-------------|
| HTTP Method | 路由裝飾器 / router.method | 標注「未明確定義」|
| Path | 路由字串 | 必填，缺少則中斷並詢問 |
| 描述 | 函數名稱 / 註解 / JSDoc | 依函數命名推斷，標注「(推斷)」|
| Request Body Schema | 型別定義 / DTO / Zod Schema | 列出已知欄位，標注「可能不完整」|
| Response Schema | 回傳型別 / 範例物件 | 同上 |
| 認證需求 | Middleware / Guard | 未知時標注「請確認」|
| 錯誤碼 | throw 語句 / 錯誤處理 | 列出 HTTP 標準碼作為預設 |

### 1-2 缺漏資訊確認

解析完成後，若有以下情況，**一次性**向使用者提問（不分多輪詢問）：

```
以下資訊尚未能從程式碼中確認，請補充：
1. [若缺少] API Base URL 是？
2. [若缺少] 認證方式：Bearer Token / API Key / 無需認證？
3. [若有模糊端點] /users/{id} 的 id 格式為整數或 UUID？
4. [若缺少] 是否有 Rate Limiting 限制？
```

---

## Phase 2｜文件結構設計

### 標準 REST API 文件結構

```
# {服務名稱} API 文件

## 概覽
- Base URL
- 版本資訊
- 認證說明
- 通用請求標頭
- 通用錯誤代碼

## 端點索引（快速導覽表格）

## 端點詳細說明
### {分組名稱}（依資源或功能分組）
#### POST /endpoint
#### GET /endpoint/{id}
...

## 資料模型（Schema 定義）

## 附錄
- 錯誤代碼一覽
- 變更記錄（Changelog）
```

### 分組策略（依情況選擇）

| 情境 | 分組方式 | 範例 |
|------|---------|------|
| 資源導向 API | 依資源名稱 | Users、Products、Orders |
| 功能導向 API | 依功能模組 | 認證、通知、報表 |
| 微服務 | 依服務邊界 | User Service、Payment Service |
| 混合 | 先資源後功能 | 依實際結構判斷 |

---

## Phase 3｜端點文件撰寫

**每個端點必須包含以下所有區塊：**

```markdown
#### `POST /api/v1/users`

> 建立新使用者帳號。帳號建立後系統將發送驗證信件至指定 Email。

**認證：** 需要 Admin Token  
**Rate Limit：** 100 次/分鐘

---

**Request Headers**

| Header | 必填 | 說明 |
|--------|------|------|
| Authorization | ✅ | `Bearer {token}` |
| Content-Type | ✅ | `application/json` |

---

**Request Body**

| 欄位 | 型別 | 必填 | 說明 | 限制 |
|------|------|------|------|------|
| email | string | ✅ | 使用者 Email | 最長 255 字元，需符合 Email 格式 |
| password | string | ✅ | 登入密碼 | 最短 8 字元，需含大小寫與數字 |
| name | string | ✅ | 顯示名稱 | 最長 50 字元 |
| role | enum | ❌ | 使用者角色 | `"user"` \| `"admin"`，預設 `"user"` |

**Request 範例**

```json
{
  "email": "jane@example.com",
  "password": "Secure@1234",
  "name": "Jane Doe",
  "role": "user"
}
```

---

**Response**

**成功 `201 Created`**

```json
{
  "success": true,
  "data": {
    "id": "usr_01HX5F2K8M",
    "email": "jane@example.com",
    "name": "Jane Doe",
    "createdAt": "2025-03-04T10:00:00Z"
  }
}
```

**失敗情境**

| HTTP 狀態碼 | 錯誤代碼 | 說明 |
|------------|---------|------|
| 400 | `INVALID_EMAIL` | Email 格式不正確 |
| 400 | `WEAK_PASSWORD` | 密碼不符合強度要求 |
| 409 | `EMAIL_ALREADY_EXISTS` | Email 已被註冊 |
| 429 | `RATE_LIMIT_EXCEEDED` | 請求頻率超出限制 |

```json
{
  "success": false,
  "error": {
    "code": "EMAIL_ALREADY_EXISTS",
    "message": "此 Email 已被其他帳號使用"
  }
}
```
```

---

## Phase 4｜OpenAPI 3.0 YAML 輸出（選用）

若使用者要求 Swagger / OpenAPI 格式，依以下模板輸出：

```yaml
openapi: 3.0.3
info:
  title: {服務名稱} API
  description: {服務簡述}
  version: "1.0.0"
  contact:
    name: API Support
    email: api@example.com

servers:
  - url: https://api.example.com/v1
    description: 正式環境
  - url: https://api-staging.example.com/v1
    description: 測試環境

security:
  - bearerAuth: []

components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT

  schemas:
    User:
      type: object
      required: [email, password, name]
      properties:
        email:
          type: string
          format: email
          maxLength: 255
        password:
          type: string
          minLength: 8
        name:
          type: string
          maxLength: 50
        role:
          type: string
          enum: [user, admin]
          default: user

    ErrorResponse:
      type: object
      properties:
        success:
          type: boolean
          example: false
        error:
          type: object
          properties:
            code:
              type: string
            message:
              type: string

paths:
  /users:
    post:
      tags: [Users]
      summary: 建立使用者
      description: 建立新使用者帳號，建立後發送驗證信
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/User'
      responses:
        '201':
          description: 建立成功
        '400':
          description: 請求參數錯誤
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'
```

---

## Phase 5｜品質檢核

完成草稿後執行自檢：

```
一致性檢查：
□ 所有端點命名風格一致（全小寫、kebab-case）
□ 回應 JSON 結構一致（同一服務用相同的 wrapper）
□ 錯誤代碼格式一致（全大寫底線 or camelCase 選一）
□ 日期時間格式統一（ISO 8601：YYYY-MM-DDThh:mm:ssZ）

完整性檢查：
□ 每個端點都有：描述、參數、回應、錯誤碼
□ 所有必填欄位有明確標示
□ 認證需求在每個端點都有說明
□ 至少有一個完整的 cURL 範例（放在概覽章節）

可讀性檢查：
□ 技術術語附有簡短解釋（首次出現時）
□ 路徑變數、Query 參數與 Body 分開說明
□ 大型回應物件有對應的 Schema 定義區塊
```

---

## 撰寫原則

**DO：**
- 用開發者視角撰寫，直接說明「如何使用」而非「系統如何實作」
- 每個參數的「限制」欄位寫具體數字（`最長 255 字元`，而非`有長度限制`）
- 錯誤訊息表格包含實際可能收到的 `error.code` 字串
- 範例資料使用真實且有意義的假資料（`jane@example.com` 而非 `string`）

**DON'T：**
- 不寫「此欄位為選填」而不說明省略後的預設行為
- 不使用 `TODO`、`TBD`、`待補充` 等佔位詞，有缺漏明確標注「(請確認)」
- 不混用不同認證描述方式（統一用一種格式）
- 不跳過錯誤碼章節（錯誤處理是 API 文件最常被忽視的部分）

---

## 輸出物

| 輸出檔案 | 說明 | 觸發條件 |
|---------|------|---------|
| `api-reference.md` | Markdown 格式完整文件 | 預設輸出 |
| `openapi.yaml` | OpenAPI 3.0 規格檔 | 使用者要求 Swagger/OpenAPI |
| `api-reference.html` | 單頁 HTML 文件 | 使用者要求可瀏覽版本 |

**所有輸出存放至 `/spec/SPEC_{目標檔案主檔名}.md`，並使用 `present_files` 工具提供使用者下載。**
# WebRTC Signaling Server API 文件

## 概覽

| 項目 | 值 |
|------|-----|
| Base URL | `http://localhost:8080` |
| 版本 | 1.0.0 |
| 協定 | WebSocket over STOMP（含 SockJS fallback） |
| 認證 | 無需認證 |
| 訊息格式 | JSON |

### 通用請求標頭（HTTP Upgrade）

| Header | 必填 | 說明 |
|--------|------|------|
| `Upgrade` | ✅ | `websocket` |
| `Connection` | ✅ | `Upgrade` |

### ICE 伺服器（客戶端配置）

| STUN Server | 說明 |
|-------------|------|
| `stun:stun.l.google.com:19302` | Google 公開 STUN 伺服器（主） |
| `stun:stun1.l.google.com:19302` | Google 公開 STUN 伺服器（備） |

---

## 端點索引

| 類型 | 目的地 | 方向 | 說明 |
|------|--------|------|------|
| WebSocket 連線 | `/ws` | Client → Server | 建立 SockJS/STOMP 連線 |
| STOMP 發送 | `/app/signal` | Client → Server | 傳送所有信令訊息 |
| STOMP 訂閱 | `/topic/room/{roomId}` | Server → Client | 接收房間內廣播的信令訊息 |

---

## 端點詳細說明

### 連線管理

#### `WebSocket GET /ws`

> 建立 SockJS/STOMP WebSocket 連線。支援原生 WebSocket 與 HTTP 長輪詢 fallback（由 SockJS 自動協商）。

**認證：** 無需認證
**Protocol：** SockJS → STOMP

---

**連線流程**

```
1. 建立 SockJS 連線至 /ws
2. 建立 STOMP session（stompClient.connect）
3. 訂閱 /topic/room/{roomId}
4. 發送 join 訊息至 /app/signal
```

**cURL 範例（WebSocket Upgrade）**

```bash
curl -i -N \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  -H "Sec-WebSocket-Version: 13" \
  http://localhost:8080/ws/websocket
```

**JavaScript 連線範例**

```javascript
const socket = new SockJS('http://localhost:8080/ws');
const stompClient = Stomp.over(socket);

stompClient.connect({}, () => {
    // 連線成功，開始訂閱與發送
}, (error) => {
    console.error('連線失敗:', error);
});
```

---

### 信令訊息

#### `STOMP SEND /app/signal`

> 傳送 WebRTC 信令訊息至伺服器。伺服器收到後廣播至對應房間的 `/topic/room/{roomId}`。

**認證：** 無需認證
**Rate Limit：** 無明確限制（請確認）

---

**Request Body（STOMP Frame Payload）**

| 欄位 | 型別 | 必填 | 說明 | 限制 |
|------|------|------|------|------|
| `type` | string | ✅ | 訊息類型 | `"join"` \| `"leave"` \| `"offer"` \| `"answer"` \| `"ice-candidate"` |
| `roomId` | string | ✅ | 房間識別碼 | 任意字串，如 `"room-001"` |
| `senderId` | string | ✅ | 發送端客戶端 ID | 客戶端自行生成的隨機字串 |
| `targetId` | string | ❌ | 目標客戶端 ID | `null` 表示廣播至整個房間 |
| `data` | any | ❌ | 訊息負載 | 依 `type` 不同，內容為字串、SDP 物件或 ICE candidate 物件 |

---

**訊息類型說明**

##### `join` — 加入房間

宣告自己進入房間，讓其他成員發起 offer。

```json
{
  "type": "join",
  "roomId": "room-001",
  "senderId": "a1b2c3d4",
  "targetId": null,
  "data": "Alice"
}
```

> `data`：使用者顯示名稱（字串）

---

##### `leave` — 離開房間

宣告自己離開房間，讓其他成員清除對應的 peer connection。

```json
{
  "type": "leave",
  "roomId": "room-001",
  "senderId": "a1b2c3d4",
  "targetId": null,
  "data": "Alice"
}
```

> `data`：使用者顯示名稱（字串）

---

##### `offer` — SDP Offer

發送 WebRTC SDP Offer 至指定對端，啟動 P2P 連線協商。

```json
{
  "type": "offer",
  "roomId": "room-001",
  "senderId": "a1b2c3d4",
  "targetId": "e5f6g7h8",
  "data": {
    "type": "offer",
    "sdp": "v=0\r\no=- 46117317 2 IN IP4 127.0.0.1\r\n..."
  }
}
```

> `data`：`RTCSessionDescriptionInit` 物件，包含 `type: "offer"` 與 SDP 字串

---

##### `answer` — SDP Answer

回應對端的 Offer，完成 SDP 協商。

```json
{
  "type": "answer",
  "roomId": "room-001",
  "senderId": "e5f6g7h8",
  "targetId": "a1b2c3d4",
  "data": {
    "type": "answer",
    "sdp": "v=0\r\no=- 98312741 2 IN IP4 127.0.0.1\r\n..."
  }
}
```

> `data`：`RTCSessionDescriptionInit` 物件，包含 `type: "answer"` 與 SDP 字串

---

##### `ice-candidate` — ICE Candidate

交換 ICE candidate，用於 NAT 穿透與連線路徑協商。

```json
{
  "type": "ice-candidate",
  "roomId": "room-001",
  "senderId": "a1b2c3d4",
  "targetId": "e5f6g7h8",
  "data": {
    "candidate": "candidate:1 1 UDP 2122252543 192.168.1.10 54321 typ host",
    "sdpMid": "0",
    "sdpMLineIndex": 0
  }
}
```

> `data`：`RTCIceCandidateInit` 物件

---

#### `STOMP SUBSCRIBE /topic/room/{roomId}`

> 訂閱房間廣播頻道，接收房間內所有成員的信令訊息。伺服器收到 `/app/signal` 訊息後，原封不動廣播至此 topic。

**Path 參數**

| 參數 | 型別 | 必填 | 說明 |
|------|------|------|------|
| `roomId` | string | ✅ | 房間識別碼，需與發送訊息時的 `roomId` 一致 |

**接收訊息格式：** 與 [STOMP SEND /app/signal](#stomp-send-appsignal) 的 Request Body 相同

**JavaScript 訂閱範例**

```javascript
stompClient.subscribe(`/topic/room/${roomId}`, (frame) => {
    const msg = JSON.parse(frame.body);

    // 忽略自己發出的訊息
    if (msg.senderId === CLIENT_ID) return;

    // 依訊息類型處理
    switch (msg.type) {
        case 'join':    /* 有人加入，發起 offer */ break;
        case 'offer':   /* 收到 offer，回傳 answer */ break;
        case 'answer':  /* 收到 answer，設定遠端描述 */ break;
        case 'ice-candidate': /* 添加 ICE candidate */ break;
        case 'leave':   /* 有人離開，清除 peer */ break;
    }
});
```

---

## 資料模型

### SignalingMessage

| 欄位 | 型別 | 說明 |
|------|------|------|
| `type` | `string` | 訊息類型：`join` \| `leave` \| `offer` \| `answer` \| `ice-candidate` |
| `roomId` | `string` | 房間識別碼 |
| `senderId` | `string` | 發送端客戶端 ID（客戶端自行生成） |
| `targetId` | `string \| null` | 目標客戶端 ID；`null` 為廣播至整個房間 |
| `data` | `string \| RTCSessionDescriptionInit \| RTCIceCandidateInit \| null` | 訊息負載，依 `type` 而異（見下表） |

### `data` 欄位對應

| `type` | `data` 型別 | `targetId` |
|--------|------------|-----------|
| `join` | `string`（使用者名稱） | `null`（廣播） |
| `leave` | `string`（使用者名稱） | `null`（廣播） |
| `offer` | `RTCSessionDescriptionInit` | 目標 `senderId` |
| `answer` | `RTCSessionDescriptionInit` | 目標 `senderId` |
| `ice-candidate` | `RTCIceCandidateInit` | 目標 `senderId` |

### RTCSessionDescriptionInit

| 欄位 | 型別 | 說明 |
|------|------|------|
| `type` | `"offer" \| "answer"` | SDP 描述類型 |
| `sdp` | `string` | SDP（Session Description Protocol）字串 |

### RTCIceCandidateInit

| 欄位 | 型別 | 說明 |
|------|------|------|
| `candidate` | `string` | ICE candidate 字串 |
| `sdpMid` | `string \| null` | 媒體串流識別碼 |
| `sdpMLineIndex` | `number \| null` | SDP 媒體行索引 |

---

## 完整信令流程圖

```
Client A                  Server                  Client B
   |                        |                        |
   |-- WebSocket Connect --> |                        |
   |-- SUBSCRIBE /topic/room/room-001 -->             |
   |-- SEND join (data: "Alice") ------->             |
   |                        |                        |
   |                        | <-- WebSocket Connect -|
   |                        | <-- SUBSCRIBE /topic/room/room-001
   |                        | <-- SEND join (data: "Bob")
   |                        |                        |
   | <-- broadcast join (senderId: B) -------------- |
   |                        |                        |
   |-- SEND offer (targetId: B) ----->               |
   |                        | --- broadcast offer --> |
   |                        |                        |
   |                        | <-- SEND answer (targetId: A)
   | <-- broadcast answer --|                        |
   |                        |                        |
   |-- SEND ice-candidate (targetId: B) ->           |
   |                        | -- broadcast ice -----> |
   |                        |                        |
   | <========== P2P 直連建立（不經伺服器）==========> |
   |                        |                        |
   |-- SEND leave ---------->                        |
   |                        | -- broadcast leave ---> |
```

---

## 附錄

### 通用錯誤情境

| 情境 | 說明 | 處理方式 |
|------|------|---------|
| WebSocket 連線失敗 | 伺服器未啟動或網路問題 | SockJS 自動降級為 HTTP long-polling |
| ICE Candidate 添加失敗 | Remote description 尚未設定 | 客戶端應忽略錯誤（`console.warn`） |
| Peer 連線斷開 | 網路不穩或對端離開 | 監聽 `connectionState` 為 `disconnected`/`failed`/`closed` 並清除 peer |

### 客戶端 ID 生成

客戶端 ID 由客戶端自行生成，伺服器不分配：

```javascript
const CLIENT_ID = Math.random().toString(36).substring(2, 10);
// 範例：'a1b2c3d4'（8 字元英數字）
```

### 變更記錄

| 版本 | 日期 | 說明 |
|------|------|------|
| 1.0.0 | 2026-03-06 | 初版文件建立 |
| 1.1.0 | 2026-03-06 | 新增資料庫結構文件（Entity Table、ERD） |

---

## 資料庫結構

### 概覽

| 項目 | 值 |
|------|-----|
| 資料庫系統 | MySQL 8.x |
| Schema 名稱 | `webrtc` |
| 連線埠 | `3306` |
| 時區 | `Asia/Taipei` |
| ORM | Spring Data JPA / Hibernate |
| DDL 策略 | `validate`（結構由手動 migration 管理） |

---

### Entity Table 定義

#### `rooms` — 房間資料表

儲存每個 WebRTC 通話房間的基本資訊。

| 欄位名稱 | 資料型別 | 限制 | 說明 |
|----------|----------|------|------|
| `id` | `BIGINT` | PK, AUTO_INCREMENT | 系統主鍵 |
| `room_id` | `VARCHAR(100)` | UNIQUE, NOT NULL | 房間識別碼（如 `"room-001"`） |
| `created_at` | `DATETIME` | NOT NULL | 房間建立時間 |
| `updated_at` | `DATETIME` | | 最後更新時間 |
| `is_active` | `BOOLEAN` | NOT NULL, DEFAULT `TRUE` | 是否仍在使用中 |

```sql
CREATE TABLE rooms (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    room_id    VARCHAR(100) NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME              DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    is_active  BOOLEAN      NOT NULL DEFAULT TRUE,
    PRIMARY KEY (id),
    UNIQUE KEY uq_rooms_room_id (room_id)
);
```

---

#### `participants` — 參與者資料表

記錄每次加入房間的客戶端資訊與進出時間。

| 欄位名稱 | 資料型別 | 限制 | 說明 |
|----------|----------|------|------|
| `id` | `BIGINT` | PK, AUTO_INCREMENT | 系統主鍵 |
| `room_id` | `BIGINT` | FK → `rooms.id`, NOT NULL | 所屬房間 |
| `client_id` | `VARCHAR(50)` | NOT NULL | 客戶端自生成 ID（`senderId`） |
| `display_name` | `VARCHAR(100)` | | 使用者顯示名稱（`join.data`） |
| `joined_at` | `DATETIME` | NOT NULL | 加入時間 |
| `left_at` | `DATETIME` | | 離開時間；`NULL` 表示仍在房間內 |

```sql
CREATE TABLE participants (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    room_id      BIGINT       NOT NULL,
    client_id    VARCHAR(50)  NOT NULL,
    display_name VARCHAR(100),
    joined_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    left_at      DATETIME,
    PRIMARY KEY (id),
    CONSTRAINT fk_participants_room FOREIGN KEY (room_id) REFERENCES rooms (id)
);
```

---

#### `signaling_messages` — 信令訊息紀錄表

記錄所有經過伺服器的信令訊息，用於稽核與除錯。

| 欄位名稱 | 資料型別 | 限制 | 說明 |
|----------|----------|------|------|
| `id` | `BIGINT` | PK, AUTO_INCREMENT | 系統主鍵 |
| `room_id` | `BIGINT` | FK → `rooms.id`, NOT NULL | 所屬房間 |
| `sender_id` | `VARCHAR(50)` | NOT NULL | 發送端客戶端 ID |
| `target_id` | `VARCHAR(50)` | | 目標客戶端 ID；`NULL` 為廣播 |
| `type` | `ENUM` | NOT NULL | 訊息類型（見下方） |
| `data` | `TEXT` | | JSON 格式的訊息負載 |
| `created_at` | `DATETIME` | NOT NULL | 訊息送達時間 |

`type` 欄位允許值：`'join'` \| `'leave'` \| `'offer'` \| `'answer'` \| `'ice-candidate'`

```sql
CREATE TABLE signaling_messages (
    id         BIGINT                                                          NOT NULL AUTO_INCREMENT,
    room_id    BIGINT                                                          NOT NULL,
    sender_id  VARCHAR(50)                                                     NOT NULL,
    target_id  VARCHAR(50),
    type       ENUM('join','leave','offer','answer','ice-candidate')           NOT NULL,
    data       TEXT,
    created_at DATETIME                                                        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_signaling_room FOREIGN KEY (room_id) REFERENCES rooms (id)
);
```

---

### ERD 圖

```mermaid
erDiagram
    rooms {
        BIGINT      id          PK  "系統主鍵"
        VARCHAR100  room_id     UK  "房間識別碼"
        DATETIME    created_at      "建立時間"
        DATETIME    updated_at      "更新時間"
        BOOLEAN     is_active       "是否啟用"
    }

    participants {
        BIGINT      id           PK "系統主鍵"
        BIGINT      room_id      FK "所屬房間"
        VARCHAR50   client_id       "客戶端 ID"
        VARCHAR100  display_name    "顯示名稱"
        DATETIME    joined_at       "加入時間"
        DATETIME    left_at         "離開時間"
    }

    signaling_messages {
        BIGINT      id         PK  "系統主鍵"
        BIGINT      room_id    FK  "所屬房間"
        VARCHAR50   sender_id      "發送端 ID"
        VARCHAR50   target_id      "目標端 ID"
        ENUM        type           "訊息類型"
        TEXT        data           "JSON 負載"
        DATETIME    created_at     "訊息時間"
    }

    rooms ||--o{ participants       : "擁有"
    rooms ||--o{ signaling_messages : "記錄"
```

---

### 資料關聯說明

| 關聯 | 類型 | 說明 |
|------|------|------|
| `rooms` → `participants` | 一對多 | 一個房間可有多位參與者；每筆 `participants` 紀錄代表一次加入事件 |
| `rooms` → `signaling_messages` | 一對多 | 一個房間對應多筆信令紀錄；所有通過伺服器的訊息均留存 |

### 索引建議

| 資料表 | 欄位 | 索引類型 | 用途 |
|--------|------|----------|------|
| `rooms` | `room_id` | UNIQUE | 快速查詢房間 |
| `participants` | `room_id` | INDEX | 查詢房間所有參與者 |
| `participants` | `client_id` | INDEX | 查詢特定客戶端的所有會話 |
| `signaling_messages` | `room_id` | INDEX | 查詢房間信令歷史 |
| `signaling_messages` | `sender_id` | INDEX | 查詢特定發送者的訊息 |
| `signaling_messages` | `created_at` | INDEX | 依時間排序與範圍查詢 |

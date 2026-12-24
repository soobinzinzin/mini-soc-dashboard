# Báo Cáo Tổng Quan Dự Án: Mini-SOC Dashboard (CMP436)

Tài liệu kỹ thuật đối chiếu trực tiếp từ mã nguồn và file cấu hình thực tế tại workspace `mini-soc-lab-v2` (cập nhật ngày `03/12/2026`). Dùng để chuyển giao ngữ cảnh cho AI khác đọc hiểu và đánh giá đồ án.

---

## 1. Cấu trúc thư mục (Directory Tree)

```text
mini-soc-lab-v2/
├── .env.example                 # Mẫu biến môi trường (DB password, Telegram, API key, CORS)
├── .gitignore                   # Bỏ qua .env, node_modules, __pycache__, dist, logs
├── docker-compose.yml           # Định nghĩa 13 container trên 4 mạng bridge tách biệt
├── README.md                    # Hướng dẫn khởi chạy và vận hành dự án
├── CONTEXT.md                   # Đặc tả yêu cầu & ràng buộc kỹ thuật gốc của đồ án
├── MANAGER_LOG.md               # Nhật ký quản lý mốc tiến độ
├── PROGRESS.md                  # Nhật ký chi tiết các đợt kiểm thử và xác minh
├── agent/
│   ├── Dockerfile               # Image python:3.11-slim chạy agent.py
│   ├── agent.py                 # Python Shipper Agent đọc Snort Fast Alert, sinh UUIDv5, retry backoff
│   ├── requirements.txt         # Không cài gói ngoài (dùng 100% thư viện chuẩn Python)
│   └── test_agent.py            # 12 unit test cho regex parser, UUIDv5, retry 5xx, X-API-Key
├── attacker/
│   ├── Dockerfile               # Image kalilinux/kali-rolling cài nmap, hydra, hping3, rockyou.txt
│   └── demo_traffic.sh          # Kịch bản tấn công mẫu vào 3 site (HQ, Server Farm, DMZ)
├── central/
│   ├── Dockerfile               # Image python:3.11-slim chạy uvicorn main:app cổng 8000
│   ├── requirements.txt         # FastAPI, Uvicorn, Pydantic v2, psycopg2-binary, httpx
│   ├── main.py                  # REST API (8 route), security middleware, CORS, background Stale Closer
│   ├── schemas.py               # Pydantic v2 schema + validator IPv4/IPv6, site, protocol
│   ├── db.py                    # ThreadedConnectionPool (psycopg2), upsert_sensor, insert_raw_alert
│   ├── correlation.py           # Engine tương quan cửa sổ trượt 10s, ánh xạ severity, gọi Notifier nền
│   ├── notifier.py              # Gửi Telegram Bot API (HTML + html.escape, retry 3x) qua httpx
│   ├── notifications_db.py      # Lưu lịch sử gửi thông báo (sent/failed) vào bảng notifications
│   ├── test_db.py               # 9 test kiểm tra DB, chống trùng lặp và bảo mật API (401/403/422)
│   ├── test_correlation.py      # 16 unit test cho thuật toán gom nhóm 10s và đóng sự cố quá hạn
│   └── test_notifier.py         # 19 unit test cho lọc severity, thoát HTML và luồng không chặn
├── dashboard/
│   ├── Dockerfile               # Multi-stage build: node:20-alpine build Vite -> nginx:alpine serve dist/
│   ├── nginx.conf               # Cấu hình SPA fallback, gzip, server_tokens off và 4 security headers
│   ├── package.json             # React 18, Vite 5, Vitest, @testing-library/react
│   ├── index.html               # HTML gốc của SPA
│   ├── vite.config.js           # Cấu hình Vite & Vitest (jsdom)
│   ├── run_tests.js             # 18 unit test bằng Node cho các hàm tiện ích utils.js
│   └── src/
│       ├── main.jsx             # Điểm khởi chạy React DOM
│       ├── App.jsx              # Toàn bộ giao diện Dashboard (KPI, phân bố site, lọc, tìm kiếm, bảng)
│       ├── utils.js             # API_BASE_URL, bảng ánh xạ SID/Severity, định dạng thời gian
│       ├── index.css            # Giao diện OLED Dark High-Contrast & responsive mobile 390x844
│       └── App.test.jsx         # 16 test giao diện React bằng Vitest + Testing Library
├── db/
│   └── init.sql                 # Schema khởi tạo 5 bảng PostgreSQL 15 và các chỉ mục (indexes)
├── sensor/
│   ├── Dockerfile               # Image ubuntu:22.04 cài Snort 2.9, chạy chế độ -A fast
│   ├── snort.conf               # Cấu hình Snort tối giản xuất alert_fast ra /var/log/snort/alert
│   └── local.rules              # 3 luật phát hiện cốt lõi (SID 1000001, 1000002, 1000003)
├── victim/
│   └── Dockerfile               # Image ubuntu:22.04 mở SSH (demo/demo123) và HTTP cổng 80
├── scripts/
│   └── prepare_demo_data.py     # Script nạp dữ liệu demo chuẩn phục vụ bảo vệ
├── docs/
│   ├── diagrams/                # Mã nguồn .mmd và ảnh .png/.svg cho Use Case, C1, C2, C3, ERD
│   ├── submissions/week8..13/   # Tài liệu, ảnh chụp và slide nộp từng tuần (Week 8 đến Week 13)
│   └── CMP436_Report_PhanHuuTai_Updated_v2.docx/.pdf # Báo cáo đầy đủ (bản tiếng Anh)
└── evidence/                    # Log kiểm chứng thực tế từ T8 đến T13 và tách 4 mạng Docker
```

*(Ghi chú: Thư mục gốc còn 6 file script thử nghiệm layout sơ đồ `test_diag.py`, `test_full.py`, `test_h.py`, `test_layout.py`, `test_rank.py`, `test_variations.py`, không tham gia runtime sản phẩm.)*

---

## 2. Tech Stack & Hạ tầng

### Phần mềm & Thư viện
- **Frontend (`dashboard/package.json`):** React `^18.3.1`, React DOM `^18.3.1`, Vite `^5.4.8`, CSS thuần (`src/index.css`, không dùng Tailwind hay Chart.js), phục vụ qua `nginx:alpine`. Kiểm thử bằng Vitest `^2.1.2`, `@testing-library/react` `^16.0.1`, `jsdom` `^25.0.1`.
- **Backend (`central/requirements.txt`):** Python `3.11-slim`, FastAPI `>=0.110.0`, Uvicorn `[standard]>=0.28.0`, Pydantic `>=2.6.0`, `psycopg2-binary>=2.9.9`, `httpx>=0.27.0`.
- **Shipper Agent (`agent/requirements.txt`):** Python `3.11-slim`, **0 thư viện bên ngoài**, chỉ dùng thư viện chuẩn (`urllib`, `re`, `json`, `uuid`, `datetime`). *(Không dùng Fluent Bit hay Filebeat trong bản cài đặt hiện tại.)*
- **Database:** PostgreSQL 15 (`postgres:15-alpine`) với volume `pgdata`.
- **IDS & Môi trường tấn công:** Snort v2.9 trên `ubuntu:22.04` (`-A fast`), `victim` mở SSH cổng 22 và HTTP cổng 80, `attacker` dùng `kalilinux/kali-rolling` cài `nmap`, `hydra`, `hping3`, `iputils-ping`, `rockyou.txt`.

### 13 Service trong `docker-compose.yml` và 4 Mạng cô lập
- **4 mạng Docker bridge:** `net-hq`, `net-serverfarm`, `net-dmz` (3 mạng chi nhánh), và `net-central` (mạng quản trị trung tâm).
- **Nhóm chi nhánh (7 container):**
  - `attacker` (gắn vào `net-hq`, `net-serverfarm`, `net-dmz`; **không** gắn `net-central`).
  - `victim-hq`, `victim-serverfarm`, `victim-dmz` (mỗi máy thuộc đúng 1 mạng site).
  - `sensor-hq`, `sensor-serverfarm`, `sensor-dmz` (chạy `network_mode: "service:victim-*"` với quyền `NET_ADMIN`, `NET_RAW`, ghi log vào `./logs/<site>:/var/log/snort`).
- **Nhóm trung tâm & thu thập (6 container trên `net-central`):**
  - `agent-hq`, `agent-serverfarm`, `agent-dmz` (mount `./logs/<site>:/var/log/snort:ro`, gửi HTTP POST về `soc-central`).
  - `postgres` (`container_name: soc-postgres`, healthcheck `pg_isready`, không mở port ra host).
  - `soc-central` (bind `127.0.0.1:8000:8000`).
  - `soc-dashboard` (bind `5173:80`).

---

## 3. Kiến trúc & Luồng dữ liệu (Data Flow)

```text
[attacker]
   │  (nmap / ping -f / hydra trên net-hq, net-serverfarm, net-dmz)
   ▼
[victim-<site> + sensor-<site> (Snort -A fast, shared netns)]
   │  Ghi dòng log đơn vào /var/log/snort/alert
   ▼
[agent-<site> (Python Shipper Agent, mount :ro, chạy trên net-central)]
   │  1. Tail file theo st_ino & st_size (xử lý log rotation)
   │  2. Parse Fast Alert bằng regex, lùi 1 năm nếu ngày log > hiện tại + 1 ngày
   │  3. Sinh telemetry_id = uuid5(NAMESPACE_DNS, f"{sensor_id}|{raw_log}")
   │  4. POST /api/v1/telemetry kèm header X-API-Key (retry exponential backoff khi lỗi mạng/5xx)
   ▼
[soc-central (FastAPI + Pydantic v2)]
   │  1. security_guard_middleware: kiểm tra X-API-Key bằng hmac.compare_digest() (401), khóa DELETE (403)
   │  2. schemas.py: kiểm tra IPv4/IPv6 (ipaddress), site, protocol, priority 0..4, batch <= 500 (413/422)
   │  3. db.py: upsert_sensor() và insert_raw_alert() với ON CONFLICT (telemetry_id) DO NOTHING
   │  4. correlation.py: gom nhóm theo (site, sid, src_ip) trong cửa sổ trượt 10 giây -> bảng incidents
   │     - Stale Closer (background async task chạy mỗi 5s): tự đóng incident quá 10s không có alert mới
   │     - Nếu là incident MỚI mức critical/high -> chạy threading.Thread(daemon=True) gọi notifier.py
   ▼
[PostgreSQL 15 (minisoc)] <---> [notifier.py -> Telegram Bot API (HTML + html.escape, ghi bảng notifications)]
   │
   ▼  (HTTP polling mỗi 5 giây: GET /api/v1/incidents & /incidents/stats)
[soc-dashboard (React 18 + Nginx Alpine, cổng 5173)]
```

---

## 4. Các tính năng & API hiện có

### Backend REST API (`central/main.py`, 8 routes)
| Method | Route | Chức năng & Bảo vệ |
| :--- | :--- | :--- |
| `GET` | `/` | Thông tin dịch vụ API |
| `GET` | `/health` | Kiểm tra sống của FastAPI và kết nối PostgreSQL (`"database": "ok"`) |
| `POST` | `/api/v1/telemetry` | Nhận 1 cảnh báo hoặc mảng batch (`<= 500`), bắt buộc `X-API-Key` (`401`), validate Pydantic (`422`), lưu `raw_alerts` và kích hoạt Correlation Engine |
| `GET` | `/api/v1/telemetry` | Trả danh sách cảnh báo thô (`limit`, lọc `site`/`sid`) |
| `GET` | `/api/v1/telemetry/stats` | Thống kê tổng số `raw_alerts` theo `by_site`, `by_signature`, `by_protocol` |
| `DELETE` | `/api/v1/telemetry` | Xóa `raw_alerts`; **khóa mặc định trả `403`** trừ khi `ALLOW_TELEMETRY_TRUNCATE=true` và đúng `X-API-Key` |
| `GET` | `/api/v1/incidents` | Trả danh sách sự cố đã tương quan (`status=all\|open\|closed`, `limit`) |
| `GET` | `/api/v1/incidents/stats` | Thống kê `total_incidents`, `by_severity`, `by_status` |

- **Cơ chế cập nhật realtime:** Client-side HTTP Polling chu kỳ `5000 ms` trong `dashboard/src/App.jsx` (không dùng WebSocket/SSE), tự động tạm dừng polling khi chuyển tab (`visibilitychange`) hoặc khi người dùng bấm nút **Tạm dừng**.

### Frontend Components & Giao diện (`dashboard/src/App.jsx`)
- **Header & Điều khiển vận hành:** Trạng thái kết nối live, giờ cập nhật gần nhất, nút **Tạm dừng / Tiếp tục** (`aria-pressed`), nút **Làm mới** thủ công, banner báo lỗi khi mất kết nối API.
- **4 Thẻ chỉ số KPI:** Tổng số Incidents, Đang hoạt động (`OPEN`), Critical & High, Medium & Low.
- **Thanh phân bố theo 3 chi nhánh (`siteBreakdown`):** Thanh ngang tỷ lệ cho `hq`, `serverfarm`, `dmz` và khối hiển thị trạng thái các lớp bảo mật đang bật.
- **Bộ lọc đa chiều & Tìm kiếm tức thời:** Ô tìm kiếm theo `#ID`, IP nguồn, mã SID, tên tấn công; 3 bộ lọc `Site`, `Severity`, `Status`; nút **Xóa bộ lọc**.
- **Bảng danh sách sự cố:** Hiển thị ID, Site, Loại tấn công (ánh xạ từ SID trong `utils.js`), IP nguồn, Mức độ (badge màu), Số Alert gom được (`alert_count`), Trạng thái (`OPEN`/`CLOSED`), mốc thời gian. Toàn bộ icon dùng inline SVG; giao diện responsive trên mobile `390x844`.

### Cấu trúc Database (`db/init.sql`, 5 bảng PostgreSQL 15)
1. `sensors`: `sensor_id (TEXT PK)`, `site`, `first_seen`, `last_seen`.
2. `raw_alerts`: `telemetry_id (UUID PK)`, `sensor_id (FK)`, `site`, `gid`, `sid`, `rev`, `signature`, `priority`, `protocol`, `src_ip (INET)`, `src_port`, `dst_ip (INET)`, `dst_port`, `raw_log`, `alert_timestamp`, `received_at`. Index: `(site, alert_timestamp)`, `(sid)`.
3. `incidents`: `id (BIGSERIAL PK)`, `site`, `sid`, `src_ip`, `severity`, `alert_count`, `first_alert_at`, `last_alert_at`, `status`, `created_at`. Partial Index: `idx_incidents_correlation ON incidents (site, sid, src_ip, status) WHERE status = 'open'`.
4. `notifications`: `id (BIGSERIAL PK)`, `incident_id (FK -> incidents.id)`, `channel`, `sent_at`, `status`.
5. `admin_users`: `id (BIGSERIAL PK)`, `username (UNIQUE)`, `password_hash`, `created_at`.

---

## 5. Cấu hình cốt lõi (Core Configs)

- **Snort (`sensor/snort.conf` & `sensor/local.rules`):**
  - Chạy lệnh: `snort -q -k none -c /etc/snort/snort.conf -i eth0 -A fast -l /var/log/snort`, đặt `HOME_NET any`, `EXTERNAL_NET any`, `checksum_mode: none`.
  - **3 luật phát hiện trong `sensor/local.rules`:**
    1. `SID 1000001` (`ICMP Flood Attack Detected`, mức `medium`): `alert icmp any any -> $HOME_NET any (itype:8; msg:"ICMP Flood Attack Detected"; threshold: type both, track by_src, count 10, seconds 5; sid:1000001; rev:2;)`
    2. `SID 1000002` (`TCP SYN Port Scan Detected`, mức `high`): `alert tcp any any -> $HOME_NET any (flags:S; msg:"TCP SYN Port Scan Detected"; threshold: type both, track by_src, count 20, seconds 5; sid:1000002; rev:2;)`
    3. `SID 1000003` (`SSH Brute Force Attempt`, mức `critical`): `alert tcp any any -> $HOME_NET 22 (flags:S; msg:"SSH Brute Force Attempt"; threshold: type both, track by_src, count 5, seconds 60; sid:1000003; rev:2;)`
- **Kịch bản tấn công mẫu (`attacker/demo_traffic.sh`):**
  - HQ: `nmap -sS -p 1-100 victim-hq`
  - Server Farm: `ping -f -c 200 victim-serverfarm`
  - DMZ: `timeout 60 hydra -l demo -P /usr/share/wordlists/rockyou.txt ssh://victim-dmz -t 4`
- **Bảo mật & Môi trường (`.env.example`, `docker-compose.yml`, `dashboard/nginx.conf`):**
  - `INGEST_API_KEY`, `ALLOW_TELEMETRY_TRUNCATE=false`, `DASHBOARD_ORIGIN=http://localhost:5173,http://127.0.0.1:5173`, `POSTGRES_PASSWORD`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.
  - `nginx.conf`: tắt `server_tokens off`, cấu hình `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, và `Content-Security-Policy` chỉ cho `connect-src 'self' http://localhost:8000 http://127.0.0.1:8000`.
- **Log Forwarder:** Không có file cấu hình Fluent Bit; vai trò forwarder do `agent/agent.py` đảm nhiệm hoàn toàn bằng biến môi trường (`INGESTION_URL`, `SENSOR_ID`, `SENSOR_SITE`, `ALERT_FILE`, `INGEST_API_KEY`).

---

## 6. Trạng thái hiện tại & Vấn đề tồn đọng

### Đã hoàn thiện & Đã kiểm chứng thực tế
- **Hạ tầng:** `13/13` container chạy ổn định (`soc-postgres healthy`, `/health` trả `"database":"ok"`, `http://localhost:5173` trả `200 OK`).
- **Pipeline & Tương quan (kiểm chứng gần nhất ngày 03/12/2026):** `68/68` bản ghi `raw_alerts` không trùng lặp (100%); chạy 2 đợt SYN scan cách nhau 4s vào `victim-hq` gộp đúng thành 1 incident `alert_count = 2` và tự đóng sau 10s; gửi Telegram thật đạt `sent` (không gửi lặp ở mức `medium`, thời gian kích hoạt luồng nền `< 1 ms`).
- **Bảo mật 4 lớp:** Đã xác thực `DELETE` trả `403`, thiếu/sai `X-API-Key` trả `401`, IP sai trả `422`, cô lập `attacker` khỏi `net-central`, và 4 HTTP security headers tại Nginx.
- **Kiểm thử tự động:** `90/90` test PASS (`agent/test_agent.py`: 12, `central/test_db.py`: 9, `central/test_correlation.py`: 16, `central/test_notifier.py`: 19, `dashboard/run_tests.js`: 18, `vitest run`: 16). Không còn `TODO`/`FIXME` trong mã nguồn.

### Vấn đề tồn đọng & Giới hạn đã ghi nhận
1. **Không lưu vị trí đọc log qua restart (`agent/agent.py`):** Agent mở file alert bằng `f.seek(0, os.SEEK_END)`, nên cảnh báo ghi trong lúc container agent tắt sẽ bị bỏ qua khi khởi động lại.
2. **Độ phủ tập luật Snort (`sensor/local.rules`):** Hiện mới có 3 luật lõi (`1000001` đến `1000003`) phục vụ 3 kịch bản demo, chưa mở rộng sang Web Attack (SQLi/XSS) hay 10-15 luật như định hướng ban đầu.
3. **Chưa gắn màn hình đăng nhập RBAC:** Bảng `admin_users` đã tạo trong `db/init.sql` nhưng chưa có API đăng nhập và UI xác thực trên Dashboard.
4. **Cảnh báo nhỏ khi chạy lại `hydra`:** Container `attacker` tạo file `./hydra.restore` sau mỗi lần chạy; khi demo lại cần thêm cờ `-I` (`hydra -I ...`) để tránh khựng 10 giây.
5. **Thư mục gốc còn 6 script nháp vẽ sơ đồ (`test_*.py`):** Không ảnh hưởng runtime nhưng nên dọn trước khi đóng gói phát hành lâu dài.

### Các lệnh chạy dự án
```powershell
# 1. Khởi chạy toàn bộ 13 container
docker compose up -d
docker compose ps

# 2. Chạy kịch bản tấn công demo 3 chi nhánh
docker exec attacker /root/demo_traffic.sh
# Hoặc chạy từng đợt ngắn (demo trên lớp):
docker exec attacker bash -c "nmap -sS -p 1-100 victim-hq; sleep 4; nmap -sS -p 1-100 victim-hq"
docker exec attacker ping -f -c 200 victim-serverfarm
docker exec attacker timeout 10 hydra -I -l demo -P /usr/share/wordlists/rockyou.txt ssh://victim-dmz -t 4

# 3. Chạy kiểm thử (Backend, Agent, Frontend)
python agent/test_agent.py
docker exec soc-central python test_db.py
python central/test_correlation.py
python central/test_notifier.py
node dashboard/run_tests.js
cd dashboard && npm test
```

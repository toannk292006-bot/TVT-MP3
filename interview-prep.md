# TVT MP3 — Tài liệu chuẩn bị thuyết trình & vấn đáp

> Tài liệu tổng hợp kiến thức cơ bản và thiết kế của dự án, dùng để ôn trước buổi
> thuyết trình / phỏng vấn với nhà tuyển dụng. Mọi thông tin trong file này đều
> khớp với code thực tế của dự án (đã đối chiếu từng file).

---

## MỤC LỤC

1. [Giới thiệu dự án trong 30 giây](#1-giới-thiệu-dự-án-trong-30-giây)
2. [Kiến trúc tổng thể](#2-kiến-trúc-tổng-thể)
3. [Tech stack & lý do chọn](#3-tech-stack--lý-do-chọn)
4. [Thiết kế database](#4-thiết-kế-database)
5. [Thiết kế API](#5-thiết-kế-api)
6. [Các luồng chính đi sâu](#6-các-luồng-chính-đi-sâu)
7. [Bảo mật](#7-bảo-mật)
8. [Từ điển kiến thức cơ bản](#8-từ-điển-kiến-thức-cơ-bản)
9. [Câu hỏi vấn đáp thường gặp + gợi ý trả lời](#9-câu-hỏi-vấn-đáp-thường-gặp--gợi-ý-trả-lời)
10. [Điểm mạnh cần nhấn + hạn chế đã biết](#10-điểm-mạnh-cần-nhấn--hạn-chế-đã-biết)
11. [Checklist ngày thuyết trình](#11-checklist-ngày-thuyết-trình)

---

## 1. Giới thiệu dự án trong 30 giây

> TVT MP3 là web app **nghe nhạc MP3 trực tuyến** — một bản "SoundCloud thu nhỏ".
> Người dùng chưa đăng nhập có thể nghe nhạc, khám phá theo thể loại, xem bảng
> xếp hạng theo tuần/tháng. Người dùng đăng nhập có thêm quyền **upload bài hát
> của mình** (file MP3 + ảnh bìa + thể loại), yêu thích bài hát, xem lịch sử nghe
> và thống kê cá nhân.
>
> Kiến trúc: **React 19 + Vite** (frontend) gọi **REST API** tới **Spring Boot 4.1
> (Java 21)** (backend). Metadata lưu trong **MySQL 8**, file nhạc lưu trên ổ đĩa
> server và được stream về trình duyệt qua endpoint hỗ trợ **HTTP Range** (tua bài
> không cần tải cả file). Xác thực bằng **JWT** + Spring Security, mật khẩu mã hóa
> **BCrypt**.

Con số thực tế:
- 6 bảng database, ~22 endpoint REST
- Backend: 8 controller, 8 service, 6 entity, 6 repository
- Frontend: 9 trang, 1 layout chung (Sidebar + RightPanel + MusicPlayer)
- Một người full-stack code cả 2 phía (backend được xem là "bản mẫu" chuẩn hóa
  nhất của dự án)

---

## 2. Kiến trúc tổng thể

```
┌───────────────────────────────┐
│  FRONTEND — React 19 + Vite   │
│  (chạy ở localhost:5173)      │
│                               │
│  Page → Hook → Service → API  │
│  (axios + interceptor)        │
└───────────────┬───────────────┘
                │ REST JSON qua HTTP (CORS cho phép origin 5173)
                ↓
┌───────────────────────────────┐
│  BACKEND — Spring Boot 4.1    │
│  (Java 21, chạy ở :8080)      │
│                               │
│  Filter chain:                │
│   CorsFilter → JwtAuthFilter  │
│   → authorizeHttpRequests     │
│                               │
│  Controller → Service →       │
│  Repository                   │
└───────┬───────────────┬───────┘
        ↓               ↓
┌──────────────┐  ┌──────────────────┐
│  MySQL 8     │  │  uploads/        │
│  (metadata)  │  │  (file MP3/ảnh)  │
└──────────────┘  └──────────────────┘
```

### 2.1 Backend — kiến trúc 3 tầng

| Tầng | Gói | Trách nhiệm |
|---|---|---|
| Controller | `controller/` | Nhận HTTP request, validate param, trả status code — **không chứa logic** |
| Service | `service/` | Toàn bộ business logic, transaction, phân quyền nghiệp vụ — **không đụng SQL** |
| Repository | `repository/` | Mọi truy vấn SQL (JPQL/native/derived query) |
| DTO | `dto/` | Shape dữ liệu trả về client — **không bao giờ trả entity** (chống lộ password, giảm payload) |
| Exception | `exception/` | `GlobalExceptionHandler` — nơi DUY NHẤT chuyển exception → JSON lỗi |
| Security | `security/` | JWT filter, JWT service, entry point/access denied handler |

Quy tắc xuyên suốt (ghi rõ trong comment code):
- Service ném exception, **không try-catch** — lỗi để `GlobalExceptionHandler` xử lý tập trung.
- Controller/Servicé chỉ nói chuyện qua DTO.
- Lỗi nghiệp vụ dùng exception tự viết (`BadRequestException`, `ResourceNotFoundException`, `UnauthorizedException`).

### 2.2 Frontend — kiến trúc 4 lớp

```
Page/Component → Hook (useSongs/useGenres/useHistory) → Service (songService) → API (axios)
```

| Lớp | Thư mục | Trách nhiệm |
|---|---|---|
| Page | `pages/` | Render UI, nhận data + loading + error từ hook |
| Hook | `hooks/` | Pattern chung `{ data, loading, error, refetch }` |
| Service | `services/` | Business logic phía FE (ghép dữ liệu, lọc, sắp xếp) |
| API | `api/` | Nơi DUY NHẤT biết shape của backend; `client.js` là 1 axios instance dùng chung |

Quản lý state: **React Context (AuthContext) + useState đặt ở App** — cố ý **không dùng Redux** vì app nhỏ, Context đủ (đây là quyết định được khen trong review của tech lead).

---

## 3. Tech stack & lý do chọn

### 3.1 Backend

| Công cụ | Vai trò | Lý do chọn |
|---|---|---|
| Java 21 (LTS) | Ngôn ngữ | Bản LTS ổn định, virtual thread, pattern matching |
| Spring Boot 4.1.0 | Framework | Tự cấu hình (auto-configuration), khởi tạo nhanh, ecosystem lớn |
| Spring Web MVC | REST API | Controller + xử lý HTTP chuẩn |
| Spring Data JPA | ORM | Bớt boilerplate SQL, derived query từ tên method, `@Query` JPQL cho query phức tạp |
| Spring Security | Xác thực | Chuỗi filter chuẩn, tích hợp JWT custom |
| jjwt 0.12.3 | JWT | Thư viện phổ biến, API gọn (generate/verify) |
| MySQL 8 | Database | Dữ liệu có quan hệ rõ ràng → SQL là lựa chọn đúng (không dùng MongoDB) |
| Lombok | Code gen | Bỏ getter/setter thủ công |
| Validation | Validate input | `@Valid`, `@Min`, `@Max` ngay tầng controller |
| DevTools | Hot reload | Tự restart server khi code đổi |

### 3.2 Frontend

| Công cụ | Vai trò | Lý do chọn |
|---|---|---|
| React 19 | UI | Component-based, cộng đồng lớn |
| Vite 8 | Build tool | Dev server + HMR cực nhanh |
| React Router 7 | Điều hướng | URL thật, back/forward hoạt động, share link được |
| Axios | HTTP client | Interceptor request/response, tự parse JSON |
| Tailwind CSS 4 | Style | Utility-first, không cần file CSS riêng |
| lucide-react | Icon | Bộ icon nhất quán |

### 3.3 Quyết định kiến trúc đáng nói

- **Monolith, không microservices** — dự án cá nhân, chia nhỏ service chỉ thêm chi phí vận hành.
- **File nhạc lưu ổ đĩa, không lưu BLOB vào MySQL** — MySQL tối ưu cho dữ liệu quan hệ; lưu blob làm DB phình to, backup chậm. DB chỉ lưu *đường dẫn* tới file.
- **Stream bằng MP3 tĩnh + HTTP Range** — không dùng HLS/DASH (overkill cho dự án nhỏ), không cần WebSocket.
- **API contract viết trước khi code** (xem `.doc/PROJECT_EXECUTION_PLAYBOOK.md`).

---

## 4. Thiết kế database

### 4.1 Sơ đồ quan hệ (6 bảng)

```
users ──1───n──► songs ──1───n──► song_genres ◄──n───1── genres
  │                │
  ├─n──► favorite_songs (user_id, song_id — khóa ghép)
  └─n──► play_history   (user_id, song_id)
```

| Bảng | Vai trò | Điểm thiết kế |
|---|---|---|
| `users` | Tài khoản | `email` UNIQUE, `password` = chuỗi BCrypt |
| `genres` | Thể loại | `name` UNIQUE |
| `songs` | Bài hát | FK `user_id` → users; lưu `file_url`/`img_url` là **đường dẫn nội bộ** trên ổ cứng |
| `song_genres` | N-N bài ↔ thể loại | PK ghép `(song_id, genre_id)`, 2 FK CASCADE |
| `favorite_songs` | Yêu thích | PK ghép `(song_id, user_id)`, CASCADE — tự chặn trùng |
| `play_history` | Lịch sử nghe | PK `history_id`, mỗi lần nghe thêm 1 dòng (giữ lịch sử đầy đủ) |

### 4.2 Các quyết định thiết kế quan trọng (nhà tuyển dụng hay hỏi)

**1. `ON DELETE CASCADE` ở mọi FK** — xóa bài hát thì `song_genres`, `favorite_songs`,
`play_history` tự dọn, không cần service xóa tay từng bảng con.

**2. Không có cột `play_count` trên bảng `songs`** — lượt nghe được **tính động** từ
`play_history` bằng `COUNT` + `GROUP BY`. Lý do: cần thống kê theo cửa sổ thời gian
(tuần/tháng/tất cả) cho trang Charts; nếu chỉ có cột đếm tổng thì không làm được
"top bài của tuần".

**3. `ddl-auto=validate`** — Hibernate **không tự tạo/sửa bảng**. Schema được quản lý
thủ công bằng file `database.md` (SQL chuẩn). Điều này cho kiểm soát tuyệt đối schema
(thay vì Hibernate tự sinh kiểu dữ liệu bất ngờ) — đánh đổi: đổi schema phải viết
migration tay.

**4. Khóa ghép dùng `@EmbeddedId` + `@MapsId`** (JPA) — entity `FavoriteSong` không
tự set id thủ công; Hibernate tự lấy `user_id`/`song_id` từ 2 quan hệ `@ManyToOne`
để điền khóa ghép. Pattern tương tự cho `SongGenre`.

**5. `@PrePersist` điền `created_at`/`played_at`** — tránh NULL rơi vào cột NOT NULL.

---

## 5. Thiết kế API

### 5.1 Quy ước

- Base path `/api/v1/<resource>`, danh từ số nhiều (`/songs`, `/genres`).
- **HTTP status code đúng ngữ nghĩa**: 200/201 thành công, 400 sai dữ liệu, 401 chưa
  đăng nhập, 403 không có quyền, 404 không tồn tại, 409 trùng/vi phạm DB, 413 file
  quá lớn, 500 lỗi server.
- **Body lỗi đồng nhất toàn app**: `{ "code": "NOT_FOUND", "message": "..." }` — do
  `GlobalExceptionHandler` (lỗi từ controller) và `CustomAuthenticationEntryPoint`/
  `CustomAccessDeniedHandler` (lỗi từ chuỗi filter) cùng dùng chung `ErrorResponse`.
- **Phân trang đồng nhất**: `{ data: [...], total, page, size }` (`PageResponse`) —
  `page` đếm từ **1** cho dễ hiểu phía FE, backend tự trừ 1 vì JPA đếm từ 0.
- Đăng nhập gửi token trong header `Authorization: Bearer <token>`.

### 5.2 Toàn bộ endpoint

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Đăng ký — trả sẵn token (đăng ký xong là đăng nhập luôn) |
| POST | `/api/v1/auth/login` | Public | Đăng nhập — trả `{ user, token }` |
| GET | `/api/v1/auth/me` | Token | Xem hồ sơ bản thân |
| PUT | `/api/v1/auth/me` | Token | Sửa fullName/birth (không đổi email/password) |
| GET | `/api/v1/songs` | Public | Danh sách, filter `genre`, sort `latest`/`popular`, phân trang |
| GET | `/api/v1/songs/search?q=` | Public | Tìm theo tiêu đề HOẶC tên người upload |
| GET | `/api/v1/songs/charts?type=weekly\|monthly\|alltime` | Public | Toàn bộ bài kèm `rank` theo lượt nghe |
| GET | `/api/v1/songs/{id}` | Public | Chi tiết 1 bài |
| GET | `/api/v1/songs/{id}/stream` | Public | **Phát nhạc** — hỗ trợ HTTP Range |
| GET | `/api/v1/songs/{id}/cover` | Public | Ảnh bìa |
| POST | `/api/v1/songs` | Token | Upload (multipart: `title`, `file`, `cover?`, `duration?`, `genreIds?`) |
| DELETE | `/api/v1/songs/{id}` | Token + chủ bài | Xóa bài — người khác xóa → 403 |
| GET | `/api/v1/genres` | Public | Danh sách thể loại |
| GET | `/api/v1/me/songs` | Token | Bài hát của tôi |
| GET | `/api/v1/me/stats` | Token | Thống kê cá nhân (4 chỉ số) |
| GET | `/api/v1/favorites` | Token | Danh sách yêu thích (phân trang) |
| POST | `/api/v1/favorites` | Token | Thêm yêu thích (trùng → 400) |
| DELETE | `/api/v1/favorites/{songId}` | Token | Bỏ yêu thích |
| GET | `/api/v1/history` | Token | Lịch sử nghe, mới nhất trước |
| POST | `/api/v1/history` | Token | Ghi nhận vừa nghe 1 bài |

### 5.3 Tại sao stream/cover lại PUBLIC?

Thẻ `<audio>`/`<img>` của trình duyệt **không gửi được header `Authorization`**.
Nếu bắt đăng nhập, người dùng đã login cũng không phát được nhạc. Do đó
`GET /api/v1/songs/**` nằm trong danh sách `permitAll` — đây là trade-off có chủ ý
của mô hình "nghe miễn phí" (như SoundCloud). Nếu sau này muốn chặn thì phải đổi
cơ chế: token qua query param hoặc cookie.

---

## 6. Các luồng chính đi sâu

### 6.1 Đăng ký / Đăng nhập

```
POST /auth/register {email, password, fullName, birth}
  → AuthService.register()
      1. existsByEmail(email) → trùng thì 400 (email được trim + lowercase chuẩn hóa)
      2. passwordEncoder.encode(raw)   → lưu chuỗi BCrypt (~60 ký tự, có salt)
      3. save(user) → userId có giá trị (IDENTITY)
      4. jwtService.generateToken(userId) → trả { user, token }

POST /auth/login
  → tìm user theo email → passwordEncoder.matches(raw, hash)
  → sai email hoặc sai mật khẩu → CÙNG MỘT thông báo "Email hoặc mật khẩu không đúng"
    (không để kẻ tấn công dò ra email nào đã tồn tại)
```

**JWT trong dự án:**
- Cấu trúc 3 phần base64: `header.payload.signature` — ký **HS256** với secret ≥ 32 byte
  (đọc từ `app.jwt.secret`, production ghi đè bằng biến môi trường `JWT_SECRET`).
- Payload: `sub` = userId, `iat`, `exp` (hết hạn sau **7 ngày**).
- Server **không lưu token vào DB** — chỉ cần secret để verify chữ ký → stateless.

### 6.2 Một request đi qua đâu (đường đời của request)

```
Request ──► CorsFilter (chặn origin lạ, trả lời preflight OPTIONS tự động)
        ──► JwtAuthenticationFilter (OncePerRequestFilter)
             - đọc "Authorization: Bearer ..."
             - verify chữ ký + hạn dùng → gắn userId vào SecurityContext
             - token sai/hết hạn → coi như CHƯA đăng nhập, KHÔNG chặn tại đây
        ──► authorizeHttpRequests (endpoint này có cần đăng nhập không?)
             - permitAll → vào controller
             - cần token mà chưa có → CustomAuthenticationEntryPoint → 401 JSON
        ──► Controller → Service → Repository
```

**Chi tiết đáng nói (dễ bị hỏi):** JWT filter **không ném 401 ngay khi token hỏng** —
vì endpoint công khai vẫn phải hoạt động dù client gửi kèm token cũ. Filter chỉ "xác
định danh tính nếu có thể", việc chặn do tầng `authorizeHttpRequests` quyết định.

### 6.3 Upload bài hát

```
POST /api/v1/songs (multipart: title, file, cover?, duration?, genreIds?)
  → SongService.upload() [@Transactional]
      1. Kiểm tra title không rỗng
      2. LƯU FILE TRƯỚC: FileStorageService.store(audio, "songs", ALLOWED_AUDIO_TYPES)
         - chỉ chấp nhận content-type audio/mpeg, audio/mp3 (ảnh: jpeg/png/webp)
         - tên file = UUID + đuôi gốc → KHÔNG tin tên file của client (chống path traversal)
         - file nằm ở uploads/songs/<uuid>.mp3
      3. Lưu DB sau: songs.file_url = "songs/<uuid>.mp3" (đường dẫn NỘI BỘ)
         - duration do FRONTEND đo (Web Audio API) gửi lên, fallback 0
         - user = userRepository.getReferenceById(userId) — chỉ cần FK, không tốn query đọc cả User
      4. Lưu quan hệ song_genres (kiểm tra genre tồn tại → 404 thân thiện thay vì FK violation)
```

**Tại sao lưu file trước, DB sau?** Nếu lưu DB trước mà lưu file hỏng → DB có bản ghi
trỏ tới file không tồn tại. Làm ngược lại thì tệ nhất chỉ thừa 1 file mồ côi trên ổ đĩa.

**DB lưu đường dẫn nội bộ, vậy frontend lấy URL tuyệt đối ở đâu?** `SongDto.build()`
sinh URL động bằng `ServletUriComponentsBuilder.fromCurrentContextPath()`:
`http://localhost:8080/api/v1/songs/5/stream` — đổi domain deploy không phải sửa DB.

### 6.4 Stream nhạc + tua bài (HTTP Range)

```
GET /api/v1/songs/{id}/stream
  - Không có header Range → 200 full file + "Accept-Ranges: bytes"
  - Có Range: bytes=0-1023 → đọc đúng đoạn đó (skipNBytes + readNBytes)
                             → 206 Partial Content + "Content-Range: bytes 0-1023/..."
  - Range sai cú pháp/ngoài kích thước → 416 (không crash 500)
```

- Khi người dùng **tua bài**, trình duyệt tự gửi `Range: bytes=...` — server chỉ gửi
  đoạn cần nghe thay vì tải lại cả file. Không có phần này thì tua không hoạt động
  (Safari thậm chí không phát được MP3 nếu thiếu `Accept-Ranges`).
- File ≤ 20MB (giới hạn multipart) nên hiện tại đọc cả file vào `byte[]` — chấp nhận
  được. Production sẽ chuyển sang `ResourceRegion` để Spring stream dần không nạp cả
  file vào RAM.

### 6.5 Bảng xếp hạng (Charts)

```
GET /api/v1/songs/charts?type=weekly|monthly|alltime
  → lấy mốc thời gian (7 ngày / 30 ngày / không giới hạn)
  → 1 query GROUP BY play_history đếm lượt nghe mọi bài
  → sort trong Java (count giảm dần, tie-break songId)
  → trả toàn bộ bài kèm rank (frontend tự cắt)
```

### 6.6 Chống N+1 (điểm nhấn khi trả lời phỏng vấn)

Bài hát cần kèm `genres` (tên thể loại) và `playCount` (tổng lượt nghe) — 2 dữ liệu
này nằm ở 2 bảng khác. Nếu viết vòng lặp query từng bài → N+1 query (20 bài = 41
query). Giải pháp trong dự án: class **`SongEnricher`** — mọi list endpoint đi qua
đây và dùng **đúng 2 batch query** cho cả danh sách:

```sql
SELECT song_id, name FROM song_genres ... WHERE song_id IN (:songIds)   -- 1 query
SELECT song_id, COUNT(*) FROM play_history WHERE song_id IN (...) GROUP BY song_id -- 1 query
```

Kết quả gom vào `Map<songId, ...>` rồi ráp vào DTO. Service nào cần enrich
(Song/Favorite/History) đều dùng chung class này.

---

## 7. Bảo mật

| Chủ đề | Cách làm trong dự án |
|---|---|
| Mật khẩu | BCrypt: salt ngẫu nhiên mỗi user, cố ý chạy chậm chống brute-force. **Không dùng MD5/SHA thường** |
| Xác thực | JWT HS256, stateless — mỗi request tự mang token |
| Session | `SessionCreationPolicy.STATELESS` — server không giữ session |
| CSRF | Tắt có chủ ý: CSRF chỉ nguy hiểm khi dùng cookie-session; API dùng Bearer token trong header nên không bị tấn công kiểu này |
| CORS | Whitelist origin `http://localhost:5173` (không dùng `*`) |
| Path traversal | Tên file upload = UUID (bỏ tên client); khi đọc file, `normalize()` + kiểm tra path vẫn nằm trong `uploads/` |
| Upload | Whitelist content-type (chỉ mp3; jpeg/png/webp), giới hạn 20MB/file |
| Lộ lỗi | Lỗi 500 trả message chung chung cho client, log đầy đủ stacktrace phía server |
| Lộ dữ liệu | Entity không bao giờ trả trực tiếp — DTO loại bỏ password |
| Phân quyền | Xóa bài phải là người upload (so userId với chủ bài, sai → 403) |
| Login enumeration | Sai email hay sai password đều trả 1 thông báo chung |

---

## 8. Từ điển kiến thức cơ bản

Giải thích ngắn các khái niệm nhà tuyển dụng hay hỏi — **theo đúng cách dùng trong dự án**:

| Khái niệm | Giải thích ngắn |
|---|---|
| REST API | Giao tiếp client-server qua HTTP, mỗi endpoint = 1 tài nguyên (`/songs`), method HTTP thể hiện hành động (GET/POST/PUT/DELETE), dữ liệu JSON |
| Stateless | Server không lưu trạng thái đăng nhập giữa các request; mỗi request phải tự chứng minh danh tính (token) |
| JWT | Token 3 phần base64: header (thuật toán ký) + payload (userId, hạn dùng) + chữ ký (HMAC-SHA256 với secret). Server verify chữ ký, không cần tra DB |
| CORS | Chính sách trình duyệt: trang ở origin A không được gọi API origin B trừ khi server B cho phép. Server khai báo allowed origins; request OPTIONS (preflight) được trả lời tự động |
| Preflight | Request OPTIONS trình duyệt gửi trước request thật để hỏi "server có cho phép không" |
| BCrypt | Hàm băm mật khẩu có salt + chi phí (cost) — 2 user cùng mật khẩu ra 2 hash khác nhau |
| Salt | Chuỗi ngẫu nhiên gắn vào mật khẩu trước khi băm, chống tấn công bảng rainbow |
| Multipart/form-data | Định dạng body dùng để upload file + text field cùng lúc |
| HTTP Range | Header `Range: bytes=0-1023` yêu cầu chỉ 1 đoạn của file; server trả 206 Partial Content + Content-Range |
| N+1 problem | Với N bản ghi, lặp query quan hệ → N+1 câu SQL; khắc phục bằng batch query `IN (...)` + `GROUP BY` |
| `getReferenceById` vs `findById` | Reference chỉ tạo proxy giữ FK — dùng khi chỉ cần khóa ngoại; findById đọc cả bản ghi — dùng khi cần dữ liệu thật |
| `@MapsId` | Báo JPA lấy khóa ghép (embedded id) từ các quan hệ `@ManyToOne` — khỏi set id tay |
| `ddl-auto=validate` | Hibernate chỉ **kiểm tra** entity khớp schema có sẵn, không tự tạo/sửa bảng |
| Transaction (`@Transactional`) | Nhóm nhiều thao tác DB thành 1 đơn vị — lỗi giữa chừng thì rollback hết |
| Optimistic update | Cập nhật UI ngay lập tức (không chờ API), nếu API lỗi thì rollback lại — dự án dùng ở nút yêu thích (tym) |
| Debounce | Trì hoãn hành động cho tới khi người dùng ngừng gõ (tìm kiếm Discover: chờ 300ms) |
| Axios interceptor | Hàm chạy trước mỗi request (gắn token) / sau mỗi response (bắt 401) |
| Lazy loading (React) | Tách code theo route, chỉ tải khi cần (`React.lazy` + `Suspense`) — dự án **chưa dùng** (xem phần hạn chế) |
| HMR | Hot Module Replacement của Vite — sửa code thấy kết quả ngay không reload trang |

---

## 9. Câu hỏi vấn đáp thường gặp + gợi ý trả lời

### Nhóm kiến thức chung

**Q1. Tại sao dùng JWT mà không dùng session?**
> Session buộc server lưu trạng thái (bộ nhớ/DB) và cần sticky session khi scale
> nhiều máy. JWT stateless: token tự chứa danh tính, server chỉ cần secret để verify,
> mở rộng ngang dễ. Phù hợp API + SPA (trong dự án: React gọi API qua header
> `Authorization`).

**Q2. Token lưu ở đâu? Có an toàn không?**
> localStorage (key `token`), axios interceptor đọc và gắn vào mọi request. Trade-off:
> localStorage dễ bị đọc nếu dính XSS, nhưng tránh được CSRF (so với cookie). Với app
> học tập thì đây là lựa chọn chấp nhận được; production sẽ cân nhắc httpOnly cookie
> hoặc thêm refresh token + rotate.

**Q3. BCrypt khác MD5/SHA thế nào?**
> MD5/SHA là hàm băm nhanh, không có salt → bảng rainbow dò ra mật khẩu dễ. BCrypt
> tự gắn salt ngẫu nhiên mỗi lần băm và cố ý chậm (cost factor) → brute-force không
> hiệu quả.

**Q4. CORS là gì? Preflight là gì? Dự án cấu hình ở đâu?**
> CORS = cơ chế trình duyệt chặn gọi API khác origin (5173 → 8080). Server backend
> phải khai báo cho phép origin 5173 (ở `SecurityConfig.corsConfigurationSource` +
> `WebConfig`). Preflight là request OPTIONS trình duyệt gửi trước để hỏi quyền —
> Spring trả lời tự động.

**Q5. GET và POST khác gì? Khi nào dùng PUT/DELETE?**
> GET: đọc, không đổi dữ liệu, tham số trên URL, cache được. POST: tạo mới (register,
> upload, thêm favorite). PUT: cập nhật (sửa hồ sơ). DELETE: xóa. Dự án tuân thủ đúng
> ngữ nghĩa này.

**Q6. HTTP status 401 vs 403?**
> 401 = chưa đăng nhập (không có token / token hỏng). 403 = đã đăng nhập nhưng không
> có quyền (ví dụ: xóa bài hát của người khác).

### Nhóm backend

**Q7. Mô tả đường đi của 1 request có token.**
> CorsFilter → JwtAuthenticationFilter (đọc Bearer token, verify chữ ký bằng secret,
> gắn userId vào SecurityContext) → authorizeHttpRequests kiểm tra endpoint cần đăng
> nhập không → Controller → Service → Repository → DB. Lỗi 401/403 từ chuỗi filter do
> CustomAuthenticationEntryPoint/CustomAccessDeniedHandler trả JSON.

**Q8. Tại sao JWT filter không ném 401 ngay khi token hỏng?**
> Vì endpoint công khai (xem danh sách bài, stream) phải chạy được kể cả khi client
> gửi kèm token cũ. Filter chỉ "xác định danh tính nếu có thể", chặn hay không do
> tầng authorize quyết định.

**Q9. N+1 là gì? Em xử lý thế nào trong dự án?**
> (Trả lời theo mục 6.6 — nhấn mạnh SongEnricher, 2 batch query cho cả danh sách.)

**Q10. `getReferenceById` khác `findById`?**
> (Theo từ điển mục 8.) Dùng reference khi chỉ cần gắn khóa ngoại (upload bài, ghi
> history), findById khi cần đọc dữ liệu thật.

**Q11. Làm sao tua bài (seek) được? Server làm gì?**
> Trình duyệt gửi header `Range: bytes=<start>-`. Server parse, đọc đúng đoạn file
> (`skipNBytes` + `readNBytes`) và trả 206 Partial Content kèm `Content-Range` +
> `Accept-Ranges: bytes`. Không có Range → trả full file 200.

**Q12. Tại sao stream endpoint không cần đăng nhập?**
> Thẻ `<audio>`/`<img>` không gửi được header Authorization — chặn thì người đã login
> cũng không phát được. Mô hình "nghe miễn phí" chấp nhận stream công khai.

**Q13. Tại sao lưu file ra ổ đĩa mà không lưu blob vào MySQL?**
> MySQL tối ưu cho dữ liệu quan hệ, lưu blob làm DB phình to, backup chậm, tốn RAM.
> Ổ đĩa/object storage rẻ hơn và chuyên cho file. DB chỉ lưu đường dẫn — và
> `FileStorageService` là lớp DUY NHẤT đụng tới ổ cứng nên sau này chuyển S3 chỉ sửa
> đúng 1 class.

**Q14. Làm sao chống path traversal?**
> Tên file upload được thay bằng UUID (bỏ tên client). Khi đọc: `Path.normalize()` rồi
> kiểm tra path vẫn nằm trong thư mục `uploads/` — chuỗi `../` sẽ bị từ chối.

**Q15. `@Transactional` để làm gì? Khi nào rollback?**
> Gộp nhiều thao tác DB thành 1 giao dịch nguyên tử — exception chưa bắt giữa chừng
> sẽ rollback tất cả. Dự án dùng ở register, upload (file + songs + song_genres), xóa,
> thêm favorite, ghi history.

**Q16. ddl-auto=validate là gì? Tại sao không để update/create?**
> (Theo mục 4.2.3.) Validate = Hibernate kiểm tra schema có sẵn khớp entity, không tự
> đụng vào DB. Schema do mình kiểm soát bằng SQL thủ công — tránh Hibernate tự sinh
> kiểu dữ liệu bất ngờ.

**Q17. Lượt nghe đếm thế nào? Tại sao không để cột play_count?**
> (Theo mục 4.2.2.) Đếm động từ play_history — mỗi lần nghe frontend gọi POST
> /api/v1/history. Cần theo cửa sổ thời gian cho Charts nên phải giữ dữ liệu chi tiết.

**Q18. Xử lý lỗi tập trung thế nào?**
> `@RestControllerAdvice` GlobalExceptionHandler — mỗi exception có 1 handler trả đúng
> status + ErrorResponse `{code, message}`. Quy tắc: service chỉ ném, không try-catch.

### Nhóm frontend

**Q19. State quản lý thế nào? Tại sao không dùng Redux?**
> App nhỏ → React Context (AuthContext cho user/login/logout) + useState ở App
> (currentTrack). Redux thêm boilerplate không đáng. Nhận định này được xác nhận
> trong review của tech lead ("Không cần Redux — Context API đủ").

**Q20. Token gắn vào request như thế nào?**
> Axios request interceptor trong `client.js`: đọc token từ localStorage, gắn
> `Authorization: Bearer ...` cho MỌI request tự động. Response interceptor: gặp 401
> thì xóa token khỏi localStorage.

**Q21. Optimistic update là gì? Em dùng ở đâu?**
> (Theo từ điển mục 8.) Nút tym: UI đổi trạng thái ngay khi bấm, API lỗi thì rollback
> lại trạng thái cũ.

**Q22. Làm sao đo duration của bài hát khi upload?**
> Frontend dùng Web Audio API (`new Audio()` + `URL.createObjectURL`) đọc metadata
> trước khi gửi, kèm vào field `duration` của FormData. Backend fallback 0 nếu không
> đo được, MusicPlayer tự đo lại chính xác khi phát.

**Q23. Trang private bảo vệ thế nào? Chưa đăng nhập thì sao?**
> `RequireAuth` bọc route — nếu chưa đăng nhập thì KHÔNG redirect mà hiển thị màn
> hình mời đăng nhập (pattern "gated content": giữ URL, trải nghiệm mượt hơn).
> Đang check token lúc khởi động thì hiện spinner.

**Q24. Tại sao phải refactor sang React Router?**
> Ban đầu app điều hướng bằng useState → URL luôn là `/`, không back/forward, không
> share link. React Router cho URL thật `/favorites`, `/charts`, trình duyệt hoạt động
> đúng. (Xem `.doc/REACT_ROUTER_REFACTOR.md`.)

### Nhóm thiết kế / trade-off

**Q25. Nếu làm lại, em sẽ cải thiện gì?** ⭐ (câu hỏi gần như chắc chắn có)
> Xem danh sách ở mục 10 — chọn 3-4 điểm quan trọng nhất để trả lời: viết unit test
> cho AuthService, stream bằng ResourceRegion, chuyển file sang object storage (S3/R2)
> để không mất file khi deploy, thêm refresh token, rate limit cho stream.

**Q26. Nếu file nhạc 100MB thì sao?**
> Hiện tại giới hạn 20MB và đọc cả file vào RAM — chấp nhận được ở quy mô này. Với
> file lớn: (1) trả `ResourceRegion` để Spring stream dần từng chunk, (2) chuyển file
> sang S3/R2 + CDN, (3) nén đa chất lượng (128/320kbps).

**Q27. Nếu deploy FE (Vercel) và BE (Render) khác domain thì phải làm gì?**
> (1) Thêm domain production vào allowed origins của CORS, (2) đổi `baseURL` trong
> client.js thành URL production, (3) lưu ý Render free tier có ổ đĩa tạm — file
> upload mất khi restart → phải dùng persistent disk hoặc Cloudflare R2 (đã ghi rõ
> trong review của tech lead).

**Q28. Nếu user tăng lên 10.000 thì bottleneck ở đâu?**
> (1) `getCharts` đang load toàn bộ bài — cần đếm bằng SQL/paginate thay vì sort trong
> Java, (2) stream đọc cả file vào RAM — chuyển ResourceRegion, (3) stream không có
> rate limit — thêm Bucket4j, (4) bổ sung index cho play_history, (5) CDN cho file.

---

## 10. Điểm mạnh cần nhấn + hạn chế đã biết

### 10.1 Điểm mạnh (nói được khi thuyết trình)

1. **Chống N+1 bằng batch query tập trung** (`SongEnricher`) — áp dụng nhất quán cho
   mọi list endpoint.
2. **HTTP Range hoàn chỉnh** — 200/206/416 đúng chuẩn, tua bài chạy được cả Safari.
3. **Xử lý lỗi tập trung, nhất quán** — mọi lỗi (kể cả từ chuỗi Spring Security) đều
   ra cùng format `{code, message}` với status đúng ngữ nghĩa.
4. **Bảo mật có chủ ý, không phải "cho có"** — mỗi quyết định (tắt CSRF, stream
   public, message login chung chung, UUID filename, whitelist content-type) đều có
   comment giải thích lý do ngay trong code.
5. **Thiết kế để mở rộng** — FileStorageService là điểm trừu tượng duy nhất cho
   storage (chuyển S3 chỉ sửa 1 class); URL do backend sinh động theo request.
6. **API contract rõ ràng trước khi code** — phân trang thống nhất, DTO tách biệt
   entity, frontend có lớp normalize riêng.
7. **Frontend phân lớp sạch** — Page → Hook → Service → API; interceptor xử lý token
   tập trung; optimistic update cho thao tác nhanh.

### 10.2 Hạn chế đã biết (trung thực khi được hỏi — kèm hướng khắc phục)

| # | Hạn chế | Hướng khắc phục |
|---|---|---|
| 1 | **Chưa có unit test** (chỉ có test context load mặc định) | Viết test cho AuthService + stream trước tiên (đắt nhất nếu sai) |
| 2 | Stream đọc cả file vào `byte[]` | Trả `ResourceRegion` để stream dần, không nạp cả file |
| 3 | Không có refresh token; token 7 ngày lưu localStorage | Thêm refresh token + rotate; cân nhắc httpOnly cookie |
| 4 | Stream không có rate limit | Bucket4j hoặc đếm request/IP |
| 5 | File lưu ổ đĩa server — mất khi deploy/redeploy (ephemeral disk) | Cloudflare R2 (free 10GB) hoặc Render persistent disk |
| 6 | Frontend chưa lazy loading các trang | `React.lazy` + `Suspense` chia bundle theo route |
| 7 | `baseURL` hardcode `localhost:8080`, CORS chỉ cho phép origin dev | Đưa vào biến môi trường khi deploy |
| 8 | `getCharts` load toàn bộ bài + sort trong Java | Đếm bằng SQL + paginate khi dữ liệu lớn |
| 9 | Nút Queue/Shuffle/Repeat trong MusicPlayer mới là UI, chưa có logic | Implement queue (state trong App hoặc Context) |
| 10 | Route `/genres` khai báo trùng 2 lần trong App.jsx | Xóa dòng thừa |
| 11 | CORS được khai báo ở 2 nơi (SecurityConfig + WebConfig) | Gom về 1 chỗ duy nhất |

> 💡 **Cách trình bày khi phỏng vấn:** chủ động nói trước 2-3 hạn chế (test, stream
> RAM, storage) + hướng fix. Nhà tuyển dụng đánh giá cao sự trung thực và tư duy
> cải tiến hơn là dự án "hoàn hảo".

---

## 11. Checklist ngày thuyết trình

**Trước khi trình bày:**
- [ ] Chạy được app: backend (`./mvnw spring-boot:run`) + MySQL + frontend (`npm run dev`)
- [ ] Chuẩn bị 1 tài khoản đã có dữ liệu (vài bài upload, favorites, history) để demo
- [ ] Chuẩn bị 1 file MP3 nhỏ (< 20MB) + 1 ảnh để demo upload
- [ ] Đọc lại các phần: 6 (luồng chính), 9 (Q&A), 10.2 (hạn chế)

**Kịch bản demo (5-7 phút):**
1. Trang Discover (public) — lướt, lọc genre, search
2. Bấm phát 1 bài — khoe tua bài (Range hoạt động)
3. Charts — đổi tab Tuần/Tháng
4. Đăng ký tài khoản mới → upload bài (kèm cover + genre)
5. Thêm yêu thích (tym), xem Favorites / Recently Played / Profile (stats)
6. (Tùy) xóa bài vừa upload

**Khi bị hỏi về code:** mở sẵn 4 file "tủ":
- `SecurityConfig.java` — luồng bảo mật + permitAll
- `SongController.java` (`stream`) — Range/206
- `SongService.java` (`upload`) — thứ tự lưu file trước DB sau
- `SongEnricher.java` — chống N+1

**Nguyên tắc trả lời:** luôn gắn khái niệm với chỗ cụ thể trong dự án ("em dùng X ở
file Y vì lý do Z") — câu trả lời có thực tế luôn thuyết phục hơn lý thuyết suông.

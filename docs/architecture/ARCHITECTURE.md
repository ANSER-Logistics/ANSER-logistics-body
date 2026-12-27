# ANSER Web v2 — Kiến trúc & Luồng hoạt động

Tài liệu này giải thích cấu trúc project, vai trò từng file, và các luồng dữ liệu chính
(đăng ký, đăng nhập, truy cập dashboard). Viết cho người mới join hoặc AI agent đọc để
nắm nhanh hiện trạng code mà không cần đọc lại toàn bộ lịch sử commit.

## 1. Tổng quan

**1 project Next.js duy nhất** (`frontend/`) — vừa là UI vừa là backend:

- UI: các trang trong `src/app/` (App Router).
- Backend: **Route Handlers** (`src/app/api/**/route.ts`) — chạy trên Node.js runtime,
  cùng process với UI, cùng origin (`http://localhost:3000`).
- Không còn CORS, không còn `credentials: "include"` — frontend gọi thẳng `fetch("/api/...")`.
- Xác thực dùng JWT lưu trong cookie `httpOnly` (không phải token trả về JS đọc được).
- Dữ liệu (users, sản phẩm, giao dịch kho, quy tắc tự động hoá) lưu trong **Neon Postgres**,
  truy vấn qua **Drizzle ORM** (`drizzle-orm/neon-serverless`, driver Pool qua WebSocket —
  cần thiết vì driver HTTP nhẹ hơn `neon-http` không hỗ trợ `db.transaction()`, mà việc
  nhập/xuất kho cần transaction để đồng bộ số dòng giao dịch với tồn kho sản phẩm).
- Thiết kế UI (màu tối, quả cầu neon, layout auth 2 cột, dashboard sidebar/topbar/KPI)
  lấy cảm hứng từ 2 app Flask cũ `ANSER_gateway` và `ANSER_san-xuat`, nhưng code là viết
  mới hoàn toàn, không copy/gọi vào code của 2 app đó.
- **Đa kho (multi-warehouse)**: mỗi sản phẩm thuộc đúng 1 kho (`products.warehouseId`).
  Bộ chọn kho multi-select chỉ có ở trang Quản lý kho (state cục bộ, không cookie/Context
  toàn cục) — các trang khác luôn xem gộp toàn bộ kho. Xem mục 4.1.
- **Tự động hoá qua n8n**: 3 workflow (cảnh báo tồn kho thấp, báo cáo doanh số định kỳ, chào
  mừng khách hàng mới) adapt từ ANSER Flask, chạy trong container n8n riêng, gọi vào các
  Route Handler `/api/n8n/internal/*`. Rule đã liên kết Workflow ID thật thì nút Chạy/Dừng/Lịch
  sử ở trang Tự động hoá gọi thẳng n8n Public API (activate/deactivate/executions) — không chỉ
  đổi cờ trong DB của app. Xem mục 4.2.
- **Nhân sự & phân quyền**: hồ sơ nhân viên (`employees`) tách riêng khỏi tài khoản đăng nhập
  (`users`, có `role`: staff/admin). Trang `/dashboard/staff` (chỉ admin) quản lý cả
  hai. `src/proxy.ts` chặn `/dashboard/**` chưa đăng nhập; mọi route `/api/**` trừ vài route
  công khai hoặc dùng token riêng đòi `requireSessionUser()`/`requireAdminUser()`. Xem mục 4.3.
- **AI (Brain)**: dịch vụ Python riêng (repo `PCBoiz/ANSER_AI`), gọi qua HTTP từ
  `src/server/brain.ts`. Các route `/api/ai/*` gồm chat, kho tri thức, đọc hoá đơn cước, kiểm sổ
  kho, soi công nợ, so hai kỳ xuất tồn, đối chiếu thuế GTGT và báo cáo lãi lỗ. Brain không nối
  thẳng vào Postgres: Body lấy dữ liệu, đưa sang đúng phần cần (`brainReport.ts`), và mọi con
  số tiền do code tính, không do model. Xem `STACK_DECISIONS.md`.
- **Nhập từ MISA**: `POST /api/import` đọc ba bản xuất danh mục (hàng hoá, khách hàng, nhà
  cung cấp) bằng `src/server/import/`, chạy được cả khi Brain tắt. Hai bước: xem trước kế
  hoạch, rồi xác nhận mới ghi. Phản hồi xem trước có `dauXemTruoc`; gửi lại khi xác nhận.
  Nếu kế hoạch thay đổi, API trả 409 và yêu cầu xem trước lại. Lập kế hoạch, tạo danh mục
  và ghi sổ trong transaction SERIALIZABLE. Ô số sai được báo lỗi theo dòng và bỏ qua khi ghi.

> **Lịch sử**: project này *từng* tách thành 2 (`frontend` Next.js + `backend` Express),
> giao tiếp qua REST API chéo-origin. Đã gộp lại thành 1 Next.js fullstack để đơn giản hóa
> deploy và bỏ hoàn toàn phần phức tạp CORS/cookie chéo-origin. `backend/` đã bị xoá khỏi
> repo (còn trong lịch sử git nếu cần tham khảo).

> **Deploy**: mọi dữ liệu nằm trong Neon Postgres, không giữ gì trong RAM của process, nên
> chạy serverless (Vercel) hay 1 process bền (`next start`) đều được. Cần `DATABASE_URL`
> và `JWT_SECRET`; `ENABLE_STARTUP_SEED` chỉ bật ở máy dev (xem mục 4.3).

## 2. Cấu trúc thư mục đầy đủ

```
ANSER-logistics/
├── AGENTS.md, CLAUDE.md           # hướng dẫn cho AI agent
├── docs/                          # toàn bộ tài liệu
└── frontend/
    ├── .env.example               # mẫu biến môi trường (bản thật là .env.local, không commit)
    ├── drizzle.config.ts, vitest.config.mts, next.config.ts, ...
    ├── docker-compose.yml         # n8n + MailHog chạy local
    ├── n8n-workflows/             # 5 workflow JSON import được + README
    ├── scripts/
    ├── test/                      # test, phản chiếu src/ (xem AGENTS.md); test/db.ts = PGlite
    └── src/
        ├── instrumentation.ts     # chạy lúc server khởi động, chỉ seed khi ENABLE_STARTUP_SEED=true
        ├── app/
        │   ├── layout.tsx, globals.css
        │   ├── page.tsx, login/                # landing, đăng nhập (đăng ký công khai đã bỏ)
        │   ├── dashboard/                      # layout + 12 trang (xem mục 5)
        │   └── api/**/route.ts                 # Route Handlers, chỉ lo HTTP (xem mục 4)
        ├── server/
        │   ├── auth.ts, session.ts             # JWT, cookie, getSessionUser, requireAdmin
        │   ├── db/                             # schema.ts, client.ts, migrations/ (sinh tự động)
        │   ├── store/*.ts                      # luật nghiệp vụ + SQL, không import kiểu HTTP
        │   ├── import/                         # nhập Excel MISA (doc-excel.ts đọc, ap-dung.ts lập kế hoạch/ghi)
        │   ├── brain.ts, brainReport.ts, uploadGuard.ts   # gọi Brain AI
        │   ├── n8n.ts, n8nApi.ts               # webhook và REST của n8n
        │   └── reports.ts     # Tổng quan cộng lượng nhập, xuất theo phần nghìn cho từng ngày và cả tuần. Tiền nhập làm tròn từng phiếu đến đồng trong tongQuan.ts.
        └── components/                         # AmbientOrbs, AuthShell, FloatingInput, dashboard/*
```

## 3. File cấu hình gốc

| File | Vai trò |
|---|---|
| `package.json` | Script `dev`/`build`/`start`/`lint`/`format`/`test`/`test:coverage`/`db:generate`/`db:migrate`. Deps chính: `next`, `react`, `drizzle-orm`, `@neondatabase/serverless`, `bcryptjs`, `jsonwebtoken`, `exceljs`. |
| `next.config.ts` | Cấu hình Next.js — hiện **để trống**, chưa custom gì. |
| `postcss.config.mjs` | Khai báo plugin `@tailwindcss/postcss` (cách Tailwind v4 hook vào build CSS). |
| `eslint.config.mjs` | Flat config ESLint, kế thừa preset `eslint-config-next` (core-web-vitals + typescript). |
| `.env.local` / `.env.example` | Copy `.env.example` thành `.env.local`. Bắt buộc: `DATABASE_URL`, `JWT_SECRET`. Tuỳ chọn: `ENABLE_STARTUP_SEED`, `BRAIN_*`, `N8N_*`. Không còn `NEXT_PUBLIC_API_URL` (cùng origin). |
| `tsconfig.json` | Alias `@/*` → `./src/*`. |

> **Breaking change cần biết**: bản Next.js này (16.2.12) đã **đổi tên `middleware.ts`
> thành `proxy.ts`** (hàm export cũng đổi từ `middleware` thành `proxy`) — xem
> `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`.
> `src/proxy.ts` đã dùng convention này để chặn `/dashboard/**` chưa đăng nhập (mục 6.3).

## 4. Backend — Route Handlers & server

### 4.1 Đa kho (multi-warehouse)

- Mỗi sản phẩm thuộc đúng 1 kho (`products.warehouseId`, FK → `warehouses`, `NOT NULL`).
  Kho 1/Kho 2 có SKU độc lập hoàn toàn — không phải 1 danh mục chung chia tồn kho.
  `inventoryTransactions`/`salesInvoices`/`salesInvoiceItems` **không có cột kho riêng** —
  suy ra qua `productId → products.warehouseId`.
- **Lọc theo kho là tính năng riêng của trang Quản lý kho (`/dashboard/inventory`) —
  không phải khái niệm toàn cục.** Không có cookie/Context nào chia sẻ "kho đang chọn"
  giữa các trang. `dashboard/inventory/page.tsx` tự quản lý state `selectedWarehouseIds`
  cục bộ (React state, mặc định = toàn bộ kho ngay khi fetch xong `/api/warehouses`), tự
  render `<WarehouseSwitcher>` (component thuần props: `warehouses`, `selectedIds`,
  `onChange`, `onWarehouseCreated` — không dùng Context), và tự truyền
  `?warehouseIds=id1,id2` (query param tường minh) khi gọi `/api/products` và
  `/api/inventory/transactions`.
- **Mọi trang khác** (Sản phẩm, Bán hàng, Tự động hoá, Báo cáo, Dashboard) **luôn xem gộp
  toàn bộ kho**, không có bộ lọc kho nào cả — `Topbar` không còn nút chọn kho. Các Route
  Handler dùng chung (`/api/products`, `/api/inventory/transactions` GET) chỉ lọc theo kho
  khi có `?warehouseIds=` tường minh trong URL; không có thì trả về tất cả (không đọc
  cookie nào). `/api/sales/invoices`, `/api/automation/rules`, `/api/automation/alerts`,
  `getReportSummary()` **không nhận tham số lọc kho nữa** — luôn tính trên mọi kho hiện có
  (`getReportSummary()` tự gọi `listWarehouses()` bên trong để lấy toàn bộ ID).
- Ràng buộc nghiệp vụ: 1 hoá đơn/phiếu kho không được chứa sản phẩm từ 2 kho khác nhau
  (`CrossWarehouseError` trong `server/store/sales.ts#createInvoice`) — vì sản phẩm chọn ở
  form đã tự quyết định kho, không có field "Kho" riêng trên form Nhập/Xuất kho hay Bán hàng.
  Trang Bán hàng hiện tên kho ngay trong dropdown chọn sản phẩm để tránh nhầm lẫn khi 2 kho
  hiện gộp chung 1 danh sách.
- Backfill lịch sử: `products.warehouseId` được thêm **nullable trước, backfill vào "Kho 1"
  qua `ensureDefaultWarehouseAndBackfill()` (gọi mỗi lần server khởi động, idempotent), rồi
  mới `ALTER COLUMN ... SET NOT NULL`** ở migration sau — vì bảng `products` đã có dữ liệu
  thật lúc thêm cột này.

**Điều chỉnh sau rà soát lần 4**

- company_settings được tạo dưới khoá bảng trong transaction. Nếu DB có nhiều dòng cũ, dùng dòng cập nhật gần nhất theo updatedAt (tie-break id). Chỉ hỗ trợ VND vì các chứng từ lưu tiền đồng; cấu hình USD cũ được chuẩn hoá về VND.
- Danh sách hoá đơn gần đây và lịch sử lọc kho dùng kho trên hoá đơn. Hoá đơn trước migration 0012 mới fallback sang kho hiện hành của sản phẩm.
- Bộ lọc lịch sử huỷ request cũ khi thay đổi điều kiện. Phản hồi đến muộn không ghi đè dữ liệu của bộ lọc mới.

### 4.2 Tự động hoá & n8n

Adapt từ `d:\ASDEMO\ANSER\workflow_templates\` (app Flask ANSER bán lẻ) — không copy nguyên
JSON vì workflow gốc gọi API nội bộ đặc thù Flask và phụ thuộc tính năng ANSER chưa có ở đây
(subscription, Discord, IoT POS, OCR hoá đơn). Chỉ mang sang **3 workflow khớp tính năng có sẵn**:

| Workflow | Trigger | Gọi vào Next.js |
|---|---|---|
| Cảnh báo tồn kho thấp | Lịch, mỗi 6 giờ | `GET /api/n8n/internal/warehouses` → lặp từng kho → `GET /api/n8n/internal/low-stock?warehouseId=` (tái dùng `evaluateAlerts()` có sẵn) |
| Báo cáo doanh số ngày/tuần/tháng | Lịch (20h mỗi ngày, mỗi tuần hoặc ngày 1 hằng tháng. Báo cáo tháng lấy từ 0h ngày 1 tháng trước đến trước 0h ngày 1 tháng này theo giờ Việt Nam) | `GET /api/n8n/internal/daily-sales?period=day\|week\|month` (dùng `getSalesReportForPeriod()`) + `GET /api/n8n/internal/warehouses` (lấy email nhận) |
| Chào mừng khách hàng mới | Webhook n8n (`POST /webhook/new-customer`) | Next.js **tự gọi** webhook này sau khi `POST /api/customers` tạo khách hàng thành công |

- n8n chạy trong Docker (`frontend/docker-compose.yml`, port `5679`) cùng MailHog (SMTP giả lập
  để xem "email đã gửi" tại `localhost:8026`, không gửi email thật) — mô phỏng
  `d:\ASDEMO\ANSER\docker-compose.yml` nhưng đổi cổng (5679/1026/8026) để không đụng nếu chạy
  song song với n8n của ANSER Flask (5680/1025/8025).
- Chiều Next.js → n8n dùng `triggerN8nWebhook()` (`src/server/n8n.ts`) — **fire-and-forget**, bọc
  try/catch, không throw: n8n tắt/chưa cấu hình không được làm hỏng luồng tạo khách hàng chính.
- `warehouses.notificationEmail` (nullable) — email nhận cảnh báo/báo cáo cho từng kho, sửa
  qua ô nhỏ trong dropdown `WarehouseSwitcher` (trang Quản lý kho), lưu qua
  `PATCH /api/warehouses/{id}`.
- 5 file workflow JSON đã adapt (đổi URL sang API mới, bỏ field không tồn tại như `code` khách
  hàng hay `unique_staff`) nằm ở `frontend/n8n-workflows/`, cùng `README.md` hướng dẫn import
  thủ công qua n8n UI (không tự động hoá qua REST API — đúng cách ANSER Flask cũng làm).

**Điều khiển thật qua n8n Public API** (đối chiếu với `d:\ASDEMO\ANSER\routes\n8n_api.py` — Flask
tự gọi n8n REST API để tạo/tìm workflow, **không** bắt người dùng nhập tay ID gì cả; ở đây làm
theo đúng triết lý đó thay vì thiết kế ban đầu từng yêu cầu dán ID thủ công):

- `automationRules.n8nWorkflowId` (nullable) — vẫn là cột lưu ID, nhưng được **tự động điền**
  lúc bấm nút template trong panel Templates (xem dưới), không cần người dùng gõ tay. Rule chưa
  liên kết (rule tự tạo qua "+ Thêm quy tắc", không qua template) vẫn hoạt động như bookkeeping
  thuần (chỉ đổi cờ `enabled` trong DB app) — có ô "liên kết" thủ công như một fallback nếu cần
  gán tay (vd workflow đã đổi tên trong n8n khiến auto-match theo tên thất bại).
- Body khoá ghi bảng `automation_rules` trong transaction xoá để tránh bỏ sót workflow khi hai yêu cầu chạy đồng thời.
  Khi xoá template tồn kho, một quy tắc ngưỡng đang bật chưa có liên kết sẽ nhận ID workflow.
  Khi xoá liên kết cuối, Body dừng workflow trước. Nếu n8n trả 404, Body tiếp tục xoá.
  Nếu n8n lỗi hoặc chưa xác nhận đã dừng, API trả 502 và giữ quy tắc.
- Lịch ngày dùng `daysInterval: 1`. Cả ba lịch chạy vào phút 0 của giờ đã chọn (0–23).
  Lịch tuần nhận thứ 0–6. Lịch tháng nhận ngày 1–28 để tránh bỏ tháng ngắn.
  Thiếu Schedule Trigger trả 409. Với workflow đã deploy, lưu lại lịch để cập nhật trigger.
- `src/server/n8nApi.ts` — client gọi n8n Public API (`X-N8N-API-KEY` header, cần tạo API key thủ
  công ở n8n UI Settings → n8n API, cấu hình qua `N8N_API_URL`/`N8N_API_KEY`):
  `listN8nWorkflows()` (GET `/api/v1/workflows`), `createN8nWorkflow()` (POST `/api/v1/
  workflows`), `activateN8nWorkflow()`/`deactivateN8nWorkflow()` (POST `/api/v1/workflows/{id}/
  activate|deactivate`), `listN8nExecutions()` (GET `/api/v1/executions?workflowId=`).
  `isN8nApiConfigured()` cho biết đã có API key chưa.
- `POST /api/automation/rules/deploy` — bấm 1 template trong panel Templates gọi route này với
  `{type}`: đọc file JSON tương ứng trong `n8n-workflows/`, gọi `listN8nWorkflows()` tìm workflow
  theo **tên** (giống cách Flask idempotency-check-by-name lúc `deploy_template()`); không thấy
  thì tự `createN8nWorkflow()` từ nội dung file; rồi tự `activateN8nWorkflow()` (best-effort —
  có thể fail nếu node Gửi Email chưa gán credential SMTP, không chặn việc liên kết); cuối cùng
  tự lưu `n8nWorkflowId` + `enabled` (= trạng thái active thật) vào rule — **không có bước nhập
  tay nào**. `sales_report` chỉ track file `daily_sales_report.json` (weekly/monthly vẫn import/
  dùng thủ công trong n8n được, chỉ không có nút liên kết riêng vì 1 rule track 1 workflow ID).
- `PATCH /api/automation/rules/[id]` — nếu rule đã liên kết `n8nWorkflowId` và body có
  `enabled`, gọi n8n activate/deactivate **trước**; nếu n8n lỗi thì trả `502` và **không** update
  DB, tránh 2 nơi lệch trạng thái.
- `GET /api/automation/rules/[id]/executions` — trả lịch sử chạy thật (10 lần gần nhất) nếu đã
  liên kết + có API key; nếu không, trả `400` kèm lý do cụ thể để UI hiển thị cho người dùng.
- Việc tạo credential SMTP trong n8n vẫn phải làm tay qua UI (README mục 2) — không tự động hoá
  vì cần thông tin thật (host/port) và Public API tạo credential phức tạp hơn nhiều so với tạo
  workflow; ngoài phạm vi cần thiết ở đây. Nhưng chỉ cần làm **1 lần duy nhất**: `findSmtpCredentialId()`
  (`GET /api/v1/credentials`, lọc `type: "smtp"`) tự tìm credential đã tạo và tự gắn vào node
  `n8n-nodes-base.emailSend` (`credentials.smtp.id`) của bất kỳ workflow **mới** nào được tạo qua
  `POST /api/automation/rules/deploy` sau đó — không cần vào n8n UI gán tay cho từng mẫu mới.

**Điều chỉnh sau rà soát lần 4**

- API low-stock gộp các rule khớp cùng sản phẩm và lấy ngưỡng cao nhất. Template cảnh báo tạo một email cho mỗi kho có dữ liệu; giữ đúng địa chỉ nhận theo warehouseId.
- Chạy thử Welcome dùng N8N_NOTIFY_EMAIL. Thiếu email hoặc webhook URL trả 400. Nội dung văn bản được escape trước khi ghép HTML.
- Workflow đang chạy trên n8n cần cập nhật code node theo JSON mới; deploy template hiện tái dùng workflow cùng tên.

### 4.3 Nhân sự & phân quyền

**2 cấp** `role` trên `users` (`"staff" | "admin"`, mặc định `"staff"`) — đơn giản hơn
`ROLE_RANK` 3 cấp ban đầu mô phỏng ANSER Flask: cấp `manager` bị bỏ (kế hoạch mới, chốt
02/11/2026, xem `BLOCKERS.md` Q1) vì không có route nào từng kiểm tra riêng cấp đó.
`requireSessionUser()`/`requireAdminUser()` (`src/server/session.ts`) được dùng ở đầu mọi
Route Handler trong phạm vi (trừ vài route công khai hoặc dùng token riêng — xem mục 6.3 và
7), không chỉ trang Nhân sự như trước.

- `employees` (hồ sơ nhân sự: tên, chức vụ, liên hệ, kho phụ trách, ngày vào làm) tách riêng
  khỏi `users` (tài khoản đăng nhập) — đúng theo phát hiện khi khảo sát Flask: Flask không có
  hồ sơ nhân viên thật, chỉ có tài khoản + role. 1 nhân viên có thể không có tài khoản; 1 tài
  khoản có thể gắn `employeeId` tới 1 hồ sơ (tuỳ chọn, không bắt buộc).
- `src/server/session.ts`: `getSessionUser()` (đọc cookie `anser_token`, `verifyToken()`, tra
  `findUserById()`) — nền cho 3 hàm còn lại. `requireAdmin()` (dùng ở trang Nhân sự, trả
  user/`undefined`) giữ nguyên để không phải sửa 4 route đã dùng sẵn. `requireSessionUser()`/
  `requireAdminUser()` là bản mới trả thẳng `{ user }` hoặc `{ response }` (401/403 dựng sẵn) —
  route chỉ cần `if (response) return response;`.
- Trang Nhân sự tự hiện màn hình "Không có quyền truy cập" nếu `GET /api/employees` hoặc
  `GET /api/users` trả `403` (không dựa vào ẩn/hiện menu — kiểm tra thật ở API).
- Khi ghi tài khoản, `POST /api/users` trả 409 nếu email vừa được dùng hoặc hồ sơ liên kết vừa bị xoá. Không ghi tài khoản khi có xung đột.
- An toàn khi quản lý tài khoản (`/api/users/[id]`): không cho tự xoá chính mình; không cho hạ
  quyền hoặc xoá **admin cuối cùng** (đếm qua `countAdmins()`) — tránh khoá hết quyền quản trị.
- **`role: "admin"` dành riêng cho đội dev ANSER** — `ASSIGNABLE_ROLES = ["staff"]`
  (`server/store/users.ts`) là tập role duy nhất `POST /api/users` và `PATCH /api/users/[id]` chấp
  nhận; đặt `role: "admin"` qua 2 route này đều bị từ chối (`400`). Khách hàng (dù đang đăng
  nhập bằng tài khoản admin) chỉ tự quản lý nhân sự của họ ở cấp Nhân viên — không tự
  tạo/thăng cấp thêm admin được từ UI. Tài khoản admin thứ 2 (nếu cần) phải tạo trực tiếp trong
  DB, ngoài phạm vi UI này. UI (`/dashboard/staff/page.tsx`) hiện badge tĩnh (không cho sửa)
  cho cả 2 cấp — không còn dropdown đổi role vì chỉ còn 1 cấp gán được.
- **Không còn tự đăng ký công khai** — `/register` và `POST /api/auth/register` đã bị xoá
  (02/11/2026). Tài khoản nhân viên chỉ tạo được qua trang Nhân sự (admin).
- `seedDemoUser()` đảm bảo tài khoản demo có `role: "admin"` — đây là tài khoản chủ duy nhất
  để vào được trang Nhân sự lần đầu. Nó chạy trong `runStartupSeed()`, và `instrumentation.ts`
  chỉ gọi hàm đó khi `ENABLE_STARTUP_SEED=true`. Cờ này mặc định tắt. Khi tắt, trang đăng nhập không gửi thông tin mẫu, thanh bên ẩn nhãn demo và máy chủ từ chối đăng nhập lẫn phiên cũ của tài khoản mẫu. Khởi động lại sau khi đổi cờ. Trước bàn giao, kiểm tra tài khoản mẫu trong database khách và đổi mật khẩu nếu đã tạo. Không tự xoá tài khoản. Production để tắt: seed tạo dữ liệu mẫu và một
  tài khoản admin có mật khẩu công khai, nên không được chạy trên database của khách.

| File | Vai trò |
|---|---|
| `src/server/auth.ts` | `JWT_SECRET` (đọc từ env, có fallback dev), `COOKIE_NAME = "anser_token"`, `signToken()`, `verifyToken()`, `authCookieOptions` (httpOnly, sameSite lax, maxAge 7 ngày **tính bằng giây** — khác Express `res.cookie` dùng ms). |
| `src/server/session.ts` | `getSessionUser()`, `requireAdmin()`, `requireSessionUser()`, `requireAdminUser()` — xem mục 4.3. |
| `src/server/internalAuth.ts` | `requireInternalToken()` — xác thực header `x-internal-token` cho `/api/n8n/internal/*`. |
| `src/server/rateLimit.ts` | `checkLoginRateLimit()` — giới hạn thử đăng nhập trong bộ nhớ (1 instance). |
| `src/proxy.ts` | Chặn `/dashboard/**` khi chưa có cookie `anser_token` hợp lệ — xem mục 6.3. |
| `src/server/db/schema.ts` | Định nghĩa 13 bảng Drizzle: `warehouses`, `categories`, `suppliers`, `employees`, `users` (có `role`, `employeeId`), `products`, `inventoryTransactions`, `customers`, `salesInvoices`, `salesInvoiceItems`, `invoicePayments`, `companySettings` (singleton), `automationRules`. Comment trong file là nguồn đúng về lý do từng bảng/cột. |
| `src/server/db/client.ts` | Singleton `db` (`drizzle(new Pool(...))`, driver `neon-serverless`). |
| `drizzle.config.ts` | Config cho `drizzle-kit` (đọc `DATABASE_URL` từ `.env.local` qua `dotenv`). Script: `pnpm db:generate` (sinh migration SQL từ schema), `pnpm db:migrate` (áp dụng lên database; không chạy trên nhánh Neon `production`). |
| `src/instrumentation.ts` | Hook chuẩn của Next.js, chạy 1 lần lúc server khởi động. Chỉ khi `ENABLE_STARTUP_SEED=true` mới gọi `runStartupSeed()` (`store/seed.ts`): `seedDemoUser()`, `ensureDefaultWarehouseAndBackfill()`, `seedCategories()`, `seedInitialData()`, `ensureCompanySettingsRow()`, mỗi bước tự kiểm bảng của mình nên chạy lại không hại. |
| `src/server/brain.ts`, `brainReport.ts`, `uploadGuard.ts` | Client gọi Brain AI (`BRAIN_URL`, `BRAIN_API_TOKEN`, tuỳ chọn ký HMAC-SHA256 qua `BRAIN_HMAC_KEY_ID`/`BRAIN_HMAC_KEY`); `brainReport.ts` đổi dữ liệu bán hàng trong DB thành đúng dạng Brain cần; `uploadGuard.ts` chặn file `.xlsx` quá cỡ trước khi gửi sang Brain. |
| `src/server/import/` | Nhập danh mục MISA: `doc-excel.ts` đọc 3 bản xuất (hàng hoá, khách hàng, nhà cung cấp) mà không ghi gì; `ap-dung.ts` lập kế hoạch (`lapKeHoach`) rồi ghi (`apDung`) sau khi người dùng xác nhận. |
| `src/server/store/categories.ts` | `listCategories()`, `getCategoryById()`, `getOrCreateCategoryByName()` (chuẩn hoá tên: Unicode NFC, bỏ khoảng trắng thừa, để "Dầu nhớt" và "dầu nhớt" không thành hai danh mục), `seedCategories()`. |
| `src/server/store/inventoryCost.ts`, `inventoryCostMatch.ts`, `inventoryCostImport.ts` | Giá vốn bình quân gia quyền (`weightedAverageCost`, trả `null` khi chưa đủ cơ sở, không quy về 0), khớp dòng giá vốn từ file với danh mục hàng, và nạp vào `products.cost` (luôn xem trước, mặc định chỉ điền chỗ đang trống). Hai file đầu thuần, không đụng DB. |
| `src/server/store/seed.ts` | Dữ liệu mẫu cho máy dev, xem `instrumentation.ts`. |
| `src/server/store/warehouses.ts` | `listWarehouses()`, `createWarehouse(name)` (check trùng tên), `updateWarehouse(id, {notificationEmail})`. |
| `src/server/store/settings.ts` | `ensureCompanySettingsRow()` (tạo dòng đầu tiên nếu DB trống, lấy dòng đầu nếu đã có — singleton), `getCompanySettings()`, `updateCompanySettings(patch)`. Dùng cho trang **Cài đặt** (`/dashboard/settings`) — tên/địa chỉ/SĐT/email/mã số thuế/đơn vị tiền tệ doanh nghiệp. |
| `src/server/store/employees.ts` | CRUD `employees` — xem mục 4.3. |
| `src/server/n8n.ts` | `triggerN8nWebhook(path, payload)` — POST fire-and-forget tới `${N8N_WEBHOOK_URL}/{path}`, log lỗi nhưng không throw. |
| `src/server/n8nApi.ts` | Client n8n Public API thật (`X-N8N-API-KEY`): `activateN8nWorkflow()`, `deactivateN8nWorkflow()`, `listN8nExecutions()`, `getN8nWorkflow()`/`updateN8nWorkflow()` (đổi lịch chạy — mục 4.2), `findSmtpCredentialId()`, `isN8nApiConfigured()`. Throw lỗi có message rõ ràng (khác `n8n.ts` — nơi này **có** throw vì route gọi nó cần biết để không cập nhật DB sai). |
| `src/server/store/users.ts` | Query Postgres qua Drizzle. Export `findUserByEmail`, `findUserById`, `listUsers()`, `createUser` (nhận `role?`/`employeeId?`), `updateUser`, `deleteUser`, `countAdmins()`, `toPublicUser` (ẩn `passwordHash`), `DEMO_ACCOUNT`, `seedDemoUser()`. |
| `src/server/store/products.ts` | `listProducts` (nhận `warehouseIds?`), `getProductById`, `createProduct` (ghi tồn đầu dương bằng một dòng `adjustment` trong cùng transaction với sản phẩm, bắt buộc `warehouseId` + `unit`, tự sinh mã `SP-XXX`), `updateProduct`, `deleteProduct`. `products.unit` (text, VD "Chai 1L"/"Thùng 20L"/"Phuy 200L", mặc định `"Cái"`) là đơn vị đóng gói tự do, không phải enum cố định — snapshot lại vào `salesInvoiceItems.unit` lúc bán để hoá đơn cũ không đổi nếu đơn vị sản phẩm đổi sau này. Hằng số `PRODUCT_CATEGORIES`, `LOW_STOCK_THRESHOLD`, hàm `productStatus()`. |
| `src/server/store/inventory.ts` | `listTransactions`, `createTransaction` — dùng `db.transaction()` để vừa insert dòng giao dịch vừa cộng/trừ `products.stock` trong 1 transaction; chặn xuất kho vượt tồn (`InsufficientStockError`). |
| `src/server/store/automation.ts` | CRUD `automationRules` (có `n8nWorkflowId` nullable) + `getRule()` + `evaluateAlerts()` (đối chiếu rule đang bật với tồn kho hiện tại, trả cảnh báo — chỉ dựa vào `enabled` trong DB app, không hỏi n8n). |
| `src/server/store/customers.ts` | `listCustomers(search?)` (JOIN `salesInvoices`, trả kèm `invoiceCount`/`totalSpent`/`lastOrderAt` tính từ dữ liệu thật), `getCustomerById`, `createCustomer`, `updateCustomer`, `deleteCustomer` (xoá khách không xoá hoá đơn cũ — `salesInvoices.customerId` dùng `onDelete: "set null"`), hàm `customerType(invoiceCount)` → `"Khách hàng mới"` nếu `invoiceCount === 0`, ngược lại `"Khách hàng cũ"` (tự động, không gán tay). PATCH không có trường thay đổi trả khách hàng hiện tại. Khách hàng dùng chung toàn doanh nghiệp — không gắn `warehouseId`. |
| `src/server/store/sales.ts` | `listInvoices`, `getInvoiceById`, `createInvoice` (nhận `customerId?` tuỳ chọn — liên kết khách hàng đã lưu, hoặc để trống cho khách vãng lai chỉ có `customerName` tự do) — 1 `db.transaction()` gộp cả 3 việc: insert hoá đơn + dòng hàng (snapshot `productName`/`unitPrice` tại thời điểm bán — không dùng giá hiện tại để không làm sai lịch sử doanh thu khi giá đổi), trừ `products.stock`, và ghi 1 dòng `inventoryTransactions` (`type: "export"`) để lịch sử kho vẫn đầy đủ. Gộp số lượng nếu cùng sản phẩm xuất hiện nhiều dòng trong 1 hoá đơn trước khi kiểm tra tồn kho. **Làm tròn tiền (#68):** số lượng dương, tối đa 3 chữ số thập phân (`validSalesQuantity()`); thành tiền **từng dòng** = `salesLineTotal(đơn giá, số lượng)`, tính bằng số nguyên theo phần nghìn rồi làm tròn **nửa đồng lên** (`2,75 × 33.333₫ = 91.665,75 → 91.666₫`); tổng hoá đơn = tổng các dòng đã làm tròn. Báo giá (`server/bieuMau.ts`) và ô "Tổng cộng" ở trang Bán hàng dùng đúng hai hàm này trong `src/lib/salesQuantity.ts`, nên ba nơi ra cùng số. Không dùng `Math.round(giá × số lượng)`: `33.500 × 1,001` ra `33533,49999…` và bị làm tròn xuống. Từ chối cả hoá đơn bằng `InvoiceAmountError` (route trả `400`) khi có dòng làm tròn ra ≤ 0₫, hoặc tổng vượt `2.147.483.647₫` (giới hạn cột `integer` cho tới khi #67 chuyển tiền sang `bigint`). |
| `src/server/reports.ts` | `getReportSummary()` — tổng hợp tồn kho/nhập-xuất/cảnh báo/**doanh thu** (từ `salesInvoices`/`salesInvoiceItems`) dùng chung bởi trang Dashboard và trang Báo cáo. `getSalesReportForPeriod("day"\|"week"\|"month")` — tổng đơn/doanh thu/top 5 sản phẩm trong khung thời gian, dùng bởi endpoint n8n. |
| `src/app/api/health/route.ts` | Kiểm tra kết nối bằng `SELECT 1` trong tối đa 10 giây. Nên gọi cách nhau ít nhất 5 phút để Neon có thể ngủ. |
| `src/app/api/auth/{register,login,logout}/route.ts` | Như cũ, nay `await` các hàm store bất đồng bộ. |
| `src/app/api/warehouses/route.ts`, `.../[id]/route.ts` | `GET` → `{warehouses}`, `POST` tạo kho mới, `PATCH /{id}` sửa `notificationEmail`. |
| `src/app/api/n8n/internal/warehouses/route.ts` | `GET` → `{ warehouses: [{id, name, notification_email}] }` — không cần cookie đăng nhập (n8n gọi server-to-server). |
| `src/app/api/n8n/internal/low-stock/route.ts` | `GET ?warehouseId=` → tái dùng `evaluateAlerts()`, trả `{warehouseId, warehouseName, count, items}`. |
| `src/app/api/n8n/internal/daily-sales/route.ts` | `GET ?period=day\|week\|month` → `{period, summary, top_products}` từ `getSalesReportForPeriod()`. |
| `src/app/api/products/route.ts`, `.../[id]/route.ts` | CRUD sản phẩm — `GET` chỉ lọc theo kho khi URL có `?warehouseIds=` tường minh (trang Quản lý kho tự truyền), không có thì trả tất cả. `GET` cần đăng nhập; `POST`/`PATCH`/`DELETE` cần admin. |
| `src/app/api/inventory/transactions/route.ts` | `GET` lịch sử giao dịch (cũng nhận `?warehouseIds=` tường minh), `POST` tạo phiếu nhập/xuất. |
| `src/app/api/automation/rules/route.ts`, `.../[id]/route.ts`, `.../alerts/route.ts` | CRUD quy tắc (có thể gán 1 kho cụ thể) + danh sách cảnh báo đang kích hoạt. `PATCH /[id]` gọi n8n activate/deactivate thật nếu rule đã liên kết `n8nWorkflowId` (xem mục 4.2). |
| `src/app/api/automation/rules/[id]/executions/route.ts` | `GET` → lịch sử chạy thật từ n8n (`listN8nExecutions()`) cho rule đã liên kết `n8nWorkflowId`. |
| `src/app/api/automation/rules/deploy/route.ts` | `POST {type}` → tự tìm/tạo workflow trong n8n từ file template + tự liên kết + tự activate, không cần nhập tay ID (xem mục 4.2). |
| `src/app/api/customers/route.ts`, `.../[id]/route.ts` | CRUD khách hàng (`GET` hỗ trợ `?search=`). `POST` sau khi tạo xong gọi `triggerN8nWebhook("new-customer", ...)` (fire-and-forget). |
| `src/app/api/sales/invoices/route.ts` | `GET` danh sách hoá đơn, `POST` tạo hoá đơn bán hàng (`customerId` tuỳ chọn; `400` nếu số lượng sai định dạng, có dòng 0₫ hoặc tổng vượt giới hạn; `409` nếu tồn kho không đủ hoặc sản phẩm khác kho). Cả hai cần đăng nhập; người lập lấy từ phiên, không nhận từ trình duyệt. |
| `src/app/api/reports/summary/route.ts` | `GET` bản JSON của `getReportSummary()` (trang Báo cáo/Dashboard tự import thẳng hàm này vì là Server Component, route này dành cho việc gọi lại từ client nếu cần). |
| `src/app/api/settings/company/route.ts` | `GET`/`PATCH` thông tin doanh nghiệp (singleton, xem `server/store/settings.ts`). |
| `src/app/api/ai/*/route.ts` | 9 route cầu nối sang Brain, đều kiểm đăng nhập: `chat`, `documents` (kho tri thức), `freight-invoice`, `inventory-audit`, `partner-audit`, `period-diff`, `inventory-cost` (nạp giá vốn, `dryRun` mặc định `true`. Khi ghi phải gửi lại `previewId`. Dữ liệu khác bản xem trước trả 409), `vat-catalog`, `report` (GET, lãi lỗ theo kỳ), cộng `health` (luôn trả 200 kèm trạng thái Brain). |
| `src/app/api/import/route.ts` | `POST` nhập danh mục MISA, một endpoint hai chế độ: `xacNhan != "1"` chỉ trả kế hoạch, `xacNhan == "1"` đọc lại file rồi ghi. Giới hạn 5MB. |
| `src/app/api/inventory/reconcile/route.ts` | `GET` đối chiếu `products.stock` với `SUM(inventory_transactions.quantity)` từng sản phẩm. |
| `src/app/api/categories/route.ts`, `src/app/api/n8n/status/route.ts` | `GET` danh mục; `GET` trạng thái kết nối n8n (`/healthz`) cho pill trên trang Tự động hoá. |
| `src/app/api/automation/rules/[id]/run/route.ts`, `.../schedule/route.ts` | `POST` chạy rule (đảm bảo Active; loại webhook thì gọi webhook ngay 1 lần); `PATCH` đổi giờ/ngày chạy báo cáo bằng cách sửa node Schedule Trigger trong n8n. |
| `src/app/api/auth/me/route.ts` | `GET` thông tin tài khoản đang đăng nhập (đọc cookie qua `getSessionUser()`), `PATCH` sửa tên/SĐT và/hoặc đổi mật khẩu (yêu cầu đúng `currentPassword`). |
| `src/app/api/employees/route.ts`, `.../[id]/route.ts` | Xoá trả 409 nếu nhân viên đã lập phiếu kho để giữ người lập khi đối chiếu. CRUD hồ sơ nhân viên (tên, chức vụ, liên hệ, kho phụ trách, ngày vào làm) — chỉ admin (`requireAdmin()`). |
| `src/app/api/users/route.ts`, `.../[id]/route.ts` | Chỉ admin. `GET`/`POST` liệt kê hoặc tạo tài khoản (có thể gắn `employeeId`, gán `role`). `PATCH` đổi role hoặc đặt lại mật khẩu cho tài khoản `staff` (`newPassword` tối thiểu 6 ký tự). Tự đổi mật khẩu qua `PATCH /api/auth/me`. `DELETE` xoá tài khoản. Chặn hạ quyền/xoá admin cuối cùng và tự xoá chính mình. |

### Endpoint chi tiết

| Method & Path | Input (JSON body) | Thành công | Lỗi |
|---|---|---|---|
| `POST /api/auth/register` | `firstName, lastName, email, phone?, password` | `201` + set cookie + `{ user }` | `400` thiếu field/mật khẩu <6 ký tự, `409` email đã tồn tại |
| `POST /api/auth/login` | `email, password` | `200` + set cookie + `{ user }` | `400` thiếu field, `401` sai email/mật khẩu |
| `POST /api/auth/logout` | — | `204`, xoá cookie | — |
| `GET /api/health` | Công khai | `200 { status: "ok" }` | `503 {"status":"unavailable"}` khi lỗi hoặc hết giờ |

**Vì sao dùng `cookies()` từ `next/headers` thay vì set header thủ công?** Route Handlers
trong Next.js hỗ trợ đọc/ghi cookie trực tiếp qua `await cookies()` — không cần tự dựng
`Set-Cookie` header hay dùng thư viện như `cookie-parser` (khác Express).

**Ngày chứng từ gần đây.** API tổng hợp hiển thị ngày nhập và ngày bán theo giờ Việt Nam. Ví dụ, 17:00 UTC ngày 31/12 là 00:00 ngày 1/1 tại Việt Nam.

## 5. Frontend — UI

### `src/app/` — routing (App Router: 1 thư mục = 1 URL)

| File | Route | Vai trò |
|---|---|---|
| `layout.tsx` | root | Bọc mọi trang: load font Geist, khai báo `metadata`. |
| `globals.css` | — | `@import "tailwindcss"`, biến theme, keyframe `anser-orb-float`. |
| `page.tsx` | `/` | Landing: navbar, hero, bento-grid 4 tính năng, footer CTA. |
| `login/page.tsx` | `/login` | Client component, gọi `fetch("/api/auth/login")` (đường dẫn tương đối, không cần `credentials`), nút demo tự điền form, `router.push("/dashboard")` khi thành công. |
| `register/page.tsx` | `/register` | Tương tự login, gọi `/api/auth/register`. |
| `dashboard/layout.tsx` | `/dashboard/*` | `<Sidebar/>` + `<Topbar/>` + `<main>{children}</main>`. Dưới 640px, nút Mở menu trên Topbar mở Sidebar trong hộp thoại. Cả hai dùng chung `navItems` và quyền từ layout. |
| `dashboard/page.tsx` | `/dashboard` | Banner, 4 `StatCard`, `BarChartCard`, tồn kho theo danh mục, nhập kho gần đây, bảng sản phẩm, cảnh báo — dữ liệu thật từ `getReportSummary()`. |
| `dashboard/products/page.tsx` | `/dashboard/products` | Client Component — bảng sản phẩm **gộp mọi kho**, tìm kiếm/lọc danh mục, modal thêm/sửa (có chọn "Kho" cho sản phẩm), xoá. Gọi `/api/products*` không kèm `warehouseIds`. |
| `dashboard/inventory/page.tsx` | `/dashboard/inventory` | Client Component — **trang duy nhất có bộ chọn kho** (`<WarehouseSwitcher>`, state cục bộ, không dùng Context/cookie toàn cục). Form tạo phiếu Nhập/Xuất kho + lịch sử giao dịch, cả 2 đều lọc theo kho đang chọn qua `?warehouseIds=` tường minh khi gọi `/api/products` và `/api/inventory/transactions`. |
| `dashboard/sales/page.tsx` | `/dashboard/sales` | Client Component — tạo hoá đơn bán hàng (chọn khách hàng đã lưu hoặc khách vãng lai, nhiều dòng sản phẩm, tự tính tổng), danh sách hoá đơn gần đây. Gọi `/api/sales/invoices`, `/api/customers`. |
| `dashboard/customers/page.tsx` | `/dashboard/customers` | Client Component — danh sách khách hàng (số đơn hàng, tổng chi tiêu, badge Mới/Cũ tự động), tìm kiếm, modal thêm/sửa, xoá. Gọi `/api/customers*`. Thay cho mục "Sản xuất" cũ trên Sidebar (nằm ngoài phạm vi — xem `d:\ASDEMO\KIEN_TRUC_3_APP.md`). |
| `dashboard/reports/page.tsx` | `/dashboard/reports` | Server Component — **báo cáo doanh thu**: gọi thẳng `getReportSummary()`, hiển thị tổng doanh thu, doanh thu 7 ngày qua theo biểu đồ, doanh thu theo danh mục, hoá đơn gần đây. |
| `dashboard/automation/page.tsx` | `/dashboard/automation` | Client Component — quy tắc tự động hoá tạo từ Templates, nút Chạy/Dừng/Lịch sử/đổi giờ gọi n8n thật, danh sách cảnh báo đang kích hoạt, trạng thái kết nối n8n. |
| `dashboard/cashflow/page.tsx` | `/dashboard/cashflow` | Chỉ tính vốn khi đủ phải thu, phải trả và giá trị tồn kho. Bảng thiếu vai trò bị từ chối. Server Component bọc `CashHealthPanel` — quy tiền nằm trong công nợ phải thu, hàng tồn và công nợ phải trả về cùng đơn vị số ngày. |
| `dashboard/audit/page.tsx` | `/dashboard/audit` | Server Component bọc `BookAuditPanel` — so hai bản xuất cùng kỳ để tìm chứng từ bị sửa hồi tố, và đối chiếu thuế suất GTGT từng mã hàng. |
| `dashboard/documents/page.tsx` | `/dashboard/documents` | Client Component — nạp tài liệu nội bộ vào kho tri thức của Brain và đọc ảnh hoá đơn cước; hiện cảnh báo lúc nạp và cờ "không kiểm được" của hoá đơn. |
| `dashboard/staff/page.tsx` | `/dashboard/staff` | Client Component — quản lý nhân sự và tài khoản, chỉ admin (mục 4.3). Khi trùng tên, ô chọn và bảng tài khoản hiện thêm chức vụ, điện thoại và mã hồ sơ nếu vẫn trùng. |
| `dashboard/settings/page.tsx` | `/dashboard/settings` | Client Component — thông tin doanh nghiệp (`/api/settings/company`). |

### `src/components/`

| File | Vai trò |
|---|---|
| `AmbientOrbs.tsx` | 3 quả cầu mờ blur, animate trôi nổi. |
| `AuthShell.tsx` | Khung 2 cột dùng chung login+register. |
| `FloatingInput.tsx` | `<input>` + `<label>` dùng Tailwind `peer`. |
| `dashboard/Sidebar.tsx` | Menu trái: logo + 12 mục, đều có link thật. |
| `dashboard/Topbar.tsx` | Tìm kiếm, chuông thông báo, avatar và đăng xuất; lấy tài khoản từ `/api/auth/me`, sửa hồ sơ qua `ProfileModal`. |
| `dashboard/BrainChat.tsx` | Nút Hỏi ANSER nằm trên Topbar. Khung chat gắn vào `document.body` để không bị giới hạn bởi thanh đầu trang. |
| `dashboard/CashHealthPanel.tsx`, `BookAuditPanel.tsx`, `InventoryAuditPanel.tsx`, `BrainProfitPanel.tsx`, `FindingList.tsx` | Panel hiển thị kết quả từ các route `/api/ai/*`. Khi xuất CSV kiểm sổ, `auditCsv.ts` thêm dấu nháy đơn cho văn bản có thể bị đọc thành công thức. |
| `dashboard/NhapExcelModal.tsx` | Modal nhập danh mục MISA: xem trước kế hoạch rồi xác nhận. |
| `dashboard/WarehouseSwitcher.tsx` | Bộ chọn kho multi-select của trang Quản lý kho (mục 4.1). |
| `dashboard/StatCard.tsx` | Thẻ KPI. |
| `dashboard/BarChartCard.tsx` | Biểu đồ cột vẽ bằng CSS. |
| `dashboard/icons.tsx` | Icon SVG viết tay. |

**Báo cáo theo danh mục.** Hàng chưa phân loại tham gia tính tỷ lệ tồn như các nhóm khác. Nếu tên “Không rõ danh mục” đã có người dùng, báo cáo thêm “(tự động)” và đánh số khi cần.

## 6. Các luồng hoạt động chính

### 6.1 Luồng đăng ký

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant F as /register (client component)
    participant R as Route Handler /api/auth/register
    participant S as server/store/users.ts (Postgres)

    U->>F: Điền form, bấm "Tạo tài khoản"
    F->>R: fetch POST /api/auth/register {firstName, lastName, email, phone, password}
    R->>S: findUserByEmail(email)
    alt Email đã tồn tại
        R-->>F: 409 { message }
        F-->>U: Hiện lỗi, không chuyển trang
    else Email hợp lệ
        R->>R: bcrypt.hash(password)
        R->>S: createUser(...)
        R->>R: jwt.sign({ sub: userId })
        R->>R: cookies().set("anser_token", token, {httpOnly...})
        R-->>F: 201 + { user }
        F->>F: router.push("/dashboard")
    end
```

### 6.2 Luồng đăng nhập (kể cả nút "Tài khoản demo")

```mermaid
sequenceDiagram
    participant U as Người dùng
    participant F as /login (client component)
    participant R as Route Handler /api/auth/login
    participant S as server/store/users.ts (Postgres)

    opt Bấm nút "Tài khoản demo"
        F->>F: setEmail/demo@anser.dev, setPassword/demo1234 (chỉ điền, không tự submit)
    end
    U->>F: Bấm "Đăng nhập"
    F->>R: fetch POST /api/auth/login {email, password}
    R->>S: findUserByEmail(email)
    alt Không tìm thấy hoặc sai mật khẩu
        R-->>F: 401 { message }
        F-->>U: Hiện lỗi
    else Đúng
        R->>R: bcrypt.compare + jwt.sign + cookies().set()
        R-->>F: 200 + { user }
        F->>F: router.push("/dashboard")
    end
```

`demo@anser.dev` / `demo1234` cũng như dữ liệu sản phẩm/giao dịch/quy tắc mẫu được tạo
tự động qua `src/instrumentation.ts` (`seedDemoUser()` + `seedInitialData()`) khi server
Next.js khởi động lần đầu — idempotent, chỉ chạy nếu bảng tương ứng đang rỗng.

### 6.3 Luồng truy cập `/dashboard`

`src/proxy.ts` (matcher `/dashboard/:path*`) đọc cookie `anser_token` và `verifyToken()` —
redirect `/login` nếu thiếu/không hợp lệ. Chỉ kiểm tra token hợp lệ (không tra DB) để nhẹ;
kiểm tra quyền chi tiết theo role vẫn nằm ở từng Route Handler (`requireSessionUser()`/
`requireAdminUser()`), không chỉ dựa vào proxy — xem mục 4.3.

**Điều chỉnh sau rà soát lần 4**

- Phiên dashboard được kiểm tại layout và tại server component đọc dữ liệu. JWT có dấu HMAC từ passwordHash; đổi mật khẩu hoặc hash làm token cũ hết hiệu lực. Token đời cũ cần đăng nhập lại. Khi đổi mật khẩu, `PATCH /api/auth/me` chỉ ghi nếu hash trong DB vẫn khớp với hash vừa xác thực. Yêu cầu thành công nhận cookie mới. Nếu phiên khác đã đổi mật khẩu, API trả 409 và bỏ qua cả thay đổi hồ sơ đi kèm.
- Trước khi hạ quyền hoặc xoá tài khoản, store khoá bảng users để giữ ít nhất một admin. Tạo và đổi mật khẩu chặn trên 72 byte UTF-8 (bcrypt).
- Thu hồi token khi đăng xuất cần lưu phiên phía server. Issue #108 còn mục này, chờ điều phối migration #67/#91.

## 7. Hạn chế hiện tại / việc cần làm tiếp

| Vấn đề | Rủi ro | Hướng giải quyết |
|---|---|---|
| `generateProductCode()` đếm `count(*)+1` để sinh mã `SP-XXX` | Race condition nhỏ nếu 2 request tạo sản phẩm cùng lúc (chặn bởi unique constraint trên `code`, nhưng request thua sẽ lỗi thay vì tự retry) | Chuyển sang Postgres sequence riêng nếu tần suất tạo sản phẩm đồng thời tăng |
| Quy tắc tự động hoá giờ chỉ tạo được qua Templates (đã bỏ form "+ Thêm quy tắc" khỏi giao diện theo yêu cầu — khách hàng không tự tạo quy tắc tự do) | Không còn cách tạo rule tuỳ chỉnh (danh mục/kho riêng) từ UI | `POST /api/automation/rules` vẫn nhận đủ tham số — để dành cho tính năng AI tạo quy tắc sau này |
| Validate input thủ công (`if (!x)`) | Lọt dữ liệu sai định dạng (email, phone...) | Dùng `zod` để validate schema request body |
| Không có error handler tập trung | Lỗi runtime không kiểm soát trong Route Handler trả về 500 mặc định của Next, không có format nhất quán | Viết helper `apiError()`/wrapper dùng chung cho mọi route |
| Rate-limit đăng nhập chỉ trong bộ nhớ 1 process (`src/server/rateLimit.ts`) | Không đồng bộ nếu scale ngang nhiều instance — giới hạn thật cao hơn số đặt ra | Chuyển sang Redis (hoặc tương tự) nếu scale ngang |
| Chữ ký HMAC gửi Brain (`BRAIN_HMAC_KEY`) phủ đường dẫn đúng như Body gửi đi, kể cả tiền tố trong `BRAIN_URL`; Brain kiểm `scope["path"]` đúng như nó nhận (`src/api/hmac_auth.py`, không dùng `root_path` hay `X-Forwarded-Prefix`) | `BRAIN_URL` có đường dẫn con (`https://gw/brain`) sau một proxy cắt tiền tố thì hai bên ký hai đường dẫn khác nhau: chế độ `enforce` từ chối mọi lời gọi (401, Body báo `unauthorized`) | `BRAIN_URL` chỉ là origin, như cách triển khai Brain đang ghi (Cloudflare Tunnel `brain.<tên miền>` → `http://brain:8000`, giữ nguyên đường dẫn). Cần tiền tố thì thống nhất với team Brain trước khi đổi cách ký |
| Phân quyền theo phòng ban (Kế toán/Kinh doanh/Kho) chưa làm — chỉ 2 cấp staff/admin | Không phân biệt được ai được xem/sửa gì trong cùng cấp `staff` | Chờ xác nhận nhu cầu thật từ khách hàng (`BLOCKERS.md` Q1, đã đóng theo hướng "không cần") |

**Đã xử lý (Việc 3 — Siết xác thực & phân quyền, 02–04/11/2026):** `JWT_SECRET` fallback dev giờ
chặn boot production nếu thiếu (`src/instrumentation.ts`); `/dashboard` đã chặn qua
`src/proxy.ts`; rate-limit `/api/auth/login` đã có; mọi route `/api/**` đã kiểm tra
`requireSessionUser()`/`requireAdminUser()` thay vì chỉ trang Nhân sự; `/api/n8n/internal/*`
đổi sang token riêng (`requireInternalToken()`); bỏ tự đăng ký công khai.

**Bổ sung 30/11/2026:** `api/sales/invoices` và `api/products/**` (trước để lại chờ Việc 1 —
giá nhiều mức) đã được kiểm quyền: đọc và lập hoá đơn cần đăng nhập; tạo, sửa, xoá sản phẩm
cần admin; người lập hoá đơn lấy từ phiên đăng nhập. Khi làm Việc 1, giữ các phép kiểm này.
Xem `BLOCKERS.md` Q3.

## Độ chính xác của phiếu kho thủ công

`createTransaction` chỉ nhận số lượng dương vừa cột `numeric(14,3)`.
Ví dụ, xuất 0,001 lít từ 10 lít thì cả tồn và sổ còn 9,999 lít.
Nếu gửi 0,0005 lít, API trả 400 trước khi ghi để tránh làm tròn lệch giữa hai bảng.

Tồn đầu cho phép 0, còn phiếu kho yêu cầu số lượng dương. Hai form dùng bước 0,001.
API và store dùng chung `validStockQuantity` trong `src/lib/stockQuantity.ts`.
Giữ nguyên chuỗi người nhập cho tới khi kiểm tra để tránh làm tròn ngầm.
Nếu quy đổi đơn vị, xử lý sai số ở bước tính trước khi gọi store.
Ví dụ, `0.1 + 0.2` cho `0.30000000000000004`. Có thể cộng theo phần nghìn rồi chia lại cho 1.000.

**Phiếu nhập kho.** Đơn giá để trống là chưa biết. Nếu có, nhập số nguyên từ 0 đến 2.147.483.647 đồng. API trả 400 nếu đơn giá sai hoặc tồn sau khi nhập vượt 99.999.999.999,999. Không ghi phiếu khi từ chối.

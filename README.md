# AI Dashcam Patrol

ระบบจัดลำดับความเสี่ยงต้นไม้ใกล้แนวสายไฟฟ้าจากกล้องติดรถยนต์ (โครงการนำร่อง กฟภ.)

- **frontend**: เว็บ React + Vite
- **backend**: API ภาษา Go

เอกสารโครงการ (ข้อเสนอ แผนงาน การเลือกกล้อง) เก็บแยกไว้นอก repo นี้

## โครงสร้างโปรเจกต์

```
AI-Dashcam-Patrol/
├─ frontend/                       เว็บ (React + Vite)
│  ├─ src/
│  │  ├─ main.jsx                  จุดเริ่มของแอป
│  │  ├─ app/
│  │  │  └─ App.jsx                เลือกหน้าที่จะแสดงตาม URL
│  │  ├─ routes/
│  │  │  ├─ index.jsx              รายการหน้าและสิทธิ์การเข้าถึง
│  │  │  └─ router.jsx             ตัวเปลี่ยนหน้าแบบ /path และ <Link>
│  │  ├─ pages/                    1 โฟลเดอร์ = 1 หน้า
│  │  │  ├─ Welcome/               หน้าต้อนรับบนมือถือ
│  │  │  ├─ LiveMap/               แผนที่เส้นทางรถและจุดเสี่ยง
│  │  │  └─ Login/                 เข้าสู่ระบบ
│  │  ├─ components/               ส่วนประกอบที่ใช้หลายหน้า
│  │  │  ├─ layout/dashboard/      โครงหน้าปฏิบัติงานทุกบทบาท
│  │  │  └─ ui/                    คอมโพเนนต์ใช้ร่วมกัน
│  │  ├─ services/api.js           จุดเดียวที่เรียก backend
│  │  ├─ hooks/                    custom hooks
│  │  ├─ utils/                    ฟังก์ชันช่วยทั่วไป
│  │  ├─ assets/                   รูปและไอคอน
│  │  └─ styles/global.css         สีและสไตล์หลัก
│  ├─ public/                      favicon.png
│  ├─ index.html
│  ├─ vite.config.js               alias @/ และ proxy /api → backend
│  ├─ .env.example
│  └─ package.json
│
├─ backend/                        API (Go)
│  ├─ cmd/server/main.go           จุดเริ่ม เปิดเซิร์ฟเวอร์พอร์ต 8000
│  ├─ internal/
│  │  ├─ routes/                   รายการ API: URL → controller (+ logger, CORS)
│  │  ├─ controllers/              รับคำขอ HTTP เรียก service แล้วส่ง JSON กลับ
│  │  ├─ services/                 logic ของระบบ (คำนวณ จัดลำดับ อ่านฐานข้อมูล)
│  │  └─ entities/                 รูปแบบข้อมูล เช่น RiskSpan, Track
│  ├─ .env.example
│  └─ go.mod
│
├─ CONTRIBUTING.md                 กติกาทำงานร่วมกัน
├─ .editorconfig  .gitattributes   รูปแบบไฟล์ที่ทุกคนใช้ร่วมกัน
└─ .gitignore                      ไฟล์ที่ไม่ขึ้น git
```

ทั้งสองฝั่งมีโฟลเดอร์ `routes` เป็นที่รวมรายการหน้า (frontend) และรายการ API (backend)

## เริ่มต้นใช้งาน

ต้องมี Node.js และ Go 1.26 ขึ้นไป เตรียม PostgreSQL และตั้งค่า `backend/.env` ตาม [วิธีตั้งค่าระบบล็อกอิน](backend/README.md#ตั้งค่าฐานข้อมูลและล็อกอิน) ก่อนเปิด 2 terminal

# กรณีเป็น DB เปล่า/รันครั้งแรก/ยังไม่เคยสร้างตาราง หรือเพิ่งล้าง volume ด้วย docker compose down -v ควรทำตามขั้นตอน 
1. docker compose up -d postgres
2. cd backend → go run ./cmd/server (ให้ migrate สร้างตารางก่อน)
3. docker compose up -d ai-worker 
4. cd frontend → npm run dev

```bash
# terminal 1: backend → http://localhost:8000
cd backend
go run ./cmd/server

# terminal 2: frontend → http://localhost:5173
cd frontend
npm install
npm run dev
```

frontend ส่งคำขอ `/api/...` ไปที่ backend ให้อัตโนมัติ ตรวจว่า backend ทำงานที่ http://localhost:8000/api/health

### เปิด AI worker บน CPU

ครั้งแรกให้เปิด PostgreSQL ด้วย `docker compose up -d postgres` ที่รากโปรเจกต์ แล้วรัน Go backend เพื่อสร้างตารางก่อน เปิดอีกเทอร์มินัลที่รากโปรเจกต์แล้วรัน

```powershell
docker compose up -d ai-worker
docker compose logs -f ai-worker
```

Compose ดึง [image ของทีม](https://hub.docker.com/r/narin7/dashcam-ai-worker) พร้อมโมเดลสำหรับ Linux x86-64 และใช้โฟลเดอร์ `backend/data/videos` ร่วมกับ Go หากกำหนด `VIDEO_UPLOAD_DIR` เอง ให้ตั้ง `AI_VIDEO_DIR` เป็นพาธเต็มของโฟลเดอร์เดียวกันก่อนเปิด Compose ครั้งถัดไปใช้ `docker compose up -d` เพื่อเปิดฐานข้อมูลและ worker พร้อมกัน รวมถึงสร้างฐานข้อมูล `dashcam_patrol_test` สำหรับ Go tests และ E2E ถ้ายังไม่มี ดูผลในเมนู **สถานะ AI** ของแอดมิน

## รันเว็บที่ build แล้ว

รัน `npm run build` ใน `frontend/` แล้วตั้ง environment variable `FRONTEND_DIR` ให้ชี้ไปที่ `frontend/dist` ก่อนเปิด Go server ตัวอย่างนี้ใช้ PowerShell จากรากโปรเจกต์

```powershell
Set-Location frontend
npm run build
Set-Location ../backend
$env:FRONTEND_DIR = '../frontend/dist'
go run ./cmd/server
```

Go จะเสิร์ฟหน้าเว็บและ `/api/...` จาก origin เดียวกัน ลองเปิดหรือรีเฟรช `http://localhost:8000/live-map` ได้เลย หากนำขึ้นโฮสต์ ให้ตั้ง `FRONTEND_DIR` เป็นพาธของโฟลเดอร์ build บนเครื่องนั้น

## API ตอนนี้

| Method | Path | ใช้กับหน้า |
|---|---|---|
| GET | `/api/health` | – |
| GET | `/api/risk-reports` | RiskReports (ยังคืนข้อมูลว่าง) |
| GET | `/api/live-map` | LiveMap หลังล็อกอิน (คืนจุดเสี่ยงที่ยืนยันแล้วจากฐานข้อมูล) |

รายละเอียดเพิ่มเติม: [frontend/README.md](frontend/README.md), [backend/README.md](backend/README.md)

## ทำงานร่วมกัน

อ่าน [CONTRIBUTING.md](CONTRIBUTING.md) ก่อนเริ่มแก้โค้ด

## ข้อห้าม

ห้าม commit วิดีโอ ภาพจากกล้อง ข้อมูล GIS หรือข้อมูลของ กฟภ. ให้เก็บในโฟลเดอร์ `data/` ซึ่งถูกกันไว้ใน `.gitignore` แล้ว

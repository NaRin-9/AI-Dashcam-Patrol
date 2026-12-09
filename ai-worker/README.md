# Worker ประมวลผลวิดีโอ

PostgreSQL ทำงานใน Docker ตาม docker-compose.yml ส่วน Python worker รันบนเครื่องที่มี NVIDIA GPU และใช้โฟลเดอร์วิดีโอเดียวกับ Go API

1. เปิด PostgreSQL ด้วย docker compose up -d postgres และเริ่ม Go API ตาม backend/README.md เพื่อสร้างตาราง
2. ใช้ Python environment ที่มี PyTorch รุ่น CUDA ตรงกับเครื่อง แล้วติดตั้ง requirements.txt ของ worker
3. Worker โหลดน้ำหนักทั้งสี่ชุดและโค้ด Depth Anything จาก ai-worker/weights ตามค่าเริ่มต้น หากกำหนด AI_MODEL_DIR เอง ตัวแปรนี้จะเลือกโฟลเดอร์โมเดลอื่นที่มีโครงสร้างเดียวกัน
4. เปิด PowerShell ในโฟลเดอร์ `ai-worker` แล้วรันคำสั่งด้านล่าง ตัวเรียกใช้ Python environment ที่เปิดใช้งานอยู่ หรือใช้ environment ของเครื่องทดลองเป็นค่าเริ่มต้น

```powershell
.\run-ai.cmd
```

Worker อ่านค่า DB_* และ VIDEO_UPLOAD_DIR จาก backend/.env และ environment ของ process การเชื่อมจากเครื่อง host ใช้พอร์ตที่ Compose publish (ค่าเริ่มต้น localhost:5432) ใช้ --once เพื่อรับงานไม่เกินหนึ่งคลิปแล้วออก โหมดปกติวนอ่านคิว ใช้ PostgreSQL advisory lock จำกัดหนึ่ง worker ต่อฐานข้อมูล หาก process หยุดกลางงาน worker ที่เริ่มใหม่จะประมวลผลรายการ processing ต่อจากไฟล์ต้นฉบับ

ผลรุ่น overlap-near-v1 ใช้หนึ่ง detection ต่อพุ่มที่ตรวจซ้ำในหนึ่งวินาที และหนึ่ง JPEG ต่อแท็ก wire หรือ pole เก็บภายใต้ VIDEO_UPLOAD_DIR/frames/ สถานะวิดีโอและผลตรวจบันทึกใน transaction เดียวเมื่อประมวลผลสำเร็จ บันทึกพิกัดรถจาก OCR ของเฟรมหลัก (รูปแบบ E/W และ N/S ทศนิยมสี่ตำแหน่ง) เวลาแสดงบนกล้องตีความเป็น UTC+7 หากไม่มีพิกัด ผู้ตรวจกรอกเองได้ในหน้า Reviews ระดับความเสี่ยงเริ่มต้นเป็น pending


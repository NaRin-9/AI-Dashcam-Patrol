# Worker ประมวลผลวิดีโอ

PostgreSQL ทำงานใน Docker ตาม docker-compose.yml ส่วน Python worker ใช้โฟลเดอร์วิดีโอเดียวกับ Go API เมื่อ PyTorch ใช้ CUDA ได้ worker จะเลือก NVIDIA GPU หากใช้ CUDA ไม่ได้ worker จะเลือก CPU โดยอัตโนมัติ

1. เปิด PostgreSQL ด้วย docker compose up -d postgres และเริ่ม Go API ตาม backend/README.md เพื่อสร้างตาราง
2. เปิด Python environment สำหรับ worker และติดตั้ง requirements.txt หากต้องการใช้ NVIDIA GPU ให้ติดตั้ง PyTorch ที่รองรับ CUDA ของเครื่อง
3. Worker โหลดน้ำหนักทั้งสี่ชุดและโค้ด Depth Anything จาก ai-worker/weights ตามค่าเริ่มต้น หากกำหนด AI_MODEL_DIR เอง ตัวแปรนี้จะเลือกโฟลเดอร์โมเดลอื่นที่มีโครงสร้างเดียวกัน
4. เปิด PowerShell ในโฟลเดอร์ `ai-worker` แล้วรันคำสั่งด้านล่าง ตัวเรียกใช้ Python environment ที่เปิดใช้งานอยู่ หรือใช้ environment ของเครื่องทดลองเป็นค่าเริ่มต้น

```powershell
.\run-ai.cmd
```

เริ่มหรือรีสตาร์ต Go API รุ่นนี้ก่อนเปิด worker เพื่อให้ระบบสร้างตารางสถานะ ในหน้าเว็บ บัญชี admin เปิดเมนู **สถานะ AI** เพื่อดูอุปกรณ์ ขั้นตอนที่ worker รายงาน ชื่อวิดีโอปัจจุบัน และจำนวนคลิปที่รอในคิว หน้านี้โหลดข้อมูลเมื่อเปิดหน้า กด **รีเฟรชสถานะ** เมื่อต้องการดูข้อมูลล่าสุด

Worker อ่านค่า DB_* และ VIDEO_UPLOAD_DIR จาก backend/.env และ environment ของ process การเชื่อมจากเครื่อง host ใช้พอร์ตที่ Compose publish (ค่าเริ่มต้น localhost:5432) ใช้ --once เพื่อรับงานไม่เกินหนึ่งคลิปแล้วออก โหมดปกติวนอ่านคิว ใช้ PostgreSQL advisory lock จำกัดหนึ่ง worker ต่อฐานข้อมูล หาก process หยุดกลางงาน worker ที่เริ่มใหม่จะประมวลผลรายการ processing ต่อจากไฟล์ต้นฉบับ

ผลรุ่น overlap-near-v1 ใช้หนึ่ง detection ต่อพุ่มที่ตรวจซ้ำในหนึ่งวินาที และหนึ่ง JPEG ต่อแท็ก wire หรือ pole เก็บภายใต้ VIDEO_UPLOAD_DIR/frames/ สถานะวิดีโอและผลตรวจบันทึกใน transaction เดียวเมื่อประมวลผลสำเร็จ บันทึกพิกัดรถจาก OCR ของเฟรมหลัก (รูปแบบ E/W และ N/S ทศนิยมสี่ตำแหน่ง) เวลาแสดงบนกล้องตีความเป็น UTC+7 หากไม่มีพิกัด ผู้ตรวจกรอกเองได้ในหน้า Reviews ระดับความเสี่ยงเริ่มต้นเป็น pending


package services

import "sync"

// NotificationEvent คือ event ที่ส่งผ่าน SSE ไปยังผู้ใช้ที่เกี่ยวข้อง
type NotificationEvent struct {
	ID   string
	Type string
	Data any
}

// NotificationHub จัดการ connection ของผู้ใช้แต่ละคนแบบ in-memory
type NotificationHub struct {
	mu      sync.RWMutex
	clients map[string]map[chan NotificationEvent]struct{}
}

func NewNotificationHub() *NotificationHub {
	return &NotificationHub{clients: make(map[string]map[chan NotificationEvent]struct{})}
}

func (h *NotificationHub) Subscribe(userID string) (<-chan NotificationEvent, func()) {
	ch := make(chan NotificationEvent, 8)
	h.mu.Lock()
	if h.clients[userID] == nil {
		h.clients[userID] = make(map[chan NotificationEvent]struct{})
	}
	h.clients[userID][ch] = struct{}{}
	h.mu.Unlock()

	return ch, func() {
		h.mu.Lock()
		if clients := h.clients[userID]; clients != nil {
			delete(clients, ch)
			if len(clients) == 0 {
				delete(h.clients, userID)
			}
		}
		h.mu.Unlock()
		close(ch)
	}
}

func (h *NotificationHub) Publish(userID string, event NotificationEvent) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for ch := range h.clients[userID] {
		select {
		case ch <- event:
		default:
			// ไม่บล็อก request หลัก หาก client อ่าน event ไม่ทัน
		}
	}
}

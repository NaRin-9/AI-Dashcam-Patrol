package controllers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"ai-dashcam-patrol/backend/internal/middleware"
	"ai-dashcam-patrol/backend/internal/services"
)

type NotificationsController struct {
	hub *services.NotificationHub
}

func NewNotificationsController(hub *services.NotificationHub) *NotificationsController {
	return &NotificationsController{hub: hub}
}

// Stream เปิด connection สำหรับรับการแจ้งเตือนใหม่แบบ Server-Sent Events
func (ctrl *NotificationsController) Stream(c *gin.Context) {
	user := middleware.GetCurrentUser(c)
	events, unsubscribe := ctrl.hub.Subscribe(user.ID)
	defer unsubscribe()

	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")

	flusher, ok := c.Writer.(http.Flusher)
	if !ok {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "streaming is not supported"})
		return
	}

	fmt.Fprint(c.Writer, ": connected\n\n")
	flusher.Flush()

	keepAlive := time.NewTicker(25 * time.Second)
	defer keepAlive.Stop()

	for {
		select {
		case <-c.Request.Context().Done():
			return
		case event, open := <-events:
			if !open {
				return
			}
			payload, err := json.Marshal(event.Data)
			if err != nil {
				continue
			}
			if event.ID != "" {
				fmt.Fprintf(c.Writer, "id: %s\n", event.ID)
			}
			if event.Type != "" {
				fmt.Fprintf(c.Writer, "event: %s\n", event.Type)
			}
			fmt.Fprintf(c.Writer, "data: %s\n\n", payload)
			flusher.Flush()
		case <-keepAlive.C:
			fmt.Fprint(c.Writer, ": ping\n\n")
			flusher.Flush()
		}
	}
}

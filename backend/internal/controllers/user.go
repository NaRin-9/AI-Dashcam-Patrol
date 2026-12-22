// controllers/user: จัดการ endpoint เกี่ยวกับข้อมูลผู้ใช้
package controllers

import (
	"bytes"
	"errors"
	"image/jpeg"
	"net/http"

	"github.com/gin-gonic/gin"

	"ai-dashcam-patrol/backend/internal/entities/user"
	"ai-dashcam-patrol/backend/internal/middleware"
	"ai-dashcam-patrol/backend/internal/services"
)

// UserController จัดการ endpoint สำหรับ user management
type UserController struct {
	userService *services.UserService
}

// NewUserController สร้าง UserController ใหม่
func NewUserController(userService *services.UserService) *UserController {
	return &UserController{userService: userService}
}

// GetProfile ดึงโปรไฟล์ตัวเอง: GET /api/users/me
func (ctrl *UserController) GetProfile(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)
	user, err := ctrl.userService.GetByID(c.Request.Context(), currentUser.ID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}
	avatar, err := ctrl.userService.GetProfileAvatar(c.Request.Context(), currentUser.ID)
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดรูปโปรไฟล์ไม่สำเร็จ"})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, gin.H{"user": user, "avatar": avatar})
}

func (ctrl *UserController) UpdateProfileAvatar(c *gin.Context) {
	const maxAvatarBytes = 160 * 1024
	const avatarSize = 256
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 224*1024)
	var req struct {
		Avatar []byte `json:"avatar"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || len(req.Avatar) == 0 || len(req.Avatar) > maxAvatarBytes {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ไฟล์รูปโปรไฟล์ไม่ถูกต้องหรือมีขนาดใหญ่เกินไป"})
		return
	}
	config, err := jpeg.DecodeConfig(bytes.NewReader(req.Avatar))
	if err != nil || config.Width != avatarSize || config.Height != avatarSize {
		c.JSON(http.StatusBadRequest, gin.H{"error": "รูปโปรไฟล์ต้องเป็น JPEG ขนาด 256 × 256 พิกเซล"})
		return
	}
	if _, err := jpeg.Decode(bytes.NewReader(req.Avatar)); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ไม่สามารถอ่านรูปโปรไฟล์ได้"})
		return
	}
	currentUser := middleware.GetCurrentUser(c)
	if err := ctrl.userService.UpdateProfileAvatar(c.Request.Context(), currentUser.ID, req.Avatar); err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกรูปโปรไฟล์ไม่สำเร็จ"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"updated": true})
}

// UpdateProfile อัปเดตโปรไฟล์ตัวเอง: PUT /api/users/me
func (ctrl *UserController) UpdateProfile(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)

	var req user.UpdateContactRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาตรวจสอบอีเมลและความยาวของเบอร์โทรศัพท์"})
		return
	}
	if req.OfficePhone == nil && req.MobilePhone == nil && req.Email == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาระบุข้อมูลติดต่อที่ต้องการแก้ไข"})
		return
	}

	user, err := ctrl.userService.UpdateProfile(c.Request.Context(), currentUser.ID, req)
	if errors.Is(err, services.ErrContactEmailInUse) {
		c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
		return
	}
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกข้อมูลติดต่อไม่สำเร็จ"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

func (ctrl *UserController) GetNotificationPreferences(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)
	enabled, err := ctrl.userService.GetVideoUploadPreference(c.Request.Context(), currentUser.ID)
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดการตั้งค่าการแจ้งเตือนไม่สำเร็จ"})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, gin.H{"videoUploads": enabled})
}

func (ctrl *UserController) UpdateNotificationPreferences(c *gin.Context) {
	var req struct {
		VideoUploads *bool `json:"videoUploads" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาระบุสถานะการแจ้งเตือน"})
		return
	}
	currentUser := middleware.GetCurrentUser(c)
	enabled, err := ctrl.userService.UpdateVideoUploadPreference(c.Request.Context(), currentUser.ID, *req.VideoUploads)
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกการตั้งค่าการแจ้งเตือนไม่สำเร็จ"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"videoUploads": enabled})
}

// ChangePassword เปลี่ยนรหัสผ่าน: PUT /api/users/me/password
func (ctrl *UserController) ChangePassword(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)

	var req user.ChangePasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณากรอกรหัสผ่านปัจจุบันและรหัสใหม่อย่างน้อย 8 ตัวอักษร"})
		return
	}
	if len(req.NewPassword) > 72 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "รหัสผ่านใหม่ต้องมีขนาดไม่เกิน 72 ไบต์"})
		return
	}

	keepRefreshToken, _ := c.Cookie("refresh_token")
	if err := ctrl.userService.ChangePassword(c.Request.Context(), currentUser.ID, req, keepRefreshToken); err != nil {
		if errors.Is(err, services.ErrCurrentPassword) {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "เปลี่ยนรหัสผ่านไม่สำเร็จ"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "password changed"})
}

// ListUsers ดึงข้อมูล user ทั้งหมด (admin+): GET /api/users
func (ctrl *UserController) ListUsers(c *gin.Context) {
	users, err := ctrl.userService.GetAll(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "cannot list users"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"users": users})
}

// AdminCreateUser admin/superadmin สร้างผู้ใช้ใหม่: POST /api/users
func (ctrl *UserController) AdminCreateUser(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)

	var req user.AdminCreateUserRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ข้อมูลผู้ใช้ไม่ถูกต้อง"})
		return
	}
	if len(req.Password) > 72 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "รหัสผ่านต้องมีขนาดไม่เกิน 72 ไบต์"})
		return
	}

	newUser, err := ctrl.userService.AdminCreateUser(c.Request.Context(), currentUser, req)
	if err != nil {
		replyUserAdminError(c, err)
		return
	}
	c.JSON(http.StatusCreated, gin.H{"user": newUser})
}

// GetUser ดึงข้อมูล user ตาม id (admin+): GET /api/users/:id
func (ctrl *UserController) GetUser(c *gin.Context) {
	id := c.Param("id")
	user, err := ctrl.userService.GetByID(c.Request.Context(), id)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

// AdminUpdateUser admin อัปเดตข้อมูล user: PUT /api/users/:id
func (ctrl *UserController) AdminUpdateUser(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)
	targetID := c.Param("id")

	var req user.UpdateUserRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ข้อมูลผู้ใช้ไม่ถูกต้อง"})
		return
	}

	user, err := ctrl.userService.AdminUpdateUser(c.Request.Context(), currentUser, targetID, req)
	if err != nil {
		replyUserAdminError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

// AdminChangeRole เปลี่ยน role ของ user: PUT /api/users/:id/role
func (ctrl *UserController) AdminChangeRole(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)
	targetID := c.Param("id")

	var req user.AdminChangeRoleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ข้อมูลสิทธิ์ไม่ถูกต้อง"})
		return
	}

	user, err := ctrl.userService.AdminChangeRole(c.Request.Context(), currentUser, targetID, req)
	if err != nil {
		replyUserAdminError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

// AdminDeleteUser soft-delete user: DELETE /api/users/:id
func (ctrl *UserController) AdminDeleteUser(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)
	targetID := c.Param("id")

	if err := ctrl.userService.AdminDeleteUser(c.Request.Context(), currentUser, targetID); err != nil {
		replyUserAdminError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "user deactivated"})
}

func replyUserAdminError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, services.ErrSuperadminRequired):
		c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
	case errors.Is(err, services.ErrUserNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
	case errors.Is(err, services.ErrUsernameTaken), errors.Is(err, services.ErrEmailInUse):
		c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
	case errors.Is(err, services.ErrInvalidRole), errors.Is(err, services.ErrLastSuperadmin), errors.Is(err, services.ErrInvalidDepartment), errors.Is(err, services.ErrPasswordTooLong):
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
	default:
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "จัดการข้อมูลผู้ใช้ไม่สำเร็จ"})
	}
}

// ListRoles ดึงรายการ role ทั้งหมด (admin+): GET /api/roles
func (ctrl *UserController) ListRoles(c *gin.Context) {
	roles, err := ctrl.userService.GetRoles(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "cannot list roles"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"roles": roles})
}

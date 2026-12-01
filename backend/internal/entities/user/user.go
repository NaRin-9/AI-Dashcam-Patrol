package user

import "time"

// User ข้อมูลผู้ใช้ในระบบ
type User struct {
	ID             string    `json:"id"`
	Username       string    `json:"username"`
	Email          string    `json:"email"`
	FirstName      string    `json:"firstName"`
	LastName       string    `json:"lastName"`
	DepartmentID   *int      `json:"departmentId"`
	DepartmentName string    `json:"department"`
	EmployeeCode   string    `json:"employeeCode,omitempty"`
	JobTitle       string    `json:"jobTitle,omitempty"`
	UtilityRegion  string    `json:"utilityRegion,omitempty"`
	Province       string    `json:"province,omitempty"`
	OfficePhone    string    `json:"officePhone,omitempty"`
	MobilePhone    string    `json:"mobilePhone,omitempty"`
	PasswordHash   string    `json:"-"`
	RoleID         int       `json:"roleId"`
	RoleName       string    `json:"role"`
	IsActive       bool      `json:"isActive"`
	CreatedAt      time.Time `json:"createdAt"`
	UpdatedAt      time.Time `json:"updatedAt"`
}

type UpdateContactRequest struct {
	OfficePhone *string `json:"officePhone" binding:"omitempty,max=64"`
	MobilePhone *string `json:"mobilePhone" binding:"omitempty,max=64"`
	Email       *string `json:"email" binding:"omitempty,email,max=255"`
}

// UpdateUserRequest คำขออัปเดตข้อมูลผู้ใช้โดยผู้ดูแลระบบ
type UpdateUserRequest struct {
	Username     *string `json:"username" binding:"omitempty,min=3,max=100"`
	Email        *string `json:"email" binding:"omitempty,email"`
	FirstName    *string `json:"firstName"`
	LastName     *string `json:"lastName"`
	DepartmentID *int    `json:"departmentId"`
	IsActive     *bool   `json:"isActive"`
}

// ChangePasswordRequest คำขอเปลี่ยนรหัสผ่าน
type ChangePasswordRequest struct {
	OldPassword string `json:"oldPassword" binding:"required"`
	NewPassword string `json:"newPassword" binding:"required,min=8"`
}

// AdminChangeRoleRequest คำขอเปลี่ยนบทบาทโดย admin
type AdminChangeRoleRequest struct {
	RoleID int `json:"roleId" binding:"required"`
}

// AdminCreateUserRequest คำขอสร้างผู้ใช้ใหม่โดย admin/superadmin
type AdminCreateUserRequest struct {
	Username     string `json:"username" binding:"required,min=3,max=100"`
	Email        string `json:"email" binding:"required,email"`
	FirstName    string `json:"firstName"`
	LastName     string `json:"lastName"`
	DepartmentID *int   `json:"departmentId"`
	Password     string `json:"password" binding:"required,min=8"`
	RoleID       int    `json:"roleId" binding:"required"`
}

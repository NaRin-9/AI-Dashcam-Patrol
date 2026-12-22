package routes_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"net/http"
	"strings"
	"testing"

	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/entities/department"
	"ai-dashcam-patrol/backend/internal/entities/user"

	"github.com/google/uuid"
)

func makeTestJPEG(t *testing.T, width, height int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			img.Set(x, y, color.RGBA{R: 120, G: 180, B: 220, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 80}); err != nil {
		t.Fatalf("encode test jpeg: %v", err)
	}
	return buf.Bytes()
}

func TestDepartmentCRUDAndSetNullThroughRouter(t *testing.T) {
	db := openTestDB(t)
	regular := seedUser(t, db, "user")
	admin := seedUser(t, db, "admin")
	superadmin := seedUser(t, db, "superadmin")
	router, _ := newTestRouter(t, db, t.TempDir())

	userBearer := signBearer(t, regular.ID, regular.Role)
	adminBearer := signBearer(t, admin.ID, admin.Role)
	superBearer := signBearer(t, superadmin.ID, superadmin.Role)

	deptName := "IT Dept " + uuid.NewString()[:8]
	// Regular user cannot create departments.
	if rec := doJSONRequest(t, router, http.MethodPost, "/api/departments", department.CreateDepartmentRequest{
		Name: deptName,
	}, userBearer); rec.Code != http.StatusForbidden {
		t.Fatalf("user create department: got %d, want 403", rec.Code)
	}

	// Admin creates department.
	createRec := doJSONRequest(t, router, http.MethodPost, "/api/departments", department.CreateDepartmentRequest{
		Name:        deptName,
		Description: "initial description",
	}, adminBearer)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create department: got %d body=%s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		Department department.Department `json:"department"`
	}
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil || created.Department.ID == 0 {
		t.Fatalf("decode created department: err=%v body=%s", err, createRec.Body.String())
	}
	deptID := created.Department.ID
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM departments WHERE id = $1`, deptID)
	})

	// Assign seeded user to the department.
	if _, err := db.Exec(`UPDATE users SET department_id = $1 WHERE id = $2`, deptID, regular.ID); err != nil {
		t.Fatalf("assign department to user: %v", err)
	}

	// Superadmin updates department via /api/admin/departments/:id alias.
	updatedName := deptName + " Updated"
	updateRec := doJSONRequest(t, router, http.MethodPut, fmt.Sprintf("/api/admin/departments/%d", deptID), map[string]any{
		"name":        updatedName,
		"description": "updated description",
	}, superBearer)
	if updateRec.Code != http.StatusOK {
		t.Fatalf("update department: got %d body=%s", updateRec.Code, updateRec.Body.String())
	}

	// GET confirms updated name.
	getRec := doJSONRequest(t, router, http.MethodGet, fmt.Sprintf("/api/departments/%d", deptID), nil, userBearer)
	if getRec.Code != http.StatusOK {
		t.Fatalf("get department: got %d body=%s", getRec.Code, getRec.Body.String())
	}
	var gotDept struct {
		Department department.Department `json:"department"`
	}
	if err := json.Unmarshal(getRec.Body.Bytes(), &gotDept); err != nil || gotDept.Department.Name != updatedName {
		t.Fatalf("unexpected department after update: err=%v got=%+v", err, gotDept.Department)
	}

	// Admin deletes department; user's department_id must become NULL (ON DELETE SET NULL).
	delRec := doJSONRequest(t, router, http.MethodDelete, fmt.Sprintf("/api/departments/%d", deptID), nil, adminBearer)
	if delRec.Code != http.StatusOK {
		t.Fatalf("delete department: got %d body=%s", delRec.Code, delRec.Body.String())
	}
	if afterGet := doJSONRequest(t, router, http.MethodGet, fmt.Sprintf("/api/departments/%d", deptID), nil, userBearer); afterGet.Code != http.StatusNotFound {
		t.Fatalf("get deleted department: got %d, want 404", afterGet.Code)
	}
	var isNull bool
	if err := db.QueryRow(`SELECT department_id IS NULL FROM users WHERE id = $1`, regular.ID).Scan(&isNull); err != nil || !isNull {
		t.Fatalf("expected users.department_id to be NULL after department delete: isNull=%v err=%v", isNull, err)
	}
}

func TestAdminUserManagementCRUDThroughRouter(t *testing.T) {
	db := openTestDB(t)
	regular := seedUser(t, db, "user")
	admin := seedUser(t, db, "admin")
	superadmin := seedUser(t, db, "superadmin")
	router, _ := newTestRouter(t, db, t.TempDir())

	userBearer := signBearer(t, regular.ID, regular.Role)
	adminBearer := signBearer(t, admin.ID, admin.Role)
	superBearer := signBearer(t, superadmin.ID, superadmin.Role)

	// Regular user cannot list users.
	if rec := doJSONRequest(t, router, http.MethodGet, "/api/users", nil, userBearer); rec.Code != http.StatusForbidden {
		t.Fatalf("user list /api/users: got %d, want 403", rec.Code)
	}

	var userRoleID, adminRoleID int
	if err := db.QueryRow(`SELECT id FROM roles WHERE name = 'user'`).Scan(&userRoleID); err != nil {
		t.Fatalf("lookup user role: %v", err)
	}
	if err := db.QueryRow(`SELECT id FROM roles WHERE name = 'admin'`).Scan(&adminRoleID); err != nil {
		t.Fatalf("lookup admin role: %v", err)
	}

	suffix := uuid.NewString()[:8]
	newUsername := "it_managed_" + suffix
	createRec := doJSONRequest(t, router, http.MethodPost, "/api/users", user.AdminCreateUserRequest{
		Username:  newUsername,
		Email:     newUsername + "@example.test",
		FirstName: "Managed",
		LastName:  "User",
		Password:  "ManagedPass123!",
		RoleID:    userRoleID,
	}, adminBearer)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("admin create user: got %d body=%s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		User user.User `json:"user"`
	}
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil || created.User.ID == "" {
		t.Fatalf("decode created user: err=%v body=%s", err, createRec.Body.String())
	}
	targetID := created.User.ID
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM refresh_tokens WHERE user_id = $1`, targetID)
		_, _ = db.Exec(`DELETE FROM users WHERE id = $1`, targetID)
	})

	// List via /api/admin/users alias includes the created user.
	listRec := doJSONRequest(t, router, http.MethodGet, "/api/admin/users", nil, adminBearer)
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /api/admin/users: got %d body=%s", listRec.Code, listRec.Body.String())
	}
	var listBody struct {
		Users []user.User `json:"users"`
	}
	if err := json.Unmarshal(listRec.Body.Bytes(), &listBody); err != nil {
		t.Fatalf("decode /api/admin/users: %v", err)
	}
	found := false
	for _, u := range listBody.Users {
		if u.ID == targetID {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("created user %s missing from /api/admin/users", targetID)
	}

	// Update user via /api/admin/users/:id alias.
	newFirst := "UpdatedFirst"
	updateRec := doJSONRequest(t, router, http.MethodPut, "/api/admin/users/"+targetID, user.UpdateUserRequest{
		FirstName: &newFirst,
	}, adminBearer)
	if updateRec.Code != http.StatusOK {
		t.Fatalf("admin update user: got %d body=%s", updateRec.Code, updateRec.Body.String())
	}

	// Superadmin changes role to admin via /api/users/:id/role.
	roleRec := doJSONRequest(t, router, http.MethodPut, "/api/users/"+targetID+"/role", user.AdminChangeRoleRequest{
		RoleID: adminRoleID,
	}, superBearer)
	if roleRec.Code != http.StatusOK {
		t.Fatalf("superadmin change role: got %d body=%s", roleRec.Code, roleRec.Body.String())
	}
	var dbRoleID int
	if err := db.QueryRow(`SELECT role_id FROM users WHERE id = $1`, targetID).Scan(&dbRoleID); err != nil || dbRoleID != adminRoleID {
		t.Fatalf("expected role_id=%d, got %d err=%v", adminRoleID, dbRoleID, err)
	}

	// Superadmin deactivates user via DELETE /api/admin/users/:id.
	delRec := doJSONRequest(t, router, http.MethodDelete, "/api/admin/users/"+targetID, nil, superBearer)
	if delRec.Code != http.StatusOK {
		t.Fatalf("delete user: got %d body=%s", delRec.Code, delRec.Body.String())
	}
	var isActive bool
	if err := db.QueryRow(`SELECT is_active FROM users WHERE id = $1`, targetID).Scan(&isActive); err != nil || isActive {
		t.Fatalf("expected user deactivated (is_active=false), got %v err=%v", isActive, err)
	}

	// Deactivated user remains visible in /api/admin/users with isActive=false so admins can reactivate them.
	listAfterDel := doJSONRequest(t, router, http.MethodGet, "/api/admin/users", nil, adminBearer)
	if listAfterDel.Code != http.StatusOK {
		t.Fatalf("GET /api/admin/users after deactivate: got %d body=%s", listAfterDel.Code, listAfterDel.Body.String())
	}
	if err := json.Unmarshal(listAfterDel.Body.Bytes(), &listBody); err != nil {
		t.Fatalf("decode /api/admin/users after deactivate: %v", err)
	}
	foundInactive := false
	for _, u := range listBody.Users {
		if u.ID == targetID && !u.IsActive {
			foundInactive = true
			break
		}
	}
	if !foundInactive {
		t.Fatalf("deactivated user %s missing or still active in /api/admin/users", targetID)
	}

	// Case-insensitive duplicate username or email returns 409 Conflict instead of 500.
	dupCaseRec := doJSONRequest(t, router, http.MethodPost, "/api/users", user.AdminCreateUserRequest{
		Username: strings.ToUpper(newUsername),
		Email:    "distinct_" + suffix + "@example.test",
		Password: "ManagedPass123!",
		RoleID:   userRoleID,
	}, adminBearer)
	if dupCaseRec.Code != http.StatusConflict {
		t.Fatalf("case-insensitive duplicate username: got %d, want 409 body=%s", dupCaseRec.Code, dupCaseRec.Body.String())
	}
}

func TestUserSelfManagementThroughRouter(t *testing.T) {
	db := openTestDB(t)
	router, _ := newTestRouter(t, db, t.TempDir())

	suffix := uuid.NewString()[:8]
	username := "it_self_" + suffix
	email := username + "@example.test"
	oldPassword := "SelfOldPass123!"
	newPassword := "SelfNewPass456!"

	regRec, regResp := registerUserViaRouter(t, router, username, email, oldPassword)
	if regRec.Code != http.StatusCreated {
		t.Fatalf("register: got %d body=%s", regRec.Code, regRec.Body.String())
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM refresh_tokens WHERE user_id = $1`, regResp.User.ID)
		_, _ = db.Exec(`DELETE FROM users WHERE id = $1`, regResp.User.ID)
	})
	bearer := "Bearer " + regResp.AccessToken

	// GET /api/users/me returns current profile.
	meRec := doJSONRequest(t, router, http.MethodGet, "/api/users/me", nil, bearer)
	if meRec.Code != http.StatusOK {
		t.Fatalf("GET /api/users/me: got %d body=%s", meRec.Code, meRec.Body.String())
	}

	// PUT /api/users/me updates contact info.
	officePhone, mobilePhone := "021234567", "0891234567"
	updRec := doJSONRequest(t, router, http.MethodPut, "/api/users/me", user.UpdateContactRequest{
		OfficePhone: &officePhone,
		MobilePhone: &mobilePhone,
	}, bearer)
	if updRec.Code != http.StatusOK {
		t.Fatalf("PUT /api/users/me: got %d body=%s", updRec.Code, updRec.Body.String())
	}
	var gotOffice, gotMobile string
	if err := db.QueryRow(`SELECT office_phone, mobile_phone FROM users WHERE id = $1`, regResp.User.ID).Scan(&gotOffice, &gotMobile); err != nil {
		t.Fatalf("read contact info: %v", err)
	}
	if gotOffice != officePhone || gotMobile != mobilePhone {
		t.Fatalf("unexpected contact info: office=%q mobile=%q", gotOffice, gotMobile)
	}

	// PUT /api/users/me/avatar rejects invalid JPEG and accepts 256x256 JPEG.
	if badAvatar := doJSONRequest(t, router, http.MethodPut, "/api/users/me/avatar", map[string]any{
		"avatar": []byte("not-a-jpeg"),
	}, bearer); badAvatar.Code != http.StatusBadRequest {
		t.Fatalf("invalid avatar: got %d, want 400", badAvatar.Code)
	}
	avatarJPEG := makeTestJPEG(t, 256, 256)
	okAvatar := doJSONRequest(t, router, http.MethodPut, "/api/users/me/avatar", map[string]any{
		"avatar": avatarJPEG,
	}, bearer)
	if okAvatar.Code != http.StatusOK {
		t.Fatalf("valid avatar: got %d body=%s", okAvatar.Code, okAvatar.Body.String())
	}
	var hasAvatar bool
	if err := db.QueryRow(`SELECT avatar_jpeg IS NOT NULL FROM users WHERE id = $1`, regResp.User.ID).Scan(&hasAvatar); err != nil || !hasAvatar {
		t.Fatalf("expected avatar_jpeg saved in DB: hasAvatar=%v err=%v", hasAvatar, err)
	}

	// Notification preferences GET -> PUT(false) -> GET(false).
	prefGet1 := doJSONRequest(t, router, http.MethodGet, "/api/users/me/notification-preferences", nil, bearer)
	if prefGet1.Code != http.StatusOK {
		t.Fatalf("GET notification-preferences (1): got %d body=%s", prefGet1.Code, prefGet1.Body.String())
	}
	var prefBody struct {
		VideoUploads bool `json:"videoUploads"`
	}
	if err := json.Unmarshal(prefGet1.Body.Bytes(), &prefBody); err != nil || !prefBody.VideoUploads {
		t.Fatalf("expected default videoUploads=true: err=%v body=%s", err, prefGet1.Body.String())
	}
	prefPut := doJSONRequest(t, router, http.MethodPut, "/api/users/me/notification-preferences", map[string]any{
		"videoUploads": false,
	}, bearer)
	if prefPut.Code != http.StatusOK {
		t.Fatalf("PUT notification-preferences: got %d body=%s", prefPut.Code, prefPut.Body.String())
	}
	prefGet2 := doJSONRequest(t, router, http.MethodGet, "/api/users/me/notification-preferences", nil, bearer)
	if err := json.Unmarshal(prefGet2.Body.Bytes(), &prefBody); err != nil || prefBody.VideoUploads {
		t.Fatalf("expected updated videoUploads=false: err=%v body=%s", err, prefGet2.Body.String())
	}

	// Change password rejects wrong current password, accepts valid one, and updates login credential.
	if badPwd := doJSONRequest(t, router, http.MethodPut, "/api/users/me/password", user.ChangePasswordRequest{
		OldPassword: "WrongPassword123!",
		NewPassword: newPassword,
	}, bearer); badPwd.Code != http.StatusBadRequest {
		t.Fatalf("wrong old password: got %d, want 400", badPwd.Code)
	}
	if okPwd := doJSONRequest(t, router, http.MethodPut, "/api/users/me/password", user.ChangePasswordRequest{
		OldPassword: oldPassword,
		NewPassword: newPassword,
	}, bearer); okPwd.Code != http.StatusOK {
		t.Fatalf("change password: got %d body=%s", okPwd.Code, okPwd.Body.String())
	}
	if oldLogin := doJSONRequest(t, router, http.MethodPost, "/api/auth/login", auth.LoginRequest{
		Username: username,
		Password: oldPassword,
	}, ""); oldLogin.Code != http.StatusUnauthorized {
		t.Fatalf("login with old password: got %d, want 401", oldLogin.Code)
	}
	if newLogin := doJSONRequest(t, router, http.MethodPost, "/api/auth/login", auth.LoginRequest{
		Username: username,
		Password: newPassword,
	}, ""); newLogin.Code != http.StatusOK {
		t.Fatalf("login with new password: got %d body=%s", newLogin.Code, newLogin.Body.String())
	}
}

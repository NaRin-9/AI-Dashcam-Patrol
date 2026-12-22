package database

import (
	"database/sql"
	"fmt"

	"golang.org/x/crypto/bcrypt"
)

// SeedDemoAccounts creates missing local demo users without changing existing accounts.
func SeedDemoAccounts(db *sql.DB, password string) error {
	if len(password) < 8 || len(password) > 72 {
		return fmt.Errorf("DEV_DEMO_PASSWORD must be between 8 and 72 bytes")
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, role := range []string{"user", "admin", "superadmin"} {
		username := "demo_" + role
		hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
		if err != nil {
			return err
		}
		_, err = tx.Exec(`INSERT INTO users (username, email, password_hash, role_id)
			VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = $4))
			ON CONFLICT (username) DO NOTHING`, username, username+"@example.test", string(hash), role)
		if err != nil {
			return fmt.Errorf("seed %s: %w", username, err)
		}
	}
	return tx.Commit()
}

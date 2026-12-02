package auth

import (
	"context"
	"crypto/hmac"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNotFound           = errors.New("not found")
	ErrEmailTaken         = errors.New("email already registered")
	ErrGoogleLinkConflict = errors.New("Google account could not be linked")
)

// Postgres error code for a UNIQUE constraint violation.
const pgUniqueViolation = "23505"

type User struct {
	ID                   string    `json:"id"`
	Email                string    `json:"email"`
	CreatedAt            time.Time `json:"createdAt"`
	CanViewOtherVehicles bool      `json:"-"`
}

// Store is the database access for users, sessions and email authentication.
type Store struct {
	db *pgxpool.Pool
}

func NewStore(db *pgxpool.Pool) *Store {
	return &Store{db: db}
}

func (s *Store) CreateUser(ctx context.Context, email, passwordHash string) (User, error) {
	var u User
	err := s.db.QueryRow(ctx, `
		INSERT INTO users (email, password_hash)
		VALUES ($1, $2)
		RETURNING id, email, created_at`,
		email, passwordHash,
	).Scan(&u.ID, &u.Email, &u.CreatedAt)

	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation {
		return User{}, ErrEmailTaken
	}
	return u, err
}

// UserByEmail returns the user and their password hash, or an empty hash for a Google-only account.
func (s *Store) UserByEmail(ctx context.Context, email string) (User, string, error) {
	var u User
	var hash string
	err := s.db.QueryRow(ctx, `
		SELECT id, email, created_at, coalesce(password_hash, '')
		FROM users
		WHERE email = $1`,
		email,
	).Scan(&u.ID, &u.Email, &u.CreatedAt, &hash)

	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, "", ErrNotFound
	}
	return u, hash, err
}

// UserByGoogle signs in by Google's stable subject or creates a Google-only account.
// An email owned by an existing account requires separate proof of ownership.
func (s *Store) UserByGoogle(ctx context.Context, subject, email string) (User, error) {
	const bySubject = `
		SELECT id, email, created_at
		FROM users
		WHERE google_subject = $1`
	var u User
	err := s.db.QueryRow(ctx, bySubject, subject).Scan(&u.ID, &u.Email, &u.CreatedAt)
	if !errors.Is(err, pgx.ErrNoRows) {
		return u, err
	}

	err = s.db.QueryRow(ctx, `
		INSERT INTO users (email, email_verified_at, google_subject)
		VALUES ($1, now(), $2)
		ON CONFLICT DO NOTHING
		RETURNING id, email, created_at`, email, subject).Scan(&u.ID, &u.Email, &u.CreatedAt)
	if !errors.Is(err, pgx.ErrNoRows) {
		return u, err
	}

	// If another callback registered this subject concurrently, use its account.
	err = s.db.QueryRow(ctx, bySubject, subject).Scan(&u.ID, &u.Email, &u.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrEmailTaken
	}
	return u, err
}

// LinkGoogle attaches a Google subject to the existing account. Recheck the
// password hash in the update in case the password has changed since verification.
func (s *Store) LinkGoogle(ctx context.Context, user User, passwordHash, subject string) error {
	result, err := s.db.Exec(ctx, `
		UPDATE users
		SET google_subject = $4, updated_at = now()
		WHERE id = $1 AND email = $2 AND password_hash = $3
			AND (google_subject IS NULL OR google_subject = $4)`,
		user.ID, user.Email, passwordHash, subject,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation {
			return ErrGoogleLinkConflict
		}
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrGoogleLinkConflict
	}
	return nil
}

const insertSession = `INSERT INTO sessions (token_hash, user_id) VALUES ($1, $2)`

func (s *Store) CreateSession(ctx context.Context, tokenHash []byte, userID string) error {
	_, err := s.db.Exec(ctx, insertSession, tokenHash, userID)
	return err
}

// UserBySession returns the session's user and marks the session as seen.
func (s *Store) UserBySession(ctx context.Context, tokenHash []byte) (User, error) {
	var u User
	err := s.db.QueryRow(ctx, `
		WITH s AS (
			UPDATE sessions
			SET last_seen_at = now()
			WHERE token_hash = $1
			RETURNING user_id
		)
		SELECT u.id, u.email, u.created_at, u.can_view_other_vehicles
		FROM users u
		JOIN s ON s.user_id = u.id`,
		tokenHash,
	).Scan(&u.ID, &u.Email, &u.CreatedAt, &u.CanViewOtherVehicles)

	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

func (s *Store) DeleteSession(ctx context.Context, tokenHash []byte) error {
	_, err := s.db.Exec(ctx, `DELETE FROM sessions WHERE token_hash = $1`, tokenHash)
	return err
}

func (s *Store) createEmailLoginCode(ctx context.Context, email string, challengeHash, codeDigest []byte) error {
	result, err := s.db.Exec(ctx, `
		WITH expired AS (DELETE FROM email_login_codes WHERE expires_at <= now())
		INSERT INTO email_login_codes (challenge_hash, user_id, code_digest, expires_at)
		SELECT $2, id, $3, now() + $4 * interval '1 second'
		FROM users WHERE email = $1`,
		email, challengeHash, codeDigest, int64(emailCodeTTL.Seconds()),
	)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// redeemEmailLoginCode commits wrong attempts and consumes a correct code
// in the same transaction that creates the login session.
func (s *Store) redeemEmailLoginCode(ctx context.Context, challengeHash, codeDigest, sessionHash []byte) (User, error) {
	var user User
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		// UPDATE holds a row lock while comparing the digest and consuming
		// the code, so concurrent requests cannot each start a session.
		var userID string
		var expected []byte
		err := tx.QueryRow(ctx, `
			UPDATE email_login_codes
			SET attempts = attempts + 1
			WHERE challenge_hash = $1 AND attempts < $2 AND expires_at > clock_timestamp()
			RETURNING user_id, code_digest`,
			challengeHash, emailCodeMaxAttempts,
		).Scan(&userID, &expected)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if !hmac.Equal(expected, codeDigest) {
			return nil
		}
		if _, err := tx.Exec(ctx, `DELETE FROM email_login_codes WHERE challenge_hash = $1`, challengeHash); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, insertSession, sessionHash, userID); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT id, email, created_at FROM users WHERE id = $1`, userID).
			Scan(&user.ID, &user.Email, &user.CreatedAt)
	})
	if err != nil {
		return User{}, err
	}
	if user.ID == "" {
		return User{}, ErrNotFound
	}
	return user, nil
}

// CreatePasswordReset stores a new reset token and invalidates the user's
// earlier unused ones, so only the most recent email link works.
func (s *Store) CreatePasswordReset(ctx context.Context, tokenHash []byte, userID string, ttl time.Duration) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			DELETE FROM password_resets
			WHERE user_id = $1 AND used_at IS NULL`,
			userID,
		); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO password_resets (token_hash, user_id, expires_at)
			VALUES ($1, $2, now() + $3 * interval '1 second')`,
			tokenHash, userID, int64(ttl.Seconds()),
		)
		return err
	})
}

// ResetPassword consumes a valid reset token, sets the new password hash and
// ends all of the user's sessions. It returns ErrNotFound when the token is
// unknown, already used or expired.
func (s *Store) ResetPassword(ctx context.Context, tokenHash []byte, passwordHash string) (User, error) {
	var u User
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		// FOR UPDATE locks the row: two concurrent requests with the same
		// token cannot both succeed.
		var userID string
		err := tx.QueryRow(ctx, `
			SELECT user_id
			FROM password_resets
			WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
			FOR UPDATE`,
			tokenHash,
		).Scan(&userID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}

		if _, err := tx.Exec(ctx, `
			UPDATE password_resets SET used_at = now() WHERE token_hash = $1`,
			tokenHash,
		); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			DELETE FROM sessions WHERE user_id = $1`,
			userID,
		); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `
			UPDATE users
			SET password_hash = $2, updated_at = now()
			WHERE id = $1
			RETURNING id, email, created_at`,
			userID, passwordHash,
		).Scan(&u.ID, &u.Email, &u.CreatedAt)
	})
	return u, err
}

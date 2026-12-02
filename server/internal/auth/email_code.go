package auth

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"time"

	"github.com/DeviFox/carfolio/server/internal/httpx"
	"github.com/DeviFox/carfolio/server/internal/mailer"
)

const (
	emailCodeDigits      = 4
	emailCodeRange       = 10_000
	emailCodeTTL         = 10 * time.Minute
	emailCodeMaxAttempts = 5
	emailCodeInvalid     = "invalid or expired sign-in code"
)

func (h *Handler) requestEmailCode(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.emailCodeRequestIP.Allow(h.clientIP(r)) {
		httpx.Error(w, http.StatusTooManyRequests, "too many attempts, try again later")
		return
	}
	var in struct {
		Email string `json:"email"`
	}
	if err := httpx.ReadJSONWith(w, r, &in, httpx.ReadOptions{MaxBytes: 1024}); err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	email := normalizeEmail(in.Email)
	if msg := validateEmail(email); msg != "" {
		httpx.Error(w, http.StatusUnprocessableEntity, msg)
		return
	}
	if !h.emailCodeRequestAddr.Allow(email) {
		httpx.Error(w, http.StatusTooManyRequests, "too many attempts, try again later")
		return
	}
	challenge, challengeHash, err := newToken()
	if err != nil {
		h.serverError(w, "generate email code challenge", err)
		return
	}
	// Always return a random challenge. Database lookup and delivery run in the
	// background so the response cannot reveal whether the address is registered.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), sendMailTimeout)
	go func() {
		defer cancel()
		if err := h.sendEmailCode(ctx, email, challenge, challengeHash); err != nil {
			h.log.Error("sign-in code email failed", "err", err)
		}
	}()
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"challenge": challenge})
}

func (h *Handler) sendEmailCode(ctx context.Context, email, challenge string, challengeHash []byte) error {
	n, err := rand.Int(rand.Reader, big.NewInt(emailCodeRange))
	if err != nil {
		return fmt.Errorf("generate sign-in code: %w", err)
	}
	code := fmt.Sprintf("%0*d", emailCodeDigits, n.Int64())
	err = h.store.createEmailLoginCode(ctx, email, challengeHash, signInCodeDigest(challenge, code))
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("store sign-in code: %w", err)
	}
	return h.mailer.Send(ctx, mailer.Message{
		To:      email,
		Subject: "Код входа в Carvisio",
		Body: "Код для входа в Carvisio: " + code + "\n\n" +
			"Код действует 10 минут. Никому его не сообщайте.\n" +
			"Если вы не запрашивали код, проигнорируйте это письмо.",
	})
}

func (h *Handler) verifyEmailCode(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.emailCodeVerifyIP.Allow(h.clientIP(r)) {
		httpx.Error(w, http.StatusTooManyRequests, "too many attempts, try again later")
		return
	}
	var in struct {
		Challenge string `json:"challenge"`
		Code      string `json:"code"`
	}
	if err := httpx.ReadJSONWith(w, r, &in, httpx.ReadOptions{MaxBytes: 1024}); err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	if in.Challenge == "" || !validEmailCode(in.Code) {
		httpx.Error(w, http.StatusUnauthorized, emailCodeInvalid)
		return
	}
	sessionToken, sessionHash, err := newToken()
	if err != nil {
		h.serverError(w, "generate session token", err)
		return
	}
	user, err := h.store.redeemEmailLoginCode(r.Context(), hashToken(in.Challenge), signInCodeDigest(in.Challenge, in.Code), sessionHash)
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusUnauthorized, emailCodeInvalid)
		return
	}
	if err != nil {
		h.serverError(w, "verify email sign-in code", err)
		return
	}
	setSessionCookie(w, sessionToken, h.opts.SecureCookie)
	h.clearGoogleLinkCookie(w, r)
	httpx.WriteJSON(w, http.StatusOK, user)
}

func validEmailCode(code string) bool {
	if len(code) != emailCodeDigits {
		return false
	}
	for _, digit := range code {
		if digit < '0' || digit > '9' {
			return false
		}
	}
	return true
}

// The browser's high-entropy challenge is the HMAC key. Only its hash is
// persisted, so a database dump does not let someone brute-force short codes.
func signInCodeDigest(challenge, code string) []byte {
	mac := hmac.New(sha256.New, []byte(challenge))
	_, _ = mac.Write([]byte(code))
	return mac.Sum(nil)
}

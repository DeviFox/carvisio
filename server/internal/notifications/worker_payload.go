package notifications

import (
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"net/url"
	"sort"
	"strings"
)

func groupPayload(items []dueNotification, sub Subscription) Payload {
	item := items[0]
	if len(items) == 1 {
		return item.payload(sub)
	}

	ru := sub.Locale == "ru"
	keys := make([]string, len(items))
	for i, item := range items {
		keys[i] = item.kind + "/" + item.entityKey
	}
	sort.Strings(keys)
	digest := sha256.Sum256([]byte(strings.Join(keys, "\n")))
	details := make([]string, 0, 3)
	for _, item := range items[:2] {
		details = append(details, item.summary(ru))
	}
	if extra := len(items) - len(details); extra > 0 {
		if ru {
			details = append(details, fmt.Sprintf("Ещё %d", extra))
		} else {
			details = append(details, fmt.Sprintf("%d more", extra))
		}
	}
	count := fmt.Sprintf("%d reminders", len(items))
	if ru {
		count = pluralCount(len(items), "напоминание", "напоминания", "напоминаний")
	}
	return Payload{
		Title:          item.withVehicleName(count),
		Body:           strings.Join(details, " · "),
		URL:            item.link("attention", ""),
		Tag:            "group/" + base64.RawURLEncoding.EncodeToString(digest[:18]),
		InstallationID: sub.InstallationID,
	}
}

func (item dueNotification) payload(sub Subscription) Payload {
	title, detail, action := "", "", ""
	ru := sub.Locale == "ru"
	label := notificationLabel(item.label, 80)
	switch item.kind {
	case "plan":
		action = "plan"
		title, detail = label, planStatus(item.daysLeft, ru)
	case "replacement":
		action = "component"
		title, detail = item.replacementMessage(label, ru)
	case "mileage":
		action = "mileage"
		if ru {
			title, detail = "Пора обновить пробег", "Пробег давно не обновлялся."
			if item.mileageAgeDays != nil {
				detail = "Пробег не обновлялся " + pluralCount(*item.mileageAgeDays, "день", "дня", "дней") + "."
			}
		} else {
			title, detail = "Time to update mileage", "Mileage hasn’t been updated in a while."
			if item.mileageAgeDays != nil {
				detail = "Mileage hasn’t been updated for " + englishDays(*item.mileageAgeDays) + "."
			}
		}
	}
	return Payload{
		Title:          title,
		Body:           item.withVehicleName(detail),
		URL:            item.link(action, item.targetID),
		Tag:            item.kind + "/" + item.entityKey,
		InstallationID: sub.InstallationID,
	}
}

func (item dueNotification) link(action, target string) string {
	params := url.Values{"action": {action}}
	if item.accessID == "" {
		params.Set("id", item.vehicleID)
	} else {
		params.Set("family", item.accessID)
	}
	if target != "" {
		params.Set("target", target)
	}
	return "/car/?" + params.Encode()
}

func (item dueNotification) withVehicleName(detail string) string {
	if name := notificationLabel(item.vehicleName, 60); name != "" {
		return name + " · " + detail
	}
	return detail
}

func (item dueNotification) summary(ru bool) string {
	label := notificationLabel(item.label, 42)
	switch item.kind {
	case "plan":
		return label + " — " + strings.ToLower(planStatus(item.daysLeft, ru))
	case "replacement":
		if ru && item.overdue {
			return label + " — пора заменить"
		}
		if ru {
			return label + " — скоро замена"
		}
		if item.overdue {
			return label + " is due"
		}
		return label + " is due soon"
	}
	if ru {
		return "Обновите пробег"
	}
	return "Update mileage"
}

func planStatus(daysLeft *int, ru bool) string {
	if daysLeft == nil || *daysLeft > 0 {
		if ru {
			return "Запланировано на завтра"
		}
		return "Planned for tomorrow"
	}
	if *daysLeft == 0 {
		if ru {
			return "Запланировано на сегодня"
		}
		return "Planned for today"
	}
	if ru {
		return "Работа просрочена"
	}
	return "The work is overdue"
}

func (item dueNotification) replacementMessage(label string, ru bool) (string, string) {
	var title string
	switch {
	case ru && item.overdue:
		title = "Пора заменить: " + label
	case ru:
		title = "Скоро замена: " + label
	case item.overdue:
		title = label + " is due for replacement"
	default:
		title = label + " is due for replacement soon"
	}

	if item.daysLeft != nil && *item.daysLeft <= 0 {
		if *item.daysLeft == 0 {
			if ru {
				return title, "Срок замены сегодня"
			}
			return title, "Due today"
		}
		days := -*item.daysLeft
		if ru {
			return title, "Замена просрочена на " + pluralCount(days, "день", "дня", "дней") + "."
		}
		return title, "Replacement was due " + englishDays(days) + " ago"
	}
	if item.kmLeft != nil {
		if ru {
			switch {
			case *item.kmLeft < 0:
				return title, fmt.Sprintf("Замена просрочена на %d км.", -*item.kmLeft)
			case *item.kmLeft == 0:
				return title, "По пробегу уже пора менять."
			default:
				return title, fmt.Sprintf("Осталось %d км до замены.", *item.kmLeft)
			}
		}
		switch {
		case *item.kmLeft < 0:
			return title, fmt.Sprintf("Replacement is overdue by %d km.", -*item.kmLeft)
		case *item.kmLeft == 0:
			return title, "Replacement is due at the current mileage."
		default:
			return title, fmt.Sprintf("%d km left until replacement.", *item.kmLeft)
		}
	}

	if item.daysLeft != nil {
		days := *item.daysLeft
		if ru {
			return title, "До замены " + pluralCount(days, "день", "дня", "дней")
		}
		return title, "Due in " + englishDays(days)
	}
	return title, ""
}

func englishDays(days int) string {
	if days == 1 {
		return "1 day"
	}
	return fmt.Sprintf("%d days", days)
}

func pluralCount(n int, one, few, many string) string {
	unit := many
	if n%100 < 11 || n%100 > 14 {
		switch n % 10 {
		case 1:
			unit = one
		case 2, 3, 4:
			unit = few
		}
	}
	return fmt.Sprintf("%d %s", n, unit)
}

func notificationLabel(value string, limit int) string {
	label := strings.Join(strings.Fields(value), " ")
	for i := range label {
		if limit == 0 {
			return label[:i] + "…"
		}
		limit--
	}
	return label
}

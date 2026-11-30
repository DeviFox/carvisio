package garage

import (
	"encoding/json"
	"slices"
	"strings"
)

// Check both existing record ownership and all references in the submitted
// batch. UUID uniqueness is per owner, so an upsert can otherwise move a row
// from another car even when its new vehicleId points to the shared car.
func withinFamilyVehicle(id string, whole, car Garage, c Changes) bool {
	u, d := c.Upsert, c.Delete
	if c.Merge || len(d.Vehicles) > 0 {
		return false
	}
	for _, v := range u.Vehicles {
		if !strings.EqualFold(v.ID, id) {
			return false
		}
	}
	if !recordsInScope(whole.Systems, car.Systems, u.Systems, d.Systems, func(x System) string { return x.ID }) ||
		!recordsInScope(whole.Components, car.Components, u.Components, d.Components, func(x Component) string { return x.ID }) ||
		!recordsInScope(whole.InstalledParts, car.InstalledParts, u.InstalledParts, d.InstalledParts, func(x InstalledPart) string { return x.ID }) ||
		!recordsInScope(whole.Events, car.Events, u.Events, d.Events, func(x Event) string { return x.ID }) ||
		!recordsInScope(whole.MileageHistory, car.MileageHistory, u.MileageHistory, d.MileageHistory, func(x MileageEntry) string { return x.ID }) ||
		!recordsInScope(whole.Inspections, car.Inspections, u.Inspections, d.Inspections, func(x Inspection) string { return x.ID }) ||
		!recordsInScope(whole.Reminders, car.Reminders, u.Reminders, d.Reminders, func(x Reminder) string { return x.ID }) {
		return false
	}
	systems := recordIDs(car.Systems, u.Systems, func(x System) string { return x.ID })
	components := recordIDs(car.Components, u.Components, func(x Component) string { return x.ID })
	parts := recordIDs(car.InstalledParts, u.InstalledParts, func(x InstalledPart) string { return x.ID })
	for _, x := range u.Systems {
		if !strings.EqualFold(x.VehicleID, id) {
			return false
		}
	}
	for _, x := range u.Components {
		if !strings.EqualFold(x.VehicleID, id) || !systems[strings.ToLower(x.SystemID)] {
			return false
		}
	}
	for _, x := range u.InstalledParts {
		if !components[strings.ToLower(x.ComponentID)] {
			return false
		}
	}
	for _, x := range u.Inspections {
		if !components[strings.ToLower(x.ComponentID)] {
			return false
		}
	}
	for _, x := range u.Events {
		if !strings.EqualFold(x.VehicleID, id) || x.InstalledPartID != nil && !parts[strings.ToLower(*x.InstalledPartID)] {
			return false
		}
		for _, componentID := range x.ComponentIDs {
			if !components[strings.ToLower(componentID)] {
				return false
			}
		}
	}
	for _, x := range u.MileageHistory {
		if !strings.EqualFold(x.VehicleID, id) {
			return false
		}
	}
	for _, x := range u.Reminders {
		if !strings.EqualFold(x.VehicleID, id) || x.ComponentID != nil && !components[strings.ToLower(*x.ComponentID)] {
			return false
		}
	}
	return true
}

func recordIDs[T any](stored, upsert []T, key func(T) string) map[string]bool {
	ids := make(map[string]bool, len(stored)+len(upsert))
	for _, records := range [][]T{stored, upsert} {
		for _, record := range records {
			ids[strings.ToLower(key(record))] = true
		}
	}
	return ids
}

func recordsInScope[T any](whole, car, upsert []T, deleted []string, key func(T) string) bool {
	all := recordIDs(whole, nil, key)
	allowed := recordIDs(car, nil, key)
	for _, row := range upsert {
		id := strings.ToLower(key(row))
		if all[id] && !allowed[id] {
			return false
		}
	}
	for _, id := range deleted {
		id = strings.ToLower(id)
		if all[id] && !allowed[id] {
			return false
		}
	}
	return true
}

// Older data can contain cross-car foreign keys. Roll back if a cascade
// affected any record outside the shared car.
func outsideFamilyVehicle(whole, car Garage) []byte {
	outside := Garage{
		Vehicles:       outsideRecords(whole.Vehicles, car.Vehicles, func(x Vehicle) string { return x.ID }),
		Systems:        outsideRecords(whole.Systems, car.Systems, func(x System) string { return x.ID }),
		Components:     outsideRecords(whole.Components, car.Components, func(x Component) string { return x.ID }),
		InstalledParts: outsideRecords(whole.InstalledParts, car.InstalledParts, func(x InstalledPart) string { return x.ID }),
		Events:         outsideRecords(whole.Events, car.Events, func(x Event) string { return x.ID }),
		MileageHistory: outsideRecords(whole.MileageHistory, car.MileageHistory, func(x MileageEntry) string { return x.ID }),
		Inspections:    outsideRecords(whole.Inspections, car.Inspections, func(x Inspection) string { return x.ID }),
		Reminders:      outsideRecords(whole.Reminders, car.Reminders, func(x Reminder) string { return x.ID }),
	}
	data, _ := json.Marshal(outside)
	return data
}

func outsideRecords[T any](whole, car []T, key func(T) string) []T {
	ids := recordIDs(car, nil, key)
	return slices.DeleteFunc(slices.Clone(whole), func(x T) bool { return ids[key(x)] })
}

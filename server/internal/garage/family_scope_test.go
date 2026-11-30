package garage

import (
	"bytes"
	"testing"
)

func TestFamilyVehicleChangeScope(t *testing.T) {
	const vehicle = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
	const other = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
	car := Garage{
		Vehicles:   []Vehicle{{ID: vehicle}},
		Systems:    []System{{ID: "family-system", VehicleID: vehicle}},
		Components: []Component{{ID: "family-component", SystemID: "family-system", VehicleID: vehicle}},
	}
	whole := car
	whole.Vehicles = []Vehicle{{ID: vehicle}, {ID: other}}
	whole.Systems = []System{car.Systems[0], {ID: "other-system", VehicleID: other}}
	whole.Components = []Component{car.Components[0], {ID: "other-component", SystemID: "other-system", VehicleID: other}}
	whole.Events = []Event{{ID: "other-event", VehicleID: other, ComponentIDs: []string{"family-component"}}}

	tests := []struct {
		name    string
		change  Changes
		allowed bool
	}{
		{"edit shared vehicle", Changes{Upsert: Garage{Vehicles: []Vehicle{{ID: vehicle}}}}, true},
		{"new linked records", Changes{Upsert: Garage{
			Systems:    []System{{ID: "new-system", VehicleID: vehicle}},
			Components: []Component{{ID: "new-component", SystemID: "new-system", VehicleID: vehicle}},
			Events:     []Event{{ID: "new-event", VehicleID: vehicle, ComponentIDs: []string{"new-component"}}},
		}}, true},
		{"delete shared journal record", Changes{Delete: IDs{Components: []string{"family-component"}}}, true},
		{"delete shared vehicle", Changes{Delete: IDs{Vehicles: []string{vehicle}}}, false},
		{"edit unrelated vehicle", Changes{Upsert: Garage{Vehicles: []Vehicle{{ID: other}}}}, false},
		{"move unrelated row using its existing ID", Changes{Upsert: Garage{Systems: []System{{ID: "OTHER-SYSTEM", VehicleID: vehicle}}}}, false},
		{"link unrelated component", Changes{Upsert: Garage{Events: []Event{{VehicleID: vehicle, ComponentIDs: []string{"other-component"}}}}}, false},
		{"delete unrelated row", Changes{Delete: IDs{Components: []string{"other-component"}}}, false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := withinFamilyVehicle(vehicle, whole, car, test.change); got != test.allowed {
				t.Fatalf("allowed = %v, want %v", got, test.allowed)
			}
		})
	}

	before := outsideFamilyVehicle(whole, car)
	whole.Events[0].ComponentIDs = nil
	if bytes.Equal(before, outsideFamilyVehicle(whole, car)) {
		t.Fatal("missed a cascade that cleared a link in another car")
	}
}

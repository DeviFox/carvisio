"use client";

import FamilyCar from "@/components/family-car";
import {FamilyShare} from "@/components/family-controls";
import familyStyles from "@/components/family.module.css";
import {useFamilyText} from "@/lib/family";
import {forgetFamilyCar} from "@/lib/family-offline";
import GarageLoader from "@/components/garage-loader";
import {useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject} from "react";
import {useSearchParams} from "next/navigation";
import {ScreenLink, useScreenRouter} from "@/components/screen-navigation";
import styles from "./page.module.css";
import shellStyles from "@/app/page.module.css";
import CarIllustration from "@/components/car-illustration";
import AppBar, { VersionTag } from "@/components/app-bar";
import AccountControl from "@/components/account-control";
import OfflineBanner from "@/components/offline-banner";
import SettingsMenu from "@/components/settings-menu";
import HelpReference from "@/components/intro-card";
import VehicleSetup from "@/components/vehicle-setup";
import FirstRecordSurvey from "@/components/first-record-survey";
import AttentionList from "@/components/attention-list";
import ComponentPanel from "@/components/component-panel";
import EventDialog from "@/components/event-dialog";
import PlanDialog from "@/components/plan-dialog";
import PlannedWork from "@/components/planned-work";
import RecentWork from "@/components/recent-work";
import SystemList, {type ComponentRow, type SystemGroup} from "@/components/system-list";
import SystemSheet from "@/components/system-sheet";
import UpdateMileageDialog from "@/components/update-mileage-dialog";
import AddEventDialog from "@/components/add-event-dialog";
import AddCarDialog from "@/components/add-car-dialog";
import ReportPanel from "@/components/report-panel";
import {
	ArrowLeftIcon,
	HistoryIcon,
	PlusIcon,
	MoreIcon,
	PencilIcon,
	ExportIcon,
} from "@/components/icons";
import {api, ApiError, type VehicleView} from "@/lib/api";
import {useAuth} from "@/lib/auth";
import {confirmAction} from "@/lib/confirmation";
import {GarageStoreContext, useCarGarage} from "@/lib/store";
import {useSync} from "@/lib/sync";
import {createDemoGarage, readDemoHelpTopic, type DemoHelpTopic} from "@/lib/demo-garage";
import {DELOREAN_RASTER} from "@/lib/iso/raster-cars";
import {useT} from "@/lib/i18n/react";
import {useHydrated} from "@/lib/use-hydrated";
import {clearPushDestination, pendingPushDestination, rememberPushDestination} from "@/lib/push-destination";
import {
	componentStatus,
	computeResource,
	formatAgo,
	findActiveInstalledPart,
	latestInspectionFor,
	rollupStatus,
	sortComponentsByName,
	sortEventsByDateDesc,
	bodyTypeLabel,
	fuelLabel,
	type StatusLabel,
} from "@/lib/compute";
import type {MaintenanceEvent, MaintenanceType, SystemCategory} from "@/lib/types";

const DESKTOP_LAYOUT = "(min-width: 821px)";

type ReportStep = "settings" | "preview";
type PushAction = "attention" | "mileage" | "component" | "plan";

function readReportStep(params: Pick<URLSearchParams, "get">): ReportStep | null {
	if (params.get("view") !== "report") return null;
	return params.get("preview") === "1" ? "preview" : "settings";
}

// Runs once the page has stood still for four frames (a smooth scroll ended,
// or there was none), and at the latest after 700 ms.
function afterScrollSettles(run: () => void) {
	const started = performance.now();
	let last = window.scrollY;
	let still = 0;
	const tick = () => {
		const y = window.scrollY;
		still = y === last ? still + 1 : 0;
		last = y;
		if (still >= 4 || performance.now() - started > 700) run();
		else requestAnimationFrame(tick);
	};
	requestAnimationFrame(tick);
}

function subscribeToDesktopLayout(callback: () => void) {
	const media = window.matchMedia(DESKTOP_LAYOUT);
	media.addEventListener("change", callback);
	return () => media.removeEventListener("change", callback);
}

function hasDesktopLayout() {
	return window.matchMedia(DESKTOP_LAYOUT).matches;
}

export default function CarPageClient() {
	const searchParams = useSearchParams();
	const router = useScreenRouter();
	const authStatus = useAuth((state) => state.status);
	const redirectedPush = useRef<string | null>(null);
	const accessId = searchParams.get("family");
	const initialReportStep = readReportStep(searchParams);
	const action = searchParams.get("action");
	const target = searchParams.get("target");
	const pushAction = action === "attention" || action === "mileage" || action === "component" || action === "plan" ? action : undefined;
	const legacyGuestId = searchParams.get("guest");
	const id = searchParams.get("id") ?? legacyGuestId ?? "";
	const legacyGuestLink = legacyGuestId !== null && !searchParams.has("id");
	useEffect(() => {
		if (!pushAction) return;
		const {href, pathname, search} = window.location;
		if (authStatus === "user" && pendingPushDestination() === pathname + search) clearPushDestination();
		if (authStatus !== "guest" || redirectedPush.current === href || !rememberPushDestination(href)) return;
		redirectedPush.current = href;
		router.replace("/login/");
	}, [accessId, authStatus, id, pushAction, router, target]);

	if (accessId) {
		return <FamilyCar accessId={accessId}>{(vehicleId, familyOffline) => (
			<CarPage id={vehicleId} accessId={accessId} familyOffline={familyOffline} legacyGuestLink={false}
				initialReportStep={initialReportStep} pushAction={pushAction} pushTarget={target}/>
		)}</FamilyCar>;
	}
	return (
		<CarPage
			key={legacyGuestLink ? `guest:${id}` : id}
			id={id}
			legacyGuestLink={legacyGuestLink}
			initialReportStep={initialReportStep}
			pushAction={pushAction}
			pushTarget={target}
		/>
	);
}

export function DemoCarClient() {
	const hydrated = useHydrated();
	const searchParams = useSearchParams();
	if (!hydrated) return <GarageLoader />;
	return <DemoCar initialReportStep={readReportStep(searchParams)} practiceTopic={readDemoHelpTopic(searchParams.get("try"))} />;
}

function DemoCar({initialReportStep, practiceTopic}: {initialReportStep: ReportStep | null; practiceTopic?: DemoHelpTopic}) {
	const t = useT();
	const [{store, vehicle, oilComponentId, tyreComponentId}] = useState(() => createDemoGarage(t));
	return (
		<GarageStoreContext.Provider value={store}>
			<CarPage id={vehicle.id} demoMode legacyGuestLink={false} initialReportStep={initialReportStep}
				practiceTopic={practiceTopic} demoOilComponentId={oilComponentId} demoTyreComponentId={tyreComponentId}/>
		</GarageStoreContext.Provider>
	);
}

function DemoPracticeEntry({topic, onTry}: {topic: DemoHelpTopic; onTry: (topic: DemoHelpTopic) => void}) {
	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const url = new URL(window.location.href);
			if (url.searchParams.get("try") !== topic) return;
			url.searchParams.delete("try");
			window.history.replaceState(window.history.state, "", url);
			onTry(topic);
		});
		return () => cancelAnimationFrame(frame);
	}, [topic, onTry]);
	return null;
}

function CarPage({id, accessId, familyOffline = false, legacyGuestLink, initialReportStep, pushAction, pushTarget, demoMode = false, practiceTopic, demoOilComponentId, demoTyreComponentId}: {
	id: string; accessId?: string; familyOffline?: boolean; legacyGuestLink: boolean; initialReportStep: ReportStep | null; demoMode?: boolean;
	pushAction?: PushAction; pushTarget?: string | null;
	practiceTopic?: DemoHelpTopic; demoOilComponentId?: string; demoTyreComponentId?: string;
}) {
	const router                        = useScreenRouter();
	const hydrated                      = useHydrated();
	const desktopLayout                 = useSyncExternalStore(subscribeToDesktopLayout, hasDesktopLayout, () => false);
	const t                             = useT();
	const familyText                    = useFamilyText();
	const demoText                      = t.garage.demo;
	const [leaveBusy, setLeaveBusy]     = useState(false);
	const [leaveError, setLeaveError]   = useState(false);
	// Captured once per visit: "mileage is stale" needs no live clock.
	const [now]                         = useState(() => Date.now());
	const [mileageOpen, setMileageOpen] = useState(false);
	// null — closed; systemId — open with a new component in that system.
	const [record, setRecord]           = useState<{
		systemId?: string;
		componentId?: string;
		type?: MaintenanceType;
		template?: MaintenanceEvent;
		// A recorded event whose type or component is being changed.
		replacing?: MaintenanceEvent;
	} | null>(null);
	const [openComponentId, setOpenComponentId] = useState<string | null>(null);
	// Phones: the system opened from the car, shown in a sheet under it.
	const [sheetSystemId, setSheetSystemId]     = useState<string | null>(null);
	const [editEventId, setEditEventId]         = useState<string | null>(null);
	const [planDialog, setPlanDialog]           = useState<{id?: string} | null>(null);
	const [editOpen, setEditOpen]       = useState(false);
	const [reportStep, setReportStep]   = useState(initialReportStep);
	const reportTrigger                 = useRef<HTMLButtonElement>(null);
	const carScroll                     = useRef<{left: number; top: number} | null>(null);
	const [helpOpen, setHelpOpen]       = useState(false);
	// Set while a delete navigates away, so the page doesn't flash "не найден".
	const [leaving, setLeaving]         = useState(false);
	// Hovering or focusing a system row lights up its zone on the sticky car.
	const [hoveredSystem, setHoveredSystem] = useState<SystemCategory | null>(null);
	const [expanded, setExpanded]           = useState<Set<string>>(() => new Set());
	const [expandedFor, setExpandedFor]     = useState<string | null>(null);
	const [flashId, setFlashId]             = useState<string | null>(null);

	const ownedVehicle     = useCarGarage((s) => legacyGuestLink ? undefined : s.vehicles.find((v) => v.id === id));
	const ownedSystems     = useCarGarage((s) => s.systems);
	const ownedComponents  = useCarGarage((s) => s.components);
	const ownedParts       = useCarGarage((s) => s.installedParts);
	const ownedInspections = useCarGarage((s) => s.inspections);
	const ownedEvents      = useCarGarage((s) => s.events);
	const ownedMileage     = useCarGarage((s) => s.mileageHistory);
	const ownedReminders   = useCarGarage((s) => s.reminders);
	const ownerId          = useCarGarage((s) => s.ownerId);
	const refused          = useSync((s) => s.refused);
	const mileagePending   = useSync((s) => ownerId !== null && s.pendingMileage.ownerId === ownerId
		&& !!ownedVehicle && s.pendingMileage.vehicleIds.has(ownedVehicle.id));
	const setLastViewed    = useCarGarage((s) => s.setLastViewedVehicle);
	const deleteVehicle    = useCarGarage((s) => s.deleteVehicle);
	const authStatus       = useAuth((s) => s.status);
	const viewerId         = useAuth((s) => s.user?.id);
	const [attempt, setAttempt] = useState(0);
	const [lookup, setLookup] = useState<{
		viewerId: string;
		attempt: number;
		garage?: VehicleView;
		failed?: boolean;
	} | null>(null);
	const result = lookup?.viewerId === viewerId && lookup?.attempt === attempt ? lookup : null;
	// Keep admin views out of the garage store, local storage and sync outbox.
	const remote = ownedVehicle ? undefined : result?.garage;
	const readOnly = !!remote || familyOffline;
	const vehicle = ownedVehicle ?? remote?.vehicles[0];
	const systems = remote?.systems ?? ownedSystems;
	const components = remote?.components ?? ownedComponents;
	const installedParts = remote?.installedParts ?? ownedParts;
	const inspections = remote?.inspections ?? ownedInspections;
	const events = remote?.events ?? ownedEvents;
	const mileageHistory = remote?.mileageHistory ?? ownedMileage;
	const reminders = remote?.reminders ?? ownedReminders;
	const vehicleId = vehicle?.id;
	const ownedVehicleId = ownedVehicle?.id;
	const vanished = hydrated && !vehicle && id !== "" && expandedFor === id;
	const canLookUp = hydrated && !demoMode && !accessId && !ownedVehicle && !vanished && !!viewerId && id !== "";
	const backToGuestVehicles = !!remote && (remote.guest || legacyGuestLink || vehicleId !== id.toLowerCase());
	const backPath = backToGuestVehicles ? "/admin/guest-vehicles/" : "/";
	const backLabel = demoMode ? demoText.back : backToGuestVehicles ? t.garage.toGuestVehicles : t.garage.toGarage;

	useEffect(() => {
		if (!canLookUp || !viewerId) return;
		let active = true;
		const load = legacyGuestLink ? api.guestVehicle : api.otherVehicle;
		void load(id).then(
			(garage) => {
				if (active) setLookup({viewerId, attempt, garage});
			},
			(err: unknown) => {
				if (!active) return;
				const unavailable = err instanceof ApiError && (err.status === 401 || err.status === 404);
				setLookup({viewerId, attempt, failed: !unavailable});
			},
		);
		return () => { active = false; };
	}, [attempt, canLookUp, id, legacyGuestLink, viewerId]);

	useEffect(() => {
		const onPop = () => {
			setReportStep(readReportStep(new URLSearchParams(window.location.search)));
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	}, []);

	useLayoutEffect(() => {
		if (reportStep || !carScroll.current) return;
		const position = carScroll.current;
		carScroll.current = null;
		window.scrollTo({...position, behavior: "instant"});
		reportTrigger.current?.focus({preventScroll: true});
	}, [reportStep]);

	useEffect(() => {
		if (ownedVehicleId) setLastViewed(ownedVehicleId);
	}, [ownedVehicleId, setLastViewed]);

	// Open systems are a per-viewer convenience, remembered per car: read
	// them again whenever the page switches to another car.
	if (hydrated && vehicleId && vehicleId !== expandedFor) {
		setExpandedFor(vehicleId);
		setExpanded(remote || accessId || demoMode ? new Set() : readOpen(vehicleId));
	}

	// The car was on screen and is gone: signed out (the account's garage
	// leaves the browser), session expired, or deleted on another device.
	// That's not a bad link, so go to the garage instead of "не найден".
	// expandedFor is set the first time this car is shown.
	useEffect(() => {
		if (vanished) router.replace("/");
	}, [vanished, router]);

	const canOpenPushAction = hydrated && !leaving && !reportStep && !demoMode
		&& authStatus === "user" && (!!accessId || ownerId === viewerId) && !!ownedVehicle && !ownedVehicle.isDemo;
	const pushTargetReady = pushAction === "mileage" || pushAction === "attention"
		|| (pushAction === "component" && components.some((component) => component.id === pushTarget
			&& component.vehicleId === ownedVehicleId && !component.isArchived
			&& systems.some((system) => system.id === component.systemId && !system.isArchived)))
		|| (pushAction === "plan"
			&& reminders.some((reminder) => reminder.id === pushTarget && reminder.vehicleId === ownedVehicleId));
	useEffect(() => {
		if (!canOpenPushAction || !pushAction || !pushTargetReady) return;
		// A notification can focus a car whose store is still waiting for sync.
		// Consume the URL after its target exists and before the modal adds its own history entry.
		const frame = requestAnimationFrame(() => {
			const url = new URL(window.location.href);
			const carMatches = accessId ? url.searchParams.get("family") === accessId : url.searchParams.get("id") === ownedVehicleId;
			if (!carMatches || url.searchParams.get("action") !== pushAction
				|| url.searchParams.get("target") !== pushTarget) return;
			url.searchParams.delete("action");
			url.searchParams.delete("target");
			window.history.replaceState(window.history.state, "", url);
			if (pushAction === "attention") {
				const attention = document.getElementById("attention-title") ?? document.getElementById("planned-work");
				attention?.scrollIntoView({block: "start"});
			} else if (pushAction === "mileage") {
				if (readOnly) document.getElementById("car-mileage")?.scrollIntoView({block: "start"});
				else setMileageOpen(true);
			} else if (pushAction === "component" && pushTarget) setOpenComponentId(pushTarget);
			else if (pushTarget) setPlanDialog({id: pushTarget});
		});
		return () => cancelAnimationFrame(frame);
	}, [accessId, canOpenPushAction, ownedVehicleId, pushAction, pushTarget, pushTargetReady, readOnly]);

	const waiting = !vehicle && id !== "" && (authStatus === "unknown" || (canLookUp && !result));
	if (!hydrated || leaving || vanished || waiting) {
		return <GarageLoader />;
	}

	if (!vehicle) {
		return (
			<div className={shellStyles.shell}>
				{/* Same chrome as every other page, so the dead end still has the way home. */}
				<header className={shellStyles.topBar}>
					<button
						type="button"
						className={styles.backBtn}
						onClick={() => router.backTo(backPath)}
						aria-label={backLabel}
					>
						<ArrowLeftIcon/>
					</button>
					<div className={shellStyles.topActions}>
						<SettingsMenu/>
						<AccountControl compact/>
					</div>
				</header>
				<AppBar home/>
				<main className={shellStyles.main}>
					<div className={styles.notFound}>
						<h1 className={shellStyles.h1}>{result?.failed ? t.car.loadFailed : t.car.notFound}</h1>
						{!result?.failed && <p className={shellStyles.sub}>{t.car.notFoundHint}</p>}
						<button
							type="button"
							className={`${shellStyles.primaryBtn} ${styles.notFoundBtn}`}
							onClick={() => result?.failed ? setAttempt(attempt + 1) : router.backTo(backPath)}
						>
							{!result?.failed && <ArrowLeftIcon/>}
							{result?.failed ? t.car.retry : backLabel}
						</button>
					</div>
				</main>
			</div>
		);
	}

	const vehicleSystems = systems
		.filter((s) => s.vehicleId === vehicle.id && !s.isArchived)
		.sort((a, b) => a.sortOrder - b.sortOrder);

	// Latest reading; the car's own creation counts as the first one.
	const mileageAt = mileageHistory
		.filter((m) => m.vehicleId === vehicle.id)
		.reduce<string>((latest, m) => (m.date > latest ? m.date : latest), vehicle.createdAt);
	const mileageStale = now - new Date(mileageAt).getTime() >= 14 * 24 * 60 * 60 * 1000;

	const vehicleEvents = sortEventsByDateDesc(
		events.filter((e) => e.vehicleId === vehicle.id),
	);
	const vehiclePlans = reminders.filter((reminder) => reminder.vehicleId === vehicle.id);
	const selectedPlan = vehiclePlans.find((reminder) => reminder.id === planDialog?.id);

	const groups: SystemGroup[] = vehicleSystems.map((system) => {
		const rows = sortComponentsByName(
			components.filter(
				(c) => c.vehicleId === vehicle.id && c.systemId === system.id && !c.isArchived,
			),
		).map((component): ComponentRow => {
			const part     = findActiveInstalledPart(component.id, installedParts);
			const resource = computeResource(part, vehicle);
			const status   = componentStatus(resource, latestInspectionFor(component.id, inspections));
			return {component, system, part, resource, status};
		});
		return {system, rows, label: rollupStatus(rows.map((r) => r.status.label))};
	});

	const severity  = {critical: 0, attention: 1, ok: 2, unknown: 3} as const;
	const attention = groups
		.flatMap((g) => g.rows)
		.filter((r) => r.status.label === "attention" || r.status.label === "critical")
		.sort(
			(a, b) =>
				severity[a.status.label] - severity[b.status.label] ||
				ratioOf(a) - ratioOf(b),
		);
	const hasComponents = groups.some((g) => g.rows.length > 0);
	const flagged       = groups
		.filter((g) => g.label === "critical" || g.label === "attention")
		.sort((a, b) => severity[a.label] - severity[b.label]);
	const editEvent     = vehicleEvents.find((e) => e.id === editEventId);
	const openRow       = groups.flatMap((g) => g.rows).find((r) => r.component.id === openComponentId);
	const sheetGroup    = groups.find((g) => g.system.id === sheetSystemId);

	const zoneStates: Partial<Record<string, StatusLabel>> = {};
	for (const g of groups) zoneStates[g.system.category] = g.label;
	const availableZones = vehicleSystems.map((s) => s.category);

	function persistOpen(next: Set<string>) {
		if (remote || accessId || demoMode) return;
		try {
			localStorage.setItem(openKey(vehicle!.id), JSON.stringify([...next]));
		} catch {
			// Storage can be unavailable; the open state just won't survive a reload.
		}
	}

	function toggleSystem(systemId: string) {
		setExpanded((prev) => {
			const next = new Set(prev);
			if (next.has(systemId)) next.delete(systemId);
			else next.add(systemId);
			persistOpen(next);
			return next;
		});
	}

	// Opens the system, scrolls to the target row and marks it briefly.
	function reveal(systemId: string, componentId?: string) {
		setExpanded((prev) => {
			if (prev.has(systemId)) return prev;
			const next = new Set(prev).add(systemId);
			persistOpen(next);
			return next;
		});
		const target = componentId ?? systemId;
		setFlashId(target);
		requestAnimationFrame(() => {
			const el     = document.getElementById(componentId ? `component-${componentId}` : `system-${systemId}`);
			const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			el?.scrollIntoView({behavior: reduce ? "auto" : "smooth", block: componentId ? "center" : "start"});
		});
		window.setTimeout(() => setFlashId((f) => (f === target ? null : f)), 1400);
	}

	// Phones and touch screens: the car is not sticky and there is no hover.
	function carScrollsAway() {
		return window.matchMedia("(max-width: 820px), (hover: none)").matches;
	}

	function focusSystem(category: string) {
		const sys = vehicleSystems.find((s) => s.category === category);
		if (!sys) return;
		// No hover and no sticky car (phones, touch screens): scrolling to the
		// ledger takes the car off screen and nothing says what was tapped. The
		// system opens in a sheet instead, under the car with its zone lit.
		if (carScrollsAway()) {
			const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			document.getElementById("car-stage")?.scrollIntoView({behavior: reduce ? "auto" : "smooth", block: "start"});
			// The sheet locks the page where it stands. Opened mid-scroll, it froze
			// the page halfway and the jump swallowed its rise; so the car settles
			// first and the sheet comes up under it.
			afterScrollSettles(() => setSheetSystemId(sys.id));
			return;
		}
		reveal(sys.id);
	}

	function navigateReport(step: ReportStep | null, from?: "car" | "settings") {
		const url = new URL(window.location.href);
		if (step) url.searchParams.set("view", "report");
		else url.searchParams.delete("view");
		if (step === "preview") url.searchParams.set("preview", "1");
		else url.searchParams.delete("preview");
		const state = {...window.history.state, carvisioReportFrom: from ?? null};
		if (from) window.history.pushState(state, "", url);
		else window.history.replaceState(state, "", url);
		setReportStep(step);
	}

	function openReport() {
		if (reportStep) return;
		carScroll.current = {left: window.scrollX, top: window.scrollY};
		navigateReport("settings", "car");
	}

	function backFromReport() {
		const preview = reportStep === "preview";
		if (!preview) carScroll.current ??= {left: 0, top: 0};
		const from = window.history.state?.carvisioReportFrom;
		if (from === (preview ? "settings" : "car")) window.history.back();
		// A direct link has no settings or car entry underneath it.
		else navigateReport(preview ? "settings" : null);
	}

	function openHelp() {
		setHelpOpen(true);
	}

	function tryDemoAction(topic: DemoHelpTopic) {
		const engine = vehicleSystems.find((system) => system.category === "engine");
		switch (topic) {
			case "systems":
				focusSystem("engine");
				if (engine && !carScrollsAway()) requestAnimationFrame(() => {
					document.getElementById(`system-${engine.id}`)?.querySelector("button")?.focus({preventScroll: true});
				});
				break;
			case "replacement":
				setRecord({});
				break;
			case "mileage":
				setMileageOpen(true);
				break;
			case "repeat": {
				const template = demoOilComponentId ? vehicleEvents.find((event) =>
					event.type === "replacement" && event.componentIds.includes(demoOilComponentId)
				) : undefined;
				setRecord({type: "replacement", componentId: template ? demoOilComponentId : undefined, systemId: engine?.id, template});
				break;
			}
			case "report":
				openReport();
				break;
			case "inspection": {
				const tyres = groups.find(({system}) => system.category === "tires");
				const component = tyres?.rows.find(({component}) => component.id === demoTyreComponentId)?.component;
				setRecord({type: "inspection", systemId: tyres?.system.id, componentId: component?.id});
				break;
			}
		}
	}

	if (reportStep) {
		return (
			<ReportPanel
				vehicle={vehicle}
				data={{systems, components, installedParts, inspections, events}}
				step={reportStep}
				previewOnly={reportStep === "preview" && !desktopLayout}
				onPreview={() => navigateReport("preview", "settings")}
				onBack={backFromReport}
				rememberOptions={!demoMode}
			/>
		);
	}

	const mileageButton = (
		<button
			type="button"
			className={styles.ghostAction}
			data-press-feedback
			onClick={() => setMileageOpen(true)}
		>
			{vehicle.currentMileageKm === undefined ? t.car.setMileage : t.car.updateMileage}
		</button>
	);
	const carComponentIds = new Set(components.filter((c) => c.vehicleId === vehicle.id).map((c) => c.id));
	const hasRecords = vehicleEvents.length > 0 || installedParts.some((p) => carComponentIds.has(p.componentId));
	const ownCar = !remote && !accessId && !vehicle.isDemo;
	const vehicleSetup = ownCar ? (
		<VehicleSetup
			key={vehicle.id}
			vehicleId={vehicle.id}
			hasMileage={vehicle.currentMileageKm !== undefined}
			hasService={vehicleEvents.some((event) => event.type !== "observation")}
			onMileage={() => setMileageOpen(true)}
			onService={() => setRecord({})}
		/>
	) : null;

	return (
		<>
			{ownCar && !hasRecords && <FirstRecordSurvey key={vehicle.id} vehicleId={vehicle.id} vehicleCreatedAt={vehicle.createdAt}/>}
			<div className={shellStyles.shell}>
				{/* Same tools as the garage's top bar, with the way back in place of the brand. */}
				<header className={`${shellStyles.topBar} ${demoMode ? styles.demoTopBar : ""}`}>
					{demoMode ? (
						<ScreenLink href="/" direction="back" className={styles.demoBack}><ArrowLeftIcon/>{demoText.back}</ScreenLink>
					) : (
						<button
							type="button"
							className={styles.backBtn}
							onClick={() => router.backTo(backPath)}
							aria-label={backLabel}
						>
							<ArrowLeftIcon/>
						</button>
					)}
					<div className={`${shellStyles.topActions} ${demoMode ? styles.demoTopTools : ""}`}>
						<SettingsMenu onHelp={openHelp}/>
						<AccountControl compact/>
					</div>
				</header>

				<AppBar home onHelp={openHelp}/>

				<main className={styles.main}>
					{ownedVehicle && !demoMode && (
						<OfflineBanner hasSavedData forceOffline={familyOffline} description={familyOffline ? familyText.offlineReadOnly : undefined} />
					)}
					{demoMode && (
						<div className={styles.demoBanner}>
							<strong>{demoText.title}</strong>
							<ScreenLink href="/" direction="back" className={`${styles.demoBack} ${styles.demoBannerExit}`}><ArrowLeftIcon/>{demoText.back}</ScreenLink>
							<p>{demoText.intro}</p>
						</div>
					)}
					<header className={styles.heroHead}>
						<div className={styles.carHeading}>
							<h1 className={styles.carName}>{vehicle.name}</h1>
							<div className={styles.heroActions}>
								{!accessId && !remote && !vehicle.isDemo && (
									<FamilyShare vehicleId={vehicle.id} className={styles.titleTool}/>
								)}
								<CarTitleActions
									key={readOnly ? "direct" : "menu"}
									onEdit={readOnly || demoMode ? undefined : () => setEditOpen(true)}
									onReport={openReport}
									trigger={reportTrigger}
								/>
							</div>
						</div>
						{!readOnly && (
							<button
								type="button"
								className={`${shellStyles.primaryBtn} ${styles.headCta}`}
								data-press-feedback
								onClick={() => setRecord({})}
							>
								<PlusIcon/>
								{t.car.addRecord}
							</button>
						)}
						<div className={styles.carDetails}>
							<p className={styles.carMeta}>
								{[
									vehicle.year,
									fuelLabel(vehicle.fuelType),
									vehicle.engine,
									bodyTypeLabel(vehicle.bodyType),
								]
									.filter(Boolean)
									.join(" · ") || "—"}
							</p>
							{remote && <p className={styles.carMeta}>{t.car.adminView}</p>}
							{accessId && <p className={styles.carMeta}>{familyText.label}</p>}
							{vehicle.vin ? (
								<p className={styles.carVin}>
									<span className={styles.carVinLabel}>{t.car.vin}</span>
									<span className="mono">{vehicle.vin}</span>
								</p>
							) : null}
						</div>
					</header>

					{!desktopLayout && vehicleSetup}

					<div className={styles.layout}>
						<div className={styles.stageColumn}>
							<aside className={styles.stage} id="car-stage" aria-label={t.car.carState}>
								<div className={styles.carCol}>
									<div className={styles.illustration}>
										<CarIllustration
											bodyType={vehicle.bodyType}
											rasterOverride={demoMode ? DELOREAN_RASTER : undefined}
											availableZones={availableZones as never}
											zoneStates={zoneStates as never}
											activeZone={sheetGroup?.system.category ?? hoveredSystem}
											onZoneClick={focusSystem}
										/>
									</div>
									{flagged.length > 0 ? (
										// Names the dots on the car, and carries "Прочее", which has no zone.
										<ul className={styles.zoneChips} aria-label={t.car.flaggedSystems}>
											{flagged.map((g) => (
												<li key={g.system.id}>
													<button
														type="button"
														className={styles.zoneChip}
														onClick={() => focusSystem(g.system.category)}
														onMouseEnter={() => setHoveredSystem(g.system.category)}
														onMouseLeave={() => setHoveredSystem(null)}
														onFocus={() => setHoveredSystem(g.system.category)}
														onBlur={() => setHoveredSystem(null)}
													>
														<span className={`${styles.zoneDot} ${styles[`zd-${g.label}`]}`} aria-hidden="true"/>
														{g.system.name}
													</button>
												</li>
											))}
										</ul>
									) : null}
								</div>
								<div className={styles.stageSide}>
									<div className={styles.mileage} id="car-mileage">
										<div>
											<div className={styles.mileageLabel}>{t.car.currentMileage}</div>
											{vehicle.currentMileageKm !== undefined ? (
												<div className={`${styles.mileageValue} numeric mono`}>
													{digitGroups(vehicle.currentMileageKm)}
													<span className={styles.mileageUnit}>{t.common.kmUnit}</span>
												</div>
											) : (
												<div className={styles.mileageMissing}>{t.car.mileageNotSet}</div>
											)}
											{vehicle.currentMileageKm === undefined ? (
												<div className={styles.mileageAge}>{t.car.mileageNeeded}</div>
											) : mileageAt ? (
												// Every forecast is measured from this number, so say how fresh it is.
												<div className={`${styles.mileageAge} ${mileageStale ? styles.mileageStale : ""}`}>
													{t.car.mileageUpdated(formatAgo(mileageAt))}
												</div>
											) : null}
										</div>
										{!readOnly && mileageButton}
									</div>
									{ownedVehicle && ownerId && (
										<div className={styles.mileageSync} role="status">
											{mileagePending ? <><HistoryIcon />{t.car.mileagePending}</> : refused > 0 ? t.garage.refused : null}
										</div>
									)}
									{hasComponents ? (
										<AttentionList
											rows={attention}
											hasHealthyComponents={groups.some((g) => g.label === "ok")}
											// On a phone the part's own sheet, rather than a jump down the page.
											onSelect={(row) => (carScrollsAway() ? setOpenComponentId(row.component.id) : reveal(row.system.id, row.component.id))}
										/>
									) : null}
								</div>
							</aside>
							{!demoMode && !vehicle.isDemo && (
								<PlannedWork
									reminders={vehiclePlans}
									readOnly={readOnly}
									onAdd={() => setPlanDialog({})}
									onSelect={(id) => setPlanDialog({id})}
								/>
							)}
							{desktopLayout && vehicleSetup}
						</div>

						<div className={styles.ledger} id="car-ledger">
							<section className={styles.systems} aria-label={t.car.carSystems}>
								{groups.length === 0 ? (
									<div className={styles.emptyNote}>{t.car.noSystems}</div>
								) : (
									<SystemList
										groups={groups}
										expanded={expanded}
										flashId={flashId}
										onToggle={toggleSystem}
										onHover={setHoveredSystem}
										onAddComponent={readOnly ? undefined : (systemId) => setRecord({systemId})}
										onOpenComponent={setOpenComponentId}
									/>
								)}
							</section>
						</div>

						{/* Its own grid cell: under the systems up to 1599px, a third
						    column on wide screens instead of below a long ledger. */}
						<div className={styles.history}>
							<RecentWork
								events={vehicleEvents}
								components={components}
								onOpen={(e) => setEditEventId(e.id)}
							/>
						</div>
					</div>
				</main>
				<VersionTag/>
				{!readOnly && <div className={styles.ctaSpacer} aria-hidden="true"/>}
			</div>

			{practiceTopic && <DemoPracticeEntry topic={practiceTopic} onTry={tryDemoAction}/>}
			{helpOpen ? <HelpReference onClose={() => setHelpOpen(false)} onTry={demoMode ? tryDemoAction : undefined}/> : null}
			{!readOnly && mileageOpen && (
				<UpdateMileageDialog
					onClose={() => setMileageOpen(false)}
					vehicle={vehicle}
				/>
			)}
			{planDialog && (selectedPlan || (!planDialog.id && !readOnly)) && (
				<PlanDialog
					key={selectedPlan?.id ?? "new"}
					vehicle={vehicle}
					reminder={selectedPlan}
					readOnly={readOnly}
					onClose={() => setPlanDialog(null)}
				/>
			)}
			{sheetGroup ? (
				<SystemSheet
					group={sheetGroup}
					onClose={() => setSheetSystemId(null)}
					onOpenComponent={setOpenComponentId}
					onAddComponent={readOnly ? undefined : (systemId) => setRecord({systemId})}
				/>
			) : null}
			{/* Stays open under its dialogs, so the history is there to check against. */}
			{openRow ? (
				<ComponentPanel
					row={openRow}
					vehicle={vehicle}
					events={vehicleEvents}
					inspection={latestInspectionFor(openRow.component.id, inspections)}
					onClose={() => setOpenComponentId(null)}
					onAddRecord={readOnly ? undefined : (type, template) => setRecord({componentId: openRow.component.id, type, template})}
					onOpenEvent={(e) => setEditEventId(e.id)}
				/>
			) : null}
			{!readOnly && record ? (
				<AddEventDialog
					open
					onClose={() => setRecord(null)}
					vehicle={vehicle}
					defaultSystemId={record.systemId}
					defaultComponentId={record.componentId}
					defaultType={record.type}
					template={record.template}
					replacing={record.replacing}
				/>
			) : null}
			{editEvent ? (
				<EventDialog
					event={editEvent}
					components={components}
					readOnly={readOnly}
					onClose={() => setEditEventId(null)}
					onChangeKind={readOnly ? undefined : (draft) => {
						setEditEventId(null);
						// Next frame: once this dialog has left the modal stack, the
						// form opens as a top-level dialog, not one stacked over it.
						requestAnimationFrame(() => setRecord({replacing: draft}));
					}}
				/>
			) : null}
			{!readOnly && !demoMode && (
				<AddCarDialog
					open={editOpen}
					onClose={() => setEditOpen(false)}
					editVehicle={vehicle}
					footerAction={accessId && (
						<div>
							<button className={familyStyles.action} type="button" disabled={leaveBusy} onClick={async () => {
								if (!(await confirmAction(familyText.leaveConfirm, familyText.leave))) return;
								setLeaveBusy(true);
								setLeaveError(false);
								try {
									await api.leaveFamilyVehicle(accessId);
									if (viewerId) forgetFamilyCar(viewerId, accessId);
									setLeaving(true);
									router.replace("/");
								} catch {
									setLeaveError(true);
									setLeaveBusy(false);
								}
							}}>{familyText.leave}</button>
							{leaveError && <p role="alert">{familyText.failed}</p>}
						</div>
					)}
					onDelete={accessId ? undefined : () => {
						setLeaving(true);
						setEditOpen(false);
						deleteVehicle(vehicle.id);
						router.replace("/");
					}}
				/>
			)}
		</>
	);
}

function CarTitleActions({onEdit, onReport, trigger}: {
	onEdit?: () => void;
	onReport: () => void;
	trigger: RefObject<HTMLButtonElement | null>;
}) {
	const t = useT().car;
	const menuId = useId();
	const root = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);

	useEffect(() => {
		if (!open) return;

		function dismissOutside(event: PointerEvent) {
			if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
		}

		document.addEventListener("pointerdown", dismissOutside);
		return () => document.removeEventListener("pointerdown", dismissOutside);
	}, [open]);

	function runAction(action: () => void) {
		setOpen(false);
		trigger.current?.focus({preventScroll: true});
		action();
	}

	if (!onEdit) {
		return (
			<button ref={trigger} type="button" className={styles.titleTool} onClick={onReport}
				aria-label={t.report} title={t.report}>
				<ExportIcon/>
			</button>
		);
	}

	return (
		<div
			ref={root}
			className={styles.carActions}
			onBlur={(event) => {
				if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
			}}
			onKeyDown={(event) => {
				if (event.key !== "Escape" || !open) return;
				event.preventDefault();
				setOpen(false);
				trigger.current?.focus({preventScroll: true});
			}}
		>
			<button
				ref={trigger}
				type="button"
				className={`${styles.titleTool} ${styles.carMenuTrigger}`}
				aria-label={t.actions}
				aria-expanded={open}
				aria-controls={open ? menuId : undefined}
				onClick={() => setOpen((value) => !value)}
			>
				<MoreIcon/>
			</button>
			{open && (
				<div id={menuId} className={styles.carMenu} role="group" aria-label={t.actions}>
					<button type="button" className={styles.carMenuAction} onClick={() => runAction(onEdit)}>
						<PencilIcon/>
						{t.editCar}
					</button>
					<button type="button" className={styles.carMenuAction} onClick={() => runAction(onReport)}>
						<ExportIcon/>
						{t.report}
					</button>
				</div>
			)}
		</div>
	);
}

// Display-size mono makes the locale's no-break space read as a word gap;
// render digit groups with a narrow optical gap instead.
function digitGroups(n: number) {
	return n
		.toLocaleString("ru-RU")
		.split(/\s/)
		.map((group, i) => (
			<span key={i} className={i > 0 ? styles.digitGroup : undefined}>{group}</span>
		));
}

const openKey = (vehicleId: string) => `carvisio.car.${vehicleId}.open`;

function readOpen(vehicleId: string): Set<string> {
	try {
		const raw = localStorage.getItem(openKey(vehicleId));
		return new Set(raw ? (JSON.parse(raw) as string[]) : []);
	} catch {
		return new Set();
	}
}

function ratioOf(row: ComponentRow): number {
	return row.resource.kind === "known" ? row.resource.ratio : 1;
}

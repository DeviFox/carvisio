package notifications

// Eligibility stays in the garage so a retry uses the current plan, part and
// reading. A lease ID narrows the check before sending to the claimed group.
const dueNotificationsSQL = `
WITH settings AS (
    SELECT s.user_id, coalesce(p.replacement, true) AS replacement,
           coalesce(p.plans, true) AS plans, coalesce(p.mileage, true) AS mileage,
           coalesce(p.mileage_days, 14) AS mileage_days, coalesce(p.family, false) AS family
    FROM push_subscriptions s
    LEFT JOIN push_preferences p ON p.user_id = s.user_id
    WHERE s.user_id = $1 AND s.installation_id = $6 AND s.updated_at = $7
),
visible_vehicles AS (
    SELECT p.*, v.user_id AS owner_id, v.id AS vehicle_id, v.name AS vehicle_name,
           v.current_mileage_km, v.created_at, NULL::uuid AS access_id
    FROM settings p JOIN vehicles v ON v.user_id = p.user_id

    UNION ALL

    SELECT p.*, v.user_id, v.id, v.name, v.current_mileage_km, v.created_at, a.id
    FROM settings p
    JOIN family_vehicle_access a ON p.family AND a.member_id = p.user_id
    JOIN vehicles v ON v.user_id = a.owner_id AND v.id = a.vehicle_id
),
car_readings AS (
    SELECT v.*, v.owner_id::text || '/' || v.vehicle_id::text AS vehicle_key,
           reading.id AS reading_id, reading.date AS reading_date, reading.mileage_km
    FROM visible_vehicles v
    LEFT JOIN LATERAL (
        SELECT id, date, mileage_km
        FROM mileage_entries
        WHERE user_id = v.owner_id AND vehicle_id = v.vehicle_id AND source IN ('owner', 'service')
        ORDER BY date DESC, id DESC
        LIMIT 1
    ) reading ON v.replacement OR v.mileage
    WHERE ($4::text = '' OR v.owner_id::text || '/' || v.vehicle_id::text = $4)
),
active_parts AS (
    SELECT v.*, p.id AS part_id, c.id AS component_id, c.name AS component_name,
           p.expected_life_km, p.installed_at_mileage_km, p.expected_life_days,
           CASE WHEN p.expected_life_days > 0 AND p.installed_at_date <= $2::date
                THEN p.installed_at_date + p.expected_life_days - $2::date END AS days_left,
           CASE WHEN p.expected_life_km > 0 AND p.installed_at_mileage_km <= v.current_mileage_km
                     AND v.current_mileage_km = v.mileage_km
                     AND v.reading_date BETWEEN $3::timestamptz - make_interval(hours => 24 * v.mileage_days) AND $3
                THEN p.expected_life_km - (v.current_mileage_km - p.installed_at_mileage_km)
           END AS km_left
    FROM car_readings v
    JOIN components c ON c.user_id = v.owner_id AND c.vehicle_id = v.vehicle_id AND NOT c.is_archived
    JOIN vehicle_systems s ON s.user_id = c.user_id AND s.id = c.system_id
        AND s.vehicle_id = v.vehicle_id AND NOT s.is_archived
    JOIN LATERAL (
        SELECT id, expected_life_days, expected_life_km, installed_at_date, installed_at_mileage_km
        FROM installed_parts
        WHERE user_id = c.user_id AND component_id = c.id
            AND removed_at_date IS NULL AND removed_at_mileage_km IS NULL
        ORDER BY coalesce(installed_at_mileage_km, 0) DESC, installed_at_date DESC NULLS LAST, id
        LIMIT 1
    ) p ON true
    WHERE v.replacement OR v.mileage
),
replacement_signals AS (
    SELECT *, CASE WHEN days_left::bigint * 5 < expected_life_days THEN days_left END AS calendar_signal,
           CASE WHEN km_left::bigint * 5 < expected_life_km THEN km_left END AS mileage_signal,
           coalesce(days_left <= 0, false) OR coalesce(km_left <= 0, false) AS overdue
    FROM active_parts
    WHERE replacement
),
due AS (
    SELECT 'plan' AS kind, v.owner_id::text || '/' || r.id::text || '/' || to_char(r.due_at_date, 'YYYY-MM-DD') ||
               CASE WHEN r.due_at_date < $2::date THEN '/overdue' ELSE '/upcoming' END AS entity_key,
           v.vehicle_key, v.vehicle_id, v.vehicle_name, v.access_id, r.id AS target_id, r.title AS label,
           r.due_at_date - $2::date AS days_left, NULL::int AS km_left,
           r.due_at_date < $2::date AS overdue,
           CASE WHEN r.due_at_date < $2::date THEN 0 ELSE 2 END AS priority,
           NULL::int AS mileage_age_days
    FROM car_readings v
    JOIN reminders r ON r.user_id = v.owner_id AND r.vehicle_id = v.vehicle_id
    WHERE v.plans AND r.status = 'open' AND r.due_at_date <= $2::date + 1

    UNION ALL

    SELECT 'replacement', owner_id::text || '/' || part_id::text || CASE WHEN overdue THEN '/overdue' ELSE '/soon' END,
           vehicle_key, vehicle_id, vehicle_name, access_id, component_id, component_name,
           calendar_signal, mileage_signal, overdue, CASE WHEN overdue THEN 1 ELSE 3 END, NULL::int
    FROM replacement_signals
    WHERE calendar_signal IS NOT NULL OR mileage_signal IS NOT NULL

    UNION ALL

    SELECT 'mileage', v.owner_id::text || CASE WHEN v.reading_id IS NULL THEN '/vehicle/' || v.vehicle_id::text
                                              ELSE '/reading/' || v.reading_id::text END,
           v.vehicle_key, v.vehicle_id, v.vehicle_name,
           v.access_id, NULL::uuid, '', NULL::int, NULL::int, false, 4,
           floor(extract(epoch FROM ($3::timestamptz - coalesce(v.reading_date, v.created_at))) / 86400)::int
    FROM car_readings v
    WHERE v.mileage AND v.current_mileage_km IS NOT NULL
        AND coalesce(v.reading_date, v.created_at) < $3::timestamptz - make_interval(hours => 24 * v.mileage_days)
        AND EXISTS (
            SELECT 1 FROM active_parts p
            WHERE p.vehicle_key = v.vehicle_key AND p.expected_life_km > 0 AND p.installed_at_mileage_km IS NOT NULL
        )
)
SELECT due.kind, due.entity_key, due.vehicle_key, due.vehicle_id::text, due.vehicle_name,
       coalesce(due.access_id::text, ''), coalesce(due.target_id::text, ''),
       due.label, due.days_left, due.km_left, due.overdue, due.mileage_age_days
FROM due
LEFT JOIN push_deliveries d ON d.user_id = $1 AND d.installation_id = $6
    AND d.kind = due.kind AND d.entity_key = due.entity_key
WHERE CASE WHEN $5::uuid IS NOT NULL THEN d.lease_id = $5 ELSE
    d.lease_id IS NULL OR (d.lease_until <= now() AND (
        (d.finished_at IS NULL AND d.attempts < 5 AND d.next_attempt_at <= now())
        OR (due.overdue AND d.finished_at <= now() - interval '168 hours')
    ))
END
ORDER BY due.priority, due.days_left NULLS LAST, due.km_left NULLS LAST, due.entity_key
`

const claimNotificationGroupSQL = `
WITH lease AS (SELECT gen_random_uuid() AS id)
INSERT INTO push_deliveries AS d (
    user_id, installation_id, kind, entity_key, vehicle_key, attempts,
    next_attempt_at, lease_id, lease_until
)
SELECT $1, $2, item.kind, item.entity_key, $3, 1, now(), lease.id, now() + interval '45 seconds'
FROM unnest($4::text[], $5::text[]) item(kind, entity_key)
CROSS JOIN lease
WHERE EXISTS (
    SELECT 1 FROM push_subscriptions WHERE user_id = $1 AND installation_id = $2 AND updated_at = $6
) AND NOT EXISTS (
    SELECT 1 FROM push_deliveries
    WHERE user_id = $1 AND installation_id = $2 AND vehicle_key = $3 AND lease_until > now()
)
ON CONFLICT (user_id, installation_id, kind, entity_key) DO UPDATE SET
    vehicle_key = excluded.vehicle_key,
    attempts = CASE WHEN d.finished_at IS NULL THEN d.attempts + 1 ELSE 1 END,
    finished_at = NULL,
    lease_id = excluded.lease_id,
    lease_until = excluded.lease_until
WHERE d.lease_until <= now() AND (
    (d.finished_at IS NULL AND d.attempts < 5 AND d.next_attempt_at <= now())
    OR (right(d.entity_key, 8) = '/overdue' AND d.finished_at <= now() - interval '168 hours')
)
RETURNING lease_id::text, attempts
`

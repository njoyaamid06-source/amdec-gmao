from fastapi import APIRouter, Depends, Query

from ..deps import CurrentUser, require_roles, tenant_db

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard")
def dashboard(days: int = Query(30, ge=1, le=365), _: CurrentUser = Depends(require_roles("admin")), conn=Depends(tenant_db)):
    """Indicateurs sur les `days` derniers jours."""
    period_hours = days * 24
    per_eq = conn.execute(
        """SELECT k.equipment_id, e.name AS equipment_name, k.failures, k.downtime_hours, k.mttr_hours, k.mtbf_hours
           FROM kpi_equipment(now() - make_interval(days => %s), now()) k
           JOIN equipments e ON e.id = k.equipment_id ORDER BY k.failures DESC, k.downtime_hours DESC""",
        (days,)).fetchall()
    failures = sum(r["failures"] for r in per_eq)
    downtime = float(sum(r["downtime_hours"] for r in per_eq))
    # MTBF global : temps de bon fonctionnement cumulé des machines tombées en panne / nombre de pannes
    mtbf = round((len(per_eq) * period_hours - downtime) / failures, 1) if failures else None
    mttr = round(downtime / failures, 1) if failures else None

    prev = conn.execute(
        "SELECT * FROM kpi_preventive_compliance(current_date - %s, current_date + 1)", (days,)).fetchone()
    counts = conn.execute("SELECT status, count(*)::int AS n FROM work_orders GROUP BY status").fetchall()
    by_status = {c["status"]: c["n"] for c in counts}
    overdue = conn.execute(
        """SELECT v.id, v.number, v.title, v.priority, v.days_overdue, e.name AS equipment_name, u.full_name AS assignee_name
           FROM v_overdue_work_orders v LEFT JOIN equipments e ON e.id = v.equipment_id
           LEFT JOIN users u ON u.id = v.assigned_to ORDER BY v.days_overdue DESC LIMIT 8""").fetchall()
    overdue_total = conn.execute("SELECT count(*)::int AS n FROM v_overdue_work_orders").fetchone()["n"]
    pending = conn.execute("SELECT count(*)::int AS n FROM intervention_requests WHERE status = 'new'").fetchone()["n"]
    down = conn.execute("SELECT count(*)::int AS n FROM equipments WHERE status = 'down'").fetchone()["n"]
    return {
        "days": days,
        "failures": failures,
        "downtime_hours": round(downtime, 1),
        "mtbf_hours": mtbf,
        "mttr_hours": mttr,
        "preventive": prev,
        "open_orders": sum(n for s, n in by_status.items() if s not in ("closed", "cancelled")),
        "by_status": by_status,
        "overdue_total": overdue_total,
        "overdue": overdue,
        "pending_requests": pending,
        "equipments_down": down,
        "worst_equipments": per_eq[:5],
    }

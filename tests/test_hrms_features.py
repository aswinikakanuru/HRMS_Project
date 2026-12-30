import json
import os
import random
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import uvicorn
from sqlmodel import Session, select

from database import engine
from services.auth_service import hash_password
from main import app
from models import (
    Attendance,
    Department,
    Designation,
    Employee,
    EmployeeDocument,
    EngageLike,
    EngagePollOption,
    EngagePollVote,
    EngagePost,
    HelpDeskTicket,
    Holiday,
    LeaveApproval,
    LeaveRequest,
    Notification,
    OvertimeRequest,
    PerformanceFeedback,
    PerformanceGoal,
    PerformanceMeeting,
    PerformanceReview,
    RegularisationRequest,
    Shift,
    User,
    WFHRequest,
)
from services.attendance_service import evaluate_shift_rules

IST = timezone(timedelta(hours=5, minutes=30))


def test_shift_rules_and_duration():
    gs = Shift(
        name="General Shift",
        code="GS",
        start_time="09:30",
        end_time="18:30",
        grace_period_mins=0,
        full_day_hours=9.0,
    )
    # On time at 09:10 -> 18:10 = 9.0h, Present, not late
    r1 = evaluate_shift_rules(gs, datetime(2026, 11, 25, 9, 10, tzinfo=IST), datetime(2026, 11, 25, 18, 10, tzinfo=IST))
    assert r1["is_late"] is False and r1["late_minutes"] == 0
    assert r1["status"] == "Present"
    assert r1["deduction_reason"] is None
    assert r1["work_hours"] == 9.0

    # Exact 09:30 start -> 18:30 = 9.0h, On Time
    r2 = evaluate_shift_rules(gs, datetime(2026, 11, 25, 9, 30, tzinfo=IST), datetime(2026, 11, 25, 18, 30, tzinfo=IST))
    assert r2["is_late"] is False and r2["late_minutes"] == 0
    assert r2["work_hours"] == 9.0

    # After 09:30 (e.g. 09:40 -> 0h 10m 00s late, Present, no Auto Half-Day)
    r3 = evaluate_shift_rules(gs, datetime(2026, 11, 25, 9, 40, tzinfo=IST), datetime(2026, 11, 25, 12, 40, tzinfo=IST))
    assert r3["is_late"] is True and r3["late_minutes"] == 10 and r3["late_seconds"] == 600
    assert r3["status"] == "Present"
    assert r3["deduction_reason"] is None
    assert r3["work_hours"] == 3.0

    # Seconds precision right after 09:30:00 (09:30:05 IST -> 5 seconds late)
    r4 = evaluate_shift_rules(gs, datetime(2026, 11, 25, 9, 30, 5, tzinfo=IST))
    assert r4["is_late"] is True and r4["late_seconds"] == 5 and r4["late_minutes"] == 0

    # UTC-aware DB datetime normalization (05:07:34 UTC == 10:37:34 IST -> 1h 07m 34s = 4054s late)
    r5 = evaluate_shift_rules(gs, datetime(2026, 11, 30, 5, 7, 34, tzinfo=timezone.utc))
    assert r5["is_late"] is True and r5["late_seconds"] == 4054 and r5["late_minutes"] == 67
    print("[PASS] Attendance 9:30 AM - 6:30 PM shift, On Time vs h/m/s late & UTC->IST normalization verified")


def _req(base_url: str, method: str, path: str, body=None, headers=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Content-Type": "application/json"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(f"{base_url}{path}", data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        return exc.code, json.loads(raw) if raw else None


def _login(base_url: str, email: str, password: str) -> dict:
    status_code, data = _req(base_url, "POST", "/auth/login-json", {"email": email, "password": password})
    assert status_code == 200, f"Login failed for {email}: {status_code} {data}"
    return {"Authorization": f"Bearer {data['access_token']}"}


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_end_to_end_five_roles_admin_onboarding_and_ui():
    port = _find_free_port()
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    base_url = f"http://127.0.0.1:{port}"
    for _ in range(50):
        try:
            st, _ = _req(base_url, "GET", "/api/status")
            if st == 200:
                break
        except Exception:
            time.sleep(0.1)

    rand_tag = random.randint(10000, 99999)
    temp_user_ids: list[int] = []
    temp_emp_ids: list[int] = []
    temp_holiday_ids: list[int] = []
    temp_engage_ids: list[int] = []
    pre_existing_notif_ids: set[int] = set()
    pw = "TestPass@123"

    try:
        with Session(engine) as s:
            pre_existing_notif_ids = {n.id for n in s.exec(select(Notification)).all()}
            depts = s.exec(select(Department).order_by(Department.id)).all()
            desigs = s.exec(select(Designation).order_by(Designation.id)).all()
            dept1_id = depts[0].id
            dept2_id = depts[1].id if len(depts) > 1 else dept1_id
            desig_id = desigs[0].id

            def seed_temp(prefix, role, fname, lname, dept_id, leadership_title=None, manager_id=None, hr_id=None):
                u = User(
                    name=f"{fname} {lname}",
                    email=f"{prefix}_{rand_tag}@example.com",
                    hashed_password=hash_password(pw),
                    role=role,
                    leadership_title=leadership_title,
                    is_active=True,
                )
                s.add(u)
                s.commit()
                s.refresh(u)
                temp_user_ids.append(u.id)

                e = Employee(
                    employee_code=f"TST-{prefix.upper()}-{rand_tag}",
                    firstname=fname,
                    lastname=lname,
                    email=u.email,
                    department_id=dept_id,
                    designation_id=desig_id,
                    manager_id=manager_id,
                    hr_id=hr_id,
                    joining_date=date.today(),
                    user_id=u.id,
                )
                s.add(e)
                s.commit()
                s.refresh(e)
                temp_emp_ids.append(e.id)
                return {"user_id": u.id, "email": u.email, "emp_id": e.id}

            ceo = seed_temp("ceo", "Leadership", "Test", "CEO", dept1_id, leadership_title="CEO")
            director = seed_temp("dir", "Leadership", "Test", "Director", dept2_id, leadership_title="Director", manager_id=ceo["emp_id"])
            hr = seed_temp("hr", "HR", "Test", "HR", dept1_id, manager_id=ceo["emp_id"])
            hr2 = seed_temp("hr2", "HR", "Other", "HR", dept2_id, manager_id=ceo["emp_id"])
            mgr1 = seed_temp("mgr1", "Manager", "Eng", "Manager", dept1_id, manager_id=ceo["emp_id"])
            mgr2 = seed_temp("mgr2", "Manager", "IT", "Manager", dept2_id, manager_id=director["emp_id"])
            adm = seed_temp("adm", "Admin", "Test", "Admin", dept1_id, manager_id=mgr1["emp_id"], hr_id=hr["emp_id"])
            emp1 = seed_temp("emp1", "Employee", "Eng", "Member", dept1_id, manager_id=mgr1["emp_id"], hr_id=hr["emp_id"])
            emp2 = seed_temp("emp2", "Employee", "IT", "Member", dept2_id, manager_id=mgr2["emp_id"], hr_id=hr2["emp_id"])

        h_ceo = _login(base_url, ceo["email"], pw)
        h_dir = _login(base_url, director["email"], pw)
        h_adm = _login(base_url, adm["email"], pw)
        h_hr = _login(base_url, hr["email"], pw)
        h_hr2 = _login(base_url, hr2["email"], pw)
        h_mgr1 = _login(base_url, mgr1["email"], pw)
        h_mgr2 = _login(base_url, mgr2["email"], pw)
        h_emp1 = _login(base_url, emp1["email"], pw)
        h_emp2 = _login(base_url, emp2["email"], pw)
        st_bad_mail, bad_mail_res = _req(base_url, "POST", "/auth/login-json", {"email": f"unknown_{rand_tag}@example.com", "password": pw})
        assert st_bad_mail == 401 and bad_mail_res["detail"] == "Invalid email", bad_mail_res
        st_bad_pw, bad_pw_res = _req(base_url, "POST", "/auth/login-json", {"email": emp1["email"], "password": "WrongPassword@999"})
        assert st_bad_pw == 401 and bad_pw_res["detail"] == "Invalid password", bad_pw_res
        print("[PASS] All 5 role accounts logged in")

        # 1. Verify ONLY Admin can create & delete employees with email + one-time password,
        #    user must change OTP to private password, and ONLY HR can assign role/designation/manager
        new_email = f"newemp_{rand_tag}@example.com"
        otp_pass = "TempOtp@123"
        private_pass = "PrivatePass@999"
        emp_payload = {
            "employee_code": f"EMP-{rand_tag}",
            "firstname": "Temp",
            "lastname": f"User{rand_tag}",
            "email": new_email,
            "password": otp_pass,
            "joining_date": date.today().isoformat(),
        }
        assert _req(base_url, "POST", "/employees/", body=emp_payload, headers=h_hr)[0] == 403
        assert _req(base_url, "POST", "/employees/", body=emp_payload, headers=h_mgr1)[0] == 403
        assert _req(base_url, "POST", "/auth/register", body={"name": "X", "email": f"x{rand_tag}@example.com", "password": "Password123"}, headers=h_hr)[0] == 403

        # Admin must NOT be allowed to assign role, designation, or reporting manager during creation
        assert _req(base_url, "POST", "/employees/", body={**emp_payload, "role": "Manager"}, headers=h_adm)[0] == 403
        assert _req(base_url, "POST", "/employees/", body={**emp_payload, "designation_id": desig_id}, headers=h_adm)[0] == 403
        assert _req(base_url, "POST", "/employees/", body={**emp_payload, "manager_id": mgr1["emp_id"]}, headers=h_adm)[0] == 403

        st, created = _req(base_url, "POST", "/employees/", body=emp_payload, headers=h_adm)
        assert st == 201, created
        assert created["must_change_password"] is True
        assert created["role"] == "Employee"
        assert created["department_id"] is None
        assert created["designation_id"] is None
        assert created["manager_id"] is None
        temp_emp_ids.append(created["id"])
        if created.get("user_id"):
            temp_user_ids.append(created["user_id"])

        # HR must receive notification with new employee's email & OTP credentials; non-HR must not
        _, hr_onboard_notifs = _req(base_url, "GET", "/notifications/", headers=h_hr)
        assert any(
            new_email in n["message"] and otp_pass in n["message"] and not n["is_read"]
            for n in hr_onboard_notifs
        ), hr_onboard_notifs
        for non_hr_hdr in (h_mgr1, h_emp1, h_ceo):
            _, non_hr_notifs = _req(base_url, "GET", "/notifications/", headers=non_hr_hdr)
            assert all(
                new_email not in n["message"] and otp_pass not in n["message"]
                for n in non_hr_notifs
            )

        # New employee logs in with OTP -> blocked from app endpoints until password is changed
        st_otp_login, otp_login_data = _req(base_url, "POST", "/auth/login-json", {"email": new_email, "password": otp_pass})
        assert st_otp_login == 200 and otp_login_data["must_change_password"] is True
        h_new_otp = {"Authorization": f"Bearer {otp_login_data['access_token']}"}
        assert _req(base_url, "GET", "/employees/me", headers=h_new_otp)[0] == 403
        st_getu, getu_data = _req(base_url, "GET", "/auth/getuser", headers=h_new_otp)
        assert st_getu == 200 and getu_data["must_change_password"] is True

        # Cannot reuse OTP as new password
        assert _req(base_url, "POST", "/auth/change-password", body={"current_password": otp_pass, "new_password": otp_pass}, headers=h_new_otp)[0] == 400
        # Change to private password
        st_cp, cp_data = _req(base_url, "POST", "/auth/change-password", body={"current_password": otp_pass, "new_password": private_pass}, headers=h_new_otp)
        assert st_cp == 200 and cp_data["must_change_password"] is False
        # OTP no longer works; private password works and unlocks portal
        assert _req(base_url, "POST", "/auth/login-json", {"email": new_email, "password": otp_pass})[0] == 401
        h_new = _login(base_url, new_email, private_pass)
        st_me, me_data = _req(base_url, "GET", "/employees/me", headers=h_new)
        assert st_me == 200 and me_data["email"] == new_email and me_data["must_change_password"] is False

        # ONLY HR (not Admin, not Manager) can assign role, designation, reporting manager, and individual HR
        assign_body = {
            "role": "Manager",
            "department_id": dept1_id,
            "designation_id": desig_id,
            "manager_id": mgr1["emp_id"],
            "hr_id": hr["emp_id"],
        }
        assert _req(base_url, "PATCH", f"/employees/{created['id']}/assign", body=assign_body, headers=h_adm)[0] == 403
        assert _req(base_url, "PATCH", f"/employees/{created['id']}/assign", body=assign_body, headers=h_mgr1)[0] == 403
        assert _req(base_url, "PUT", f"/employees/{created['id']}", body={"manager_id": mgr1["emp_id"]}, headers=h_adm)[0] == 403
        assert _req(base_url, "PUT", f"/employees/{created['id']}", body={"hr_id": hr["emp_id"]}, headers=h_adm)[0] == 403
        assert _req(base_url, "PUT", f"/employees/{created['id']}", body={"designation_id": desig_id}, headers=h_adm)[0] == 403
        assert _req(base_url, "PUT", f"/employees/{created['id']}", body={"role": "Manager"}, headers=h_adm)[0] == 403

        st_assign, assigned = _req(base_url, "PATCH", f"/employees/{created['id']}/assign", body=assign_body, headers=h_hr)
        assert st_assign == 200, assigned
        assert assigned["role"] == "Manager"
        assert assigned["department_id"] == dept1_id
        assert assigned["designation_id"] == desig_id
        assert assigned["manager_id"] == mgr1["emp_id"]
        assert assigned["hr_id"] == hr["emp_id"]
        assert assigned["hr_name"] == "Test HR"
        assert assigned["employee_code"].startswith("EMP-")

        _, code_dir = _req(base_url, "GET", f"/employees/directory?q={assigned['employee_code']}", headers=h_emp1)
        assert any(d["id"] == created["id"] and d["employee_code"] == assigned["employee_code"] for d in code_dir), code_dir

        # Non-Admin cannot delete; Admin cannot self-delete; Admin can delete employee
        assert _req(base_url, "DELETE", f"/employees/{created['id']}", headers=h_hr)[0] == 403
        assert _req(base_url, "DELETE", f"/employees/{created['id']}", headers=h_mgr1)[0] == 403
        assert _req(base_url, "DELETE", f"/employees/{adm['emp_id']}", headers=h_adm)[0] == 400
        st_del, _ = _req(base_url, "DELETE", f"/employees/{created['id']}", headers=h_adm)
        assert st_del == 200
        assert _req(base_url, "POST", "/auth/login-json", {"email": new_email, "password": private_pass})[0] == 401
        print("[PASS] Admin-only OTP onboarding + forced password change + HR-only role/designation/manager assignment verified")

        # 2. Verify approval routing:
        #    - Leave: Manager & HR both notified on apply; 5-role approval routing; Employee notified on approve/reject
        #    - Work From Home (WFH): Manager-only approval (HR cannot approve/track WFH)
        d1 = (date(2027, 1, 1) + timedelta(days=random.randint(1, 200))).isoformat()
        d2 = (date(2028, 1, 1) + timedelta(days=random.randint(1, 200))).isoformat()
        d3 = (date(2028, 8, 1) + timedelta(days=random.randint(1, 100))).isoformat()

        _, l_types = _req(base_url, "GET", "/leaves/types", headers=h_emp1)
        assert len(l_types) > 0
        lt_id = l_types[0]["id"]

        # Employee Leave -> Assigned Reporting Manager & Assigned HR both get notification -> Manager -> HR -> Employee notified
        st_lv, emp_lv = _req(base_url, "POST", "/leaves/apply", body={"leave_type_id": lt_id, "start_date": d1, "end_date": d1, "reason": "Medical appointment"}, headers=h_emp1)
        assert st_lv == 201 and emp_lv["status"] == "pending_manager", emp_lv
        assert emp_lv["manager_name"] == "Eng Manager"
        assert emp_lv["hr_name"] == "Test HR"

        _, mgr1_notifs_lv = _req(base_url, "GET", "/notifications/", headers=h_mgr1)
        _, hr_notifs_lv = _req(base_url, "GET", "/notifications/", headers=h_hr)
        assert any("Medical appointment" in n["message"] for n in mgr1_notifs_lv), mgr1_notifs_lv
        assert any("Medical appointment" in n["message"] for n in hr_notifs_lv), hr_notifs_lv

        assert _req(base_url, "POST", f"/leaves/{emp_lv['id']}/review", body={"action": "approved"}, headers=h_hr)[0] == 403
        assert _req(base_url, "POST", f"/leaves/{emp_lv['id']}/review", body={"action": "approved"}, headers=h_mgr2)[0] == 403
        assert _req(base_url, "POST", f"/leaves/{emp_lv['id']}/review", body={"action": "approved"}, headers=h_adm)[0] == 403
        _, hr_track_lv = _req(base_url, "GET", "/leaves/hr-tracking", headers=h_hr)
        assert any(l["id"] == emp_lv["id"] for l in hr_track_lv)
        _, hr2_track_lv = _req(base_url, "GET", "/leaves/hr-tracking", headers=h_hr2)
        assert all(l["id"] != emp_lv["id"] for l in hr2_track_lv)

        st_mgr_lv_rev, mgr_lv_rev = _req(base_url, "POST", f"/leaves/{emp_lv['id']}/review", body={"action": "approved"}, headers=h_mgr1)
        assert st_mgr_lv_rev == 200 and mgr_lv_rev["decision"] == "approved" and mgr_lv_rev["approval_level"] == "manager"
        _, hr_pending_lv = _req(base_url, "GET", "/leaves/pending", headers=h_hr)
        assert any(l["id"] == emp_lv["id"] and l["status"] == "pending_hr" for l in hr_pending_lv)
        _, hr2_pending_lv = _req(base_url, "GET", "/leaves/pending", headers=h_hr2)
        assert all(l["id"] != emp_lv["id"] for l in hr2_pending_lv)
        assert _req(base_url, "POST", f"/leaves/{emp_lv['id']}/review", body={"action": "approved"}, headers=h_hr2)[0] == 403
        st_hr_lv_rev, hr_lv_rev = _req(base_url, "POST", f"/leaves/{emp_lv['id']}/review", body={"action": "approved", "comments": "Approved by HR"}, headers=h_hr)
        assert st_hr_lv_rev == 200 and hr_lv_rev["decision"] == "approved" and hr_lv_rev["approval_level"] == "hr"
        _, emp1_lv_list = _req(base_url, "GET", "/leaves/my-leaves", headers=h_emp1)
        assert next(l for l in emp1_lv_list if l["id"] == emp_lv["id"])["status"] == "approved"

        # Requester receives "Leave Approved" notification; ONLY requester's team receives "Team Member On Leave"
        _, emp1_notifs_after_app = _req(base_url, "GET", "/notifications/", headers=h_emp1)
        assert any(n["title"] == "Leave Approved" for n in emp1_notifs_after_app), emp1_notifs_after_app
        _, adm_notifs_team_lv = _req(base_url, "GET", "/notifications/", headers=h_adm)
        assert any(
            n["title"] == "Team Member On Leave: Eng Member" and "Eng Member is on leave" in n["message"]
            for n in adm_notifs_team_lv
        ), adm_notifs_team_lv
        _, mgr1_notifs_team_lv = _req(base_url, "GET", "/notifications/", headers=h_mgr1)
        assert any(
            n["title"] == "Team Member On Leave: Eng Member" and "Eng Member is on leave" in n["message"]
            for n in mgr1_notifs_team_lv
        ), mgr1_notifs_team_lv
        for outside_hdr in (h_emp2, h_mgr2, h_hr2):
            _, out_notifs = _req(base_url, "GET", "/notifications/", headers=outside_hdr)
            assert all("Eng Member" not in n["title"] and "Eng Member is on leave" not in n["message"] for n in out_notifs), out_notifs

        # Leave rejection also notifies requester ("Leave Rejected") & HR ("Leave Rejected by Manager")
        st_lv_rej, emp_lv_rej = _req(base_url, "POST", "/leaves/apply", body={"leave_type_id": lt_id, "start_date": d3, "end_date": d3, "reason": "Personal trip"}, headers=h_emp1)
        assert st_lv_rej == 201
        st_rej_rev, rej_rev = _req(base_url, "POST", f"/leaves/{emp_lv_rej['id']}/review", body={"action": "rejected", "comments": "Sprint release"}, headers=h_mgr1)
        assert st_rej_rev == 200 and rej_rev["decision"] == "rejected"
        _, emp1_lv_list_rej = _req(base_url, "GET", "/leaves/my-leaves", headers=h_emp1)
        assert next(l for l in emp1_lv_list_rej if l["id"] == emp_lv_rej["id"])["status"] == "rejected"
        _, emp1_notifs_after_rej = _req(base_url, "GET", "/notifications/", headers=h_emp1)
        assert any(n["title"] == "Leave Rejected" and "Sprint release" in n["message"] for n in emp1_notifs_after_rej), emp1_notifs_after_rej
        _, hr_notifs_after_rej = _req(base_url, "GET", "/notifications/", headers=h_hr)
        assert any(n["title"] == "Leave Rejected by Manager" for n in hr_notifs_after_rej), hr_notifs_after_rej

        # Manager / HR Leave -> Director / CEO
        st_mgr_lv, mgr_lv = _req(base_url, "POST", "/leaves/apply", body={"leave_type_id": lt_id, "start_date": d1, "end_date": d1, "reason": "IT break"}, headers=h_mgr2)
        assert st_mgr_lv == 201 and mgr_lv["status"] == "pending_leadership"
        assert _req(base_url, "POST", f"/leaves/{mgr_lv['id']}/review", body={"action": "approved"}, headers=h_dir)[1]["decision"] == "approved"

        st_hr_lv, hr_lv = _req(base_url, "POST", "/leaves/apply", body={"leave_type_id": lt_id, "start_date": d2, "end_date": d2, "reason": "HR break"}, headers=h_hr)
        assert st_hr_lv == 201 and hr_lv["status"] == "pending_leadership"
        assert _req(base_url, "POST", f"/leaves/{hr_lv['id']}/review", body={"action": "approved"}, headers=h_ceo)[1]["decision"] == "approved"

        # Admin Leave -> Assigned Manager or HR
        st_adm_lv1, adm_lv1 = _req(base_url, "POST", "/leaves/apply", body={"leave_type_id": lt_id, "start_date": d1, "end_date": d1, "reason": "Admin with manager"}, headers=h_adm)
        assert st_adm_lv1 == 201 and adm_lv1["status"] == "pending_manager"
        assert _req(base_url, "POST", f"/leaves/{adm_lv1['id']}/review", body={"action": "approved"}, headers=h_adm)[0] == 403
        assert _req(base_url, "POST", f"/leaves/{adm_lv1['id']}/review", body={"action": "approved"}, headers=h_mgr1)[1]["decision"] == "approved"

        st_upd, _ = _req(base_url, "PATCH", f"/employees/{adm['emp_id']}/assign", body={"manager_id": None}, headers=h_hr)
        assert st_upd == 200
        st_adm_lv2, adm_lv2 = _req(base_url, "POST", "/leaves/apply", body={"leave_type_id": lt_id, "start_date": d2, "end_date": d2, "reason": "Admin unassigned -> HR"}, headers=h_adm)
        assert st_adm_lv2 == 201 and adm_lv2["status"] == "pending_hr"
        assert _req(base_url, "POST", f"/leaves/{adm_lv2['id']}/review", body={"action": "approved"}, headers=h_hr)[1]["decision"] == "approved"

        # WFH: ONLY Reporting Manager approves (HR cannot approve or track WFH)
        st, emp_wfh = _req(base_url, "POST", "/wfh/apply", body={"start_date": d1, "end_date": d1, "reason": "Remote focus"}, headers=h_emp1)
        assert st == 201 and emp_wfh["status"] == "pending_manager" and emp_wfh["hr_status"] == "skipped", emp_wfh
        assert _req(base_url, "POST", f"/wfh/{emp_wfh['id']}/review", body={"action": "approved"}, headers=h_hr)[0] == 403
        assert _req(base_url, "GET", "/wfh/pending", headers=h_hr)[0] == 403
        assert _req(base_url, "POST", f"/wfh/{emp_wfh['id']}/review", body={"action": "approved"}, headers=h_mgr2)[0] == 403
        assert _req(base_url, "POST", f"/wfh/{emp_wfh['id']}/review", body={"action": "approved"}, headers=h_adm)[0] == 403
        _, hr_track_wfh = _req(base_url, "GET", "/wfh/hr-tracking", headers=h_hr)
        assert hr_track_wfh == []
        _, hr_notifs_wfh = _req(base_url, "GET", "/notifications/", headers=h_hr)
        assert all("Remote focus" not in n["message"] for n in hr_notifs_wfh)
        wfh_app_st, wfh_app_res = _req(base_url, "POST", f"/wfh/{emp_wfh['id']}/review", body={"action": "approved"}, headers=h_mgr1)
        assert wfh_app_st == 200 and wfh_app_res["status"] == "approved" and wfh_app_res["request_type"] == "Work From Home", wfh_app_res

        # On Duty moved from Leaves -> Work From Home / On Duty section (Manager-only approval)
        d_od = (date(2028, 9, 1) + timedelta(days=random.randint(1, 20))).isoformat()
        st_od, emp_od = _req(base_url, "POST", "/wfh/apply", body={"request_type": "On Duty", "start_date": d_od, "end_date": d_od, "reason": "Client office visit"}, headers=h_emp1)
        assert st_od == 201 and emp_od["request_type"] == "On Duty" and emp_od["status"] == "pending_manager", emp_od
        st_od_rev, od_rev_res = _req(base_url, "POST", f"/wfh/{emp_od['id']}/review", body={"action": "approved"}, headers=h_mgr1)
        assert st_od_rev == 200 and od_rev_res["status"] == "approved" and od_rev_res["request_type"] == "On Duty", od_rev_res
        print("[PASS] 5-role Leave approvals (Manager+HR notifications) & Manager-only WFH / On Duty verified")

        # 3. Scoped Employee Visibility & Search (and real DB employees Santhosh / Ashritha present)
        # Assign Project to emp1 & emp2 to verify Project/Department My Team grouping & Manager-only access
        proj_name = f"Project-{rand_tag}"
        assert _req(base_url, "PATCH", f"/employees/{emp1['emp_id']}/assign", body={"project_name": proj_name}, headers=h_hr)[0] == 200
        _, mgr2_team = _req(base_url, "GET", "/employees/?scope=all", headers=h_mgr2)
        mgr2_emails = {e["email"] for e in mgr2_team}
        assert emp2["email"] in mgr2_emails and emp1["email"] not in mgr2_emails
        # Reporting manager ONLY sees their own reporting subtree (not other managers or non-reportees even if in same dept/project)
        _, mgr1_team = _req(base_url, "GET", "/employees/?scope=auto", headers=h_mgr1)
        mgr1_emails = {e["email"] for e in mgr1_team}
        assert emp1["email"] in mgr1_emails and mgr1["email"] in mgr1_emails
        assert mgr2["email"] not in mgr1_emails and emp2["email"] not in mgr1_emails

        # Employee sees teammates in same Department / Project
        _, emp1_team = _req(base_url, "GET", f"/employees/?project={proj_name}", headers=h_emp1)
        assert any(e["email"] == emp1["email"] and e["project_name"] == proj_name for e in emp1_team)
        _, emp1_dept_team = _req(base_url, "GET", f"/employees/?department_id={dept1_id}", headers=h_emp1)
        assert any(e["email"] == emp1["email"] for e in emp1_dept_team)
        assert all(e["department_id"] == dept1_id for e in emp1_dept_team)

        _, s_res = _req(base_url, "GET", "/employees/?q=Santhosh", headers=h_hr)
        assert any(e["email"].lower() == "santhosh@letitbex.com" for e in s_res)
        _, a_res = _req(base_url, "GET", "/employees/?q=Ashritha", headers=h_hr)
        assert any(e["email"].lower() == "ashritha.varla@letitbexai.com" for e in a_res)

        # Company-wide directory search (by employee name ONLY, accessible to regular Employee) + exact fields
        st_dir, dir_res = _req(base_url, "GET", "/employees/directory?q=Santhosh", headers=h_emp1)
        assert st_dir == 200 and len(dir_res) >= 1
        santhosh_dir = next(d for d in dir_res if d["email"].lower() == "santhosh@letitbex.com")
        assert set(santhosh_dir.keys()) == {"id", "employee_code", "name", "email", "role", "manager_name", "manager_email", "hr_name", "hr_email", "profile_pic"}
        assert santhosh_dir["manager_email"] is not None

        # Verify directory returns exact seeded manager email for temp emp1
        _, emp1_dir_check = _req(base_url, "GET", "/employees/directory?q=Eng%20Member", headers=h_emp1)
        emp1_dir_row = next(d for d in emp1_dir_check if d["email"] == emp1["email"])
        assert emp1_dir_row["manager_email"] == mgr1["email"]

        # Searching by manager name ('Ashritha') must return only Ashritha, NOT Santhosh
        _, mgr_name_dir = _req(base_url, "GET", "/employees/directory?q=Ashritha", headers=h_emp1)
        assert all("ashritha" in d["name"].lower() for d in mgr_name_dir)
        assert all(d["email"].lower() != "santhosh@letitbex.com" for d in mgr_name_dir)

        # Optional profile pic upload, update & remove (available to any employee)
        tiny_png = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\rIDATx\x9cc\xf8\xff\xff?"
            b"\x00\x05\xfe\x02\xfeA\x89\x94\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        boundary = "----HRMSTestBoundary7MA4YWxkTrZu0gW"
        mp_body = (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="file"; filename="avatar.png"\r\n'
            "Content-Type: image/png\r\n\r\n"
        ).encode("utf-8") + tiny_png + f"\r\n--{boundary}--\r\n".encode("utf-8")
        up_req = urllib.request.Request(
            f"{base_url}/employees/me/profile-pic",
            data=mp_body,
            headers={**h_emp1, "Content-Type": f"multipart/form-data; boundary={boundary}"},
            method="POST",
        )
        with urllib.request.urlopen(up_req, timeout=10) as up_resp:
            assert up_resp.status == 200
            up_data = json.loads(up_resp.read().decode("utf-8"))
        assert up_data["profile_pic"] and up_data["profile_pic"].startswith("/static/uploads/avatars/")

        _, emp1_dir = _req(base_url, "GET", "/employees/directory?q=Eng%20Member", headers=h_mgr2)
        assert any(d["email"] == emp1["email"] and d["profile_pic"] == up_data["profile_pic"] for d in emp1_dir)

        st_del_pic, del_pic_data = _req(base_url, "DELETE", "/employees/me/profile-pic", headers=h_emp1)
        assert st_del_pic == 200 and del_pic_data["profile_pic"] is None
        print("[PASS] Company directory search & optional profile photo upload/edit/remove verified")

        # Optional employee documents (Aadhaar, PAN, etc.) upload / list / HR lookup / delete
        st_docs_0, docs_0 = _req(base_url, "GET", "/employees/me/documents", headers=h_emp1)
        assert st_docs_0 == 200 and docs_0 == []
        doc_body = (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="document_type"\r\n\r\nAdhaar\r\n'
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="document_number"\r\n\r\n1234-5678-9012\r\n'
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="file"; filename="aadhaar.png"\r\n'
            "Content-Type: image/png\r\n\r\n"
        ).encode("utf-8") + tiny_png + f"\r\n--{boundary}--\r\n".encode("utf-8")
        doc_req = urllib.request.Request(
            f"{base_url}/employees/me/documents",
            data=doc_body,
            headers={**h_emp1, "Content-Type": f"multipart/form-data; boundary={boundary}"},
            method="POST",
        )
        with urllib.request.urlopen(doc_req, timeout=10) as doc_resp:
            assert doc_resp.status == 201
            doc_data = json.loads(doc_resp.read().decode("utf-8"))
        assert doc_data["document_type"] == "Aadhaar"
        assert doc_data["document_number"] == "1234-5678-9012"
        assert doc_data["file_url"].startswith("/static/uploads/documents/")
        st_docs_1, docs_1 = _req(base_url, "GET", "/employees/me/documents", headers=h_emp1)
        assert st_docs_1 == 200 and any(d["id"] == doc_data["id"] for d in docs_1)
        st_hr_docs, hr_docs = _req(base_url, "GET", f"/employees/{emp1['emp_id']}/documents", headers=h_hr)
        assert st_hr_docs == 200 and any(d["id"] == doc_data["id"] for d in hr_docs)
        assert _req(base_url, "GET", f"/employees/{emp1['emp_id']}/documents", headers=h_mgr2)[0] == 403
        assert _req(base_url, "DELETE", f"/employees/me/documents/{doc_data['id']}", headers=h_hr)[0] == 403
        assert _req(base_url, "DELETE", f"/employees/me/documents/{doc_data['id']}", headers=h_emp1)[0] == 200
        print("[PASS] Optional employee documents (Aadhaar, PAN, etc.) verified")

        # Leave types seeded cleanly across roles (no duplicate PTO; On Duty moved to WFH / On Duty section)
        st_lt, leave_types = _req(base_url, "GET", "/leaves/types", headers=h_emp1)
        assert st_lt == 200
        lt_names = {t["name"] for t in leave_types}
        assert {"Annual Leave", "Casual Leave", "Sick Leave", "Earned / Privilege Leave", "Unpaid Leave", "Maternity Leave", "Compensatory Off"}.issubset(lt_names)
        assert "On Duty (Client / Field Work)" not in lt_names
        assert "Paid Time Off" not in lt_names

        # Combined Annual Leave (Role/status/designation-based from Jan to Dec: Employee 15d, Manager 18d, Intern 10d, Notice Period 5d across 3 months; month-to-month carry-forward only)
        _req(
            base_url,
            "PUT",
            f"/employees/{emp1['emp_id']}",
            body={"joining_date": f"{date.today().year - 1}-01-01"},
            headers=h_adm,
        )
        st_bal, bal_list = _req(base_url, "GET", "/leaves/balances", headers=h_emp1)
        assert st_bal == 200 and [b["leave_type_name"] for b in bal_list] == ["Annual Leave", "Unpaid Leave", "Maternity Leave"], bal_list
        ann_bal = bal_list[0]
        unp_bal = bal_list[1]
        mat_bal = bal_list[2]
        assert ann_bal["annual_quota"] == 15.0 and "carry_forward" not in ann_bal and ann_bal["is_accrual"] is True and ann_bal["is_primary"] is True, ann_bal
        assert "Employee" in (ann_bal.get("policy_label") or ""), ann_bal
        assert ann_bal["available_days"] == round(max(0.0, ann_bal["accrued_so_far"] - ann_bal["consumed_days"]), 2), ann_bal
        assert unp_bal["annual_quota"] == 10 and unp_bal["is_accrual"] is False and unp_bal["is_primary"] is True, unp_bal
        assert mat_bal["is_primary"] is False and "Casual Leave" in ann_bal["combined_leave_types"] and "Sick Leave" in ann_bal["combined_leave_types"], (ann_bal, mat_bal)
        avail_before = ann_bal["available_days"]
        consumed_before = ann_bal["consumed_days"]

        # Verify Manager policy (18 days/year)
        mgr1_cur = _req(base_url, "GET", f"/employees/{mgr1['emp_id']}", headers=h_adm)[1]
        orig_mgr_join = mgr1_cur.get("joining_date")
        _req(base_url, "PUT", f"/employees/{mgr1['emp_id']}", body={"joining_date": f"{date.today().year - 1}-01-01"}, headers=h_adm)
        _, mgr_bal_list = _req(base_url, "GET", "/leaves/balances", headers=h_mgr1)
        assert mgr_bal_list[0]["annual_quota"] == 18.0 and "Manager" in (mgr_bal_list[0].get("policy_label") or ""), mgr_bal_list[0]
        if orig_mgr_join:
            _req(base_url, "PUT", f"/employees/{mgr1['emp_id']}", body={"joining_date": orig_mgr_join}, headers=h_adm)

        # Verify Intern policy (10 days/year) & Notice Period policy (5 days across 3 months), then restore emp1
        emp1_cur = _req(base_url, "GET", f"/employees/{emp1['emp_id']}", headers=h_adm)[1]
        orig_emp1_desig = emp1_cur.get("designation_id")
        _, all_desigs = _req(base_url, "GET", "/designations/", headers=h_adm)
        intern_desig = next((d for d in all_desigs if "intern" in d["title"].lower()), None)
        assert intern_desig is not None, all_desigs
        assert _req(base_url, "PATCH", f"/employees/{emp1['emp_id']}/assign", body={"designation_id": intern_desig["id"]}, headers=h_hr)[0] == 200
        _, int_bal_list = _req(base_url, "GET", "/leaves/balances", headers=h_emp1)
        assert int_bal_list[0]["annual_quota"] == 10.0 and "Intern" in (int_bal_list[0].get("policy_label") or ""), int_bal_list[0]

        assert _req(
            base_url,
            "PATCH",
            f"/employees/{emp1['emp_id']}/assign",
            body={"is_notice_period": True, "notice_start_date": date.today().isoformat()},
            headers=h_hr,
        )[0] == 200
        _, np_bal_list = _req(base_url, "GET", "/leaves/balances", headers=h_emp1)
        assert np_bal_list[0]["annual_quota"] == 5.0 and np_bal_list[0]["is_accrual"] is False and "Notice Period" in (np_bal_list[0].get("policy_label") or ""), np_bal_list[0]

        _req(
            base_url,
            "PATCH",
            f"/employees/{emp1['emp_id']}/assign",
            body={"designation_id": orig_emp1_desig, "is_notice_period": False},
            headers=h_hr,
        )

        sick_lt = next(t for t in leave_types if t["name"] == "Sick Leave")
        d_sick = (date(2028, 10, 1) + timedelta(days=random.randint(1, 20))).isoformat()
        st_sk, sk_lv = _req(base_url, "POST", "/leaves/apply", body={"leave_type_id": sick_lt["id"], "start_date": d_sick, "end_date": d_sick, "reason": "Fever rest"}, headers=h_emp1)
        assert st_sk == 201
        assert _req(base_url, "POST", f"/leaves/{sk_lv['id']}/review", body={"action": "approved"}, headers=h_mgr1)[1]["decision"] == "approved"
        assert _req(base_url, "POST", f"/leaves/{sk_lv['id']}/review", body={"action": "approved"}, headers=h_hr)[1]["decision"] == "approved"

        _, bal_after = _req(base_url, "GET", "/leaves/balances", headers=h_emp1)
        ann_after = bal_after[0]
        assert ann_after["consumed_days"] == consumed_before + 1, ann_after
        assert ann_after["available_days"] == round(max(0.0, avail_before - 1.0), 2), (avail_before, ann_after)
        assert bal_after[2]["consumed_days"] == 0

        # Reporting Manager & HR can view employees' leaves taken & remaining days (regular Employee is 403)
        assert _req(base_url, "GET", "/leaves/team-overview", headers=h_emp1)[0] == 403
        st_mgr_ov, mgr_ov = _req(base_url, "GET", "/leaves/team-overview", headers=h_mgr1)
        assert st_mgr_ov == 200
        mgr_emp1_row = next((e for e in mgr_ov["employees"] if e["employee_id"] == emp1["emp_id"]), None)
        assert mgr_emp1_row is not None and mgr_emp1_row["consumed_days"] == ann_after["consumed_days"] and mgr_emp1_row["available_days"] == ann_after["available_days"], mgr_emp1_row
        assert any(l["id"] == sk_lv["id"] and l["leave_type_name"] == "Sick Leave" for l in mgr_emp1_row["leaves"])
        assert all(e["employee_id"] != emp2["emp_id"] for e in mgr_ov["employees"])
        st_hr_ov, hr_ov = _req(base_url, "GET", "/leaves/team-overview", headers=h_hr)
        assert st_hr_ov == 200
        assert any(e["employee_id"] == emp1["emp_id"] for e in hr_ov["employees"])
        assert any(e["employee_id"] == emp2["emp_id"] for e in hr_ov["employees"])

        _req(
            base_url,
            "PUT",
            f"/employees/{emp1['emp_id']}",
            body={"joining_date": date.today().isoformat()},
            headers=h_adm,
        )

        # Update and verify employee personal details on Home summary
        st_pd, pd_res = _req(
            base_url,
            "PATCH",
            "/employees/me/personal-details",
            body={
                "personal_email": f"personal_{rand_tag}@gmail.com",
                "phone": "+91 9876543210",
                "date_of_birth": "1999-05-15",
                "graduation": "B.Tech",
                "father_name": f"Father {rand_tag}",
                "mother_name": f"Mother {rand_tag}",
                "gender": "Female",
                "permanent_address": f"12-34 Main Rd, Nellore {rand_tag}",
                "residential_address": f"56-78 Madhapur, Hyderabad {rand_tag}",
                "emergency_contact_number": "+91 9123456789",
            },
            headers=h_emp1,
        )
        assert st_pd == 200
        assert pd_res["personal_email"] == f"personal_{rand_tag}@gmail.com"
        assert pd_res["graduation"] == "B.Tech"
        assert pd_res["father_name"] == f"Father {rand_tag}"
        assert pd_res["mother_name"] == f"Mother {rand_tag}"
        assert pd_res["gender"] == "Female"
        assert pd_res["permanent_address"] == f"12-34 Main Rd, Nellore {rand_tag}"
        assert pd_res["residential_address"] == f"56-78 Madhapur, Hyderabad {rand_tag}"
        assert pd_res["emergency_contact_number"] == "+91 9123456789"

        _, sum_emp1 = _req(base_url, "GET", "/dashboard/my-summary", headers=h_emp1)
        assert sum_emp1["manager_name"] == "Eng Manager"
        assert sum_emp1["manager_email"] == mgr1["email"]
        assert sum_emp1["hr_name"] == "Test HR"
        assert sum_emp1["hr_email"] == hr["email"]
        assert sum_emp1["personal_email"] == f"personal_{rand_tag}@gmail.com"
        assert sum_emp1["office_email"] == emp1["email"]
        assert sum_emp1["phone"] == "+91 9876543210"
        assert sum_emp1["date_of_birth"] == "1999-05-15"
        assert sum_emp1["joining_date"] == date.today().isoformat()
        assert sum_emp1["graduation"] == "B.Tech"
        assert sum_emp1["father_name"] == f"Father {rand_tag}"
        assert sum_emp1["mother_name"] == f"Mother {rand_tag}"
        assert sum_emp1["gender"] == "Female"
        assert sum_emp1["permanent_address"] == f"12-34 Main Rd, Nellore {rand_tag}"
        assert sum_emp1["residential_address"] == f"56-78 Madhapur, Hyderabad {rand_tag}"
        assert sum_emp1["emergency_contact_number"] == "+91 9123456789"

        # Verify Birthdays & Work Anniversaries celebrations endpoint (only within 15 days)
        today_ist = datetime.now(IST).date()
        dob_today = date(1998, today_ist.month, today_ist.day)
        anniv_1yr = date(today_ist.year - 1, today_ist.month, today_ist.day)
        dob_far = today_ist + timedelta(days=25)
        dob_far_past_year = date(1997, dob_far.month, dob_far.day)
        _req(
            base_url,
            "PATCH",
            "/employees/me/personal-details",
            body={"date_of_birth": dob_today.isoformat()},
            headers=h_emp1,
        )
        _req(
            base_url,
            "PUT",
            f"/employees/{emp1['emp_id']}",
            body={"joining_date": anniv_1yr.isoformat()},
            headers=h_adm,
        )
        _req(
            base_url,
            "PUT",
            f"/employees/{emp2['emp_id']}",
            body={"date_of_birth": dob_far_past_year.isoformat()},
            headers=h_adm,
        )
        st_cel, cel_data = _req(base_url, "GET", "/dashboard/celebrations", headers=h_emp1)
        assert st_cel == 200
        emp1_bday = next(b for b in cel_data["birthdays"] if b["employee_id"] == emp1["emp_id"])
        assert emp1_bday["is_today"] is True and emp1_bday["days_until"] == 0
        assert all(b["employee_id"] != emp2["emp_id"] for b in cel_data["birthdays"])
        assert all(0 <= b["days_until"] <= 15 for b in cel_data["birthdays"])
        emp1_anniv = next(a for a in cel_data["work_anniversaries"] if a["employee_id"] == emp1["emp_id"])
        assert emp1_anniv["is_today"] is True and emp1_anniv["days_until"] == 0 and emp1_anniv["years"] == 1
        # Brand new joiner (0 years today -> next anniv is 365 days away) must NOT appear in <= 15 days list
        assert all(a["employee_id"] != emp2["emp_id"] for a in cel_data["work_anniversaries"])
        assert all(0 <= a["days_until"] <= 15 for a in cel_data["work_anniversaries"])
        print("[PASS] Birthdays, Work Anniversaries (<=15 days) & Personal Details (incl. Date of Joining) verified")

        st_hist, hist_emp1 = _req(base_url, "GET", "/dashboard/history", headers=h_emp1)
        assert st_hist == 200
        assert set(hist_emp1.keys()) == {"leave_history", "wfh_history"}
        assert any(w["id"] == emp_wfh["id"] for w in hist_emp1["wfh_history"])
        # Dashboard History must show strictly each user's OWN history (even for Admin/HR/Managers)
        _, hist_mgr2 = _req(base_url, "GET", "/dashboard/history", headers=h_mgr2)
        assert all(w["employee_id"] == mgr2["emp_id"] for w in hist_mgr2["wfh_history"])
        _, hist_adm = _req(base_url, "GET", "/dashboard/history", headers=h_adm)
        assert all(w["employee_id"] == adm["emp_id"] for w in hist_adm["wfh_history"])
        _, hist_hr = _req(base_url, "GET", "/dashboard/history", headers=h_hr)
        assert all(w["employee_id"] == hr["emp_id"] for w in hist_hr["wfh_history"])

        # Verify requested departments & department-linked designations (including Team Lead & Intern)
        st_d, dept_list = _req(base_url, "GET", "/departments/", headers=h_adm)
        assert st_d == 200
        dept_map = {d["name"]: d["id"] for d in dept_list}
        for req_dept in ["Development", "Testing", "Marketing", "Talent Acquisition", "Business Development", "DevOps", "HR", "IT"]:
            assert req_dept in dept_map, f"Missing department: {req_dept}"

        _, dev_desigs = _req(base_url, "GET", f"/designations/?department_id={dept_map['Development']}", headers=h_adm)
        dev_titles = {g["title"] for g in dev_desigs}
        assert {"Software Engineer", "Team Lead", "Intern"}.issubset(dev_titles)

        _, mkt_desigs = _req(base_url, "GET", f"/designations/?department_id={dept_map['Marketing']}", headers=h_adm)
        mkt_titles = {g["title"] for g in mkt_desigs}
        assert {"Marketing Associate", "Marketing Manager", "Team Lead", "Intern"}.issubset(mkt_titles)

        _, it_desigs = _req(base_url, "GET", f"/designations/?department_id={dept_map['IT']}", headers=h_adm)
        it_titles = {g["title"] for g in it_desigs}
        assert {"IT Manager", "IT Lead", "Intern"}.issubset(it_titles)

        # HR-only holiday create & delete (Admin, Employee, Manager, Leadership get 403; Admin & Employees can view)
        hol_date = (date(2029, 1, 1) + timedelta(days=random.randint(1, 200))).isoformat()
        for non_hr_hdr in (h_adm, h_emp1, h_mgr1, h_ceo):
            assert _req(base_url, "POST", "/holidays/", body={"name": f"Test Holiday {rand_tag}", "holiday_date": hol_date, "description": "Optional"}, headers=non_hr_hdr)[0] == 403
        st_h, hol = _req(base_url, "POST", "/holidays/", body={"name": f"Test Holiday {rand_tag}", "holiday_date": hol_date, "description": "Optional"}, headers=h_hr)
        assert st_h == 201, hol
        assert hol["name"] == f"Test Holiday {rand_tag}"
        for viewer_hdr in (h_adm, h_emp1):
            st_hl, hl_list = _req(base_url, "GET", "/holidays/", headers=viewer_hdr)
            assert st_hl == 200 and any(x["id"] == hol["id"] for x in hl_list)
            assert _req(base_url, "DELETE", f"/holidays/{hol['id']}", headers=viewer_hdr)[0] == 403
        assert _req(base_url, "DELETE", f"/holidays/{hol['id']}", headers=h_ceo)[0] == 403
        st_hd, _ = _req(base_url, "DELETE", f"/holidays/{hol['id']}", headers=h_hr)
        assert st_hd == 204

        # Help Desk flow (Keka-style categories, optional attachment & issue routing):
        st_hcats, hcats = _req(base_url, "GET", "/helpdesk/categories", headers=h_emp1)
        assert st_hcats == 200 and len(hcats) >= 7
        it_cat = next(c for c in hcats if c["category"] == "IT : Network, VPN & Email Access")
        assert it_cat["default_team"] == "IT" and it_cat["assigned_to_email"] and it_cat["description"]
        hr_cat = next(c for c in hcats if c["category"] == "HR : General Employee Support")
        assert hr_cat["assigned_to_email"] == hr["email"] and hr_cat["description"]
        hr_doc_cat = next(c for c in hcats if c["category"] == "HR : Document Related Support")
        assert hr_doc_cat["assigned_to_email"] == hr["email"] and hr_doc_cat["description"]
        mgr_cat = next(c for c in hcats if c["category"] == "Manager : Team & Work Support")
        assert mgr_cat["assigned_to_email"] == mgr1["email"]

        # Upload optional Help Desk ticket attachment (multipart) and link to ticket
        hd_mp_body = (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="file"; filename="vpn_error.png"\r\n'
            "Content-Type: image/png\r\n\r\n"
        ).encode("utf-8") + tiny_png + f"\r\n--{boundary}--\r\n".encode("utf-8")
        hd_up_req = urllib.request.Request(
            f"{base_url}/helpdesk/upload-attachment",
            data=hd_mp_body,
            headers={**h_emp1, "Content-Type": f"multipart/form-data; boundary={boundary}"},
            method="POST",
        )
        with urllib.request.urlopen(hd_up_req, timeout=10) as hd_up_resp:
            assert hd_up_resp.status == 200
            att_res = json.loads(hd_up_resp.read().decode("utf-8"))
        assert att_res["attachment_url"].startswith("/static/uploads/helpdesk/") and att_res["attachment_filename"] == "vpn_error.png", att_res

        # 1) IT ticket -> routed ONLY to IT Manager (mgr2), NOT HR
        st_hd1, t_res = _req(
            base_url,
            "POST",
            "/helpdesk/",
            body={
                "category": "IT : Network, VPN & Email Access",
                "issue_type": "VPN / Wi-Fi / Network Access",
                "priority": "High",
                "subject": "Laptop VPN issue",
                "description": "Cannot connect",
                "attachment_url": att_res["attachment_url"],
                "attachment_filename": att_res["attachment_filename"],
            },
            headers=h_emp1,
        )
        assert st_hd1 == 201 and t_res["status"] == "open" and t_res["ticket_code"].startswith("HD-")
        assert t_res["attachment_url"] == att_res["attachment_url"] and t_res["attachment_filename"] == "vpn_error.png"
        assert t_res["assigned_team"] == "IT" and t_res["issue_type"] == "VPN / Wi-Fi / Network Access"
        _, notifs_it_mgr = _req(base_url, "GET", "/notifications/", headers=h_mgr2)
        assert any(t_res["ticket_code"] in n["title"] for n in notifs_it_mgr)
        _, notifs_hr = _req(base_url, "GET", "/notifications/", headers=h_hr)
        assert all(t_res["ticket_code"] not in n["title"] for n in notifs_hr)
        # Unrelated Reporting Manager (mgr1), non-IT Admin (adm), & CEO must NOT receive notifications or see IT tickets
        for other_hdrs in (h_mgr1, h_adm, h_ceo):
            _, other_notifs = _req(base_url, "GET", "/notifications/", headers=other_hdrs)
            assert all(t_res["ticket_code"] not in n["title"] for n in other_notifs)
            _, other_q = _req(base_url, "GET", "/helpdesk/all", headers=other_hdrs)
            assert all(t["id"] != t_res["id"] for t in other_q)
            assert _req(base_url, "PATCH", f"/helpdesk/{t_res['id']}", body={"status": "resolved"}, headers=other_hdrs)[0] == 403
        assert _req(base_url, "GET", "/helpdesk/all", headers=h_emp1)[0] == 403
        st_it_q, it_q = _req(base_url, "GET", "/helpdesk/all", headers=h_mgr2)
        assert st_it_q == 200 and any(t["id"] == t_res["id"] for t in it_q)
        _, hr_q_before = _req(base_url, "GET", "/helpdesk/all", headers=h_hr)
        assert all(t["id"] != t_res["id"] for t in hr_q_before)
        assert _req(base_url, "PATCH", f"/helpdesk/{t_res['id']}", body={"status": "resolved"}, headers=h_hr)[0] == 403
        st_upd_hd, t_upd = _req(base_url, "PATCH", f"/helpdesk/{t_res['id']}", body={"status": "resolved", "resolution_notes": "VPN profile reset"}, headers=h_mgr2)
        assert st_upd_hd == 200 and t_upd["status"] == "resolved" and t_upd["resolution_notes"] == "VPN profile reset"

        # 2) HR ticket -> routed ONLY to emp1's Individual HR (hr), NOT hr2 or mgr2
        st_hd2, t_hr = _req(
            base_url,
            "POST",
            "/helpdesk/",
            body={
                "category": "HR : General Employee Support",
                "issue_type": "Leave & Attendance Query",
                "priority": "Medium",
                "subject": "Leave balance check",
                "description": "Please check casual leave",
            },
            headers=h_emp1,
        )
        assert st_hd2 == 201 and t_hr["assigned_team"] == "HR" and t_hr["assigned_to_employee_id"] == hr["emp_id"]
        _, hr_q = _req(base_url, "GET", "/helpdesk/all", headers=h_hr)
        assert any(t["id"] == t_hr["id"] for t in hr_q)
        _, hr2_q = _req(base_url, "GET", "/helpdesk/all", headers=h_hr2)
        assert all(t["id"] != t_hr["id"] for t in hr2_q)
        assert _req(base_url, "PATCH", f"/helpdesk/{t_hr['id']}", body={"status": "resolved"}, headers=h_hr2)[0] == 403
        assert _req(base_url, "PATCH", f"/helpdesk/{t_hr['id']}", body={"status": "resolved", "resolution_notes": "Verified"}, headers=h_hr)[1]["status"] == "resolved"

        # 3) Manager / Team Support ticket -> routed ONLY to assigned Reporting Manager (mgr1)
        st_hd3, t_mgr = _req(
            base_url,
            "POST",
            "/helpdesk/",
            body={
                "category": "Manager : Team & Work Support",
                "issue_type": "Project / Task Allocation",
                "priority": "Low",
                "subject": "Sprint task help",
                "description": "Need clarity on module",
            },
            headers=h_emp1,
        )
        assert st_hd3 == 201 and t_mgr["assigned_team"] == "Manager" and t_mgr["assigned_to_employee_id"] == mgr1["emp_id"]
        _, mgr1_q = _req(base_url, "GET", "/helpdesk/all", headers=h_mgr1)
        assert any(t["id"] == t_mgr["id"] for t in mgr1_q)
        assert _req(base_url, "PATCH", f"/helpdesk/{t_mgr['id']}", body={"status": "resolved"}, headers=h_mgr1)[1]["status"] == "resolved"
        print("[PASS] Help Desk Keka-style category & issue routing verified")

        # Attendance clock-in & exact h/m/s late calculation via API
        st_ci, ci_res = _req(base_url, "POST", "/attendance/clock-in", headers=h_emp1)
        assert st_ci == 200, ci_res
        now_ist_check = datetime.now(IST)
        if (now_ist_check.hour, now_ist_check.minute, now_ist_check.second) > (9, 30, 0):
            assert ci_res["attendance"]["is_late"] is True
            assert ci_res["attendance"]["late_seconds"] > 0
        st_hist_att, hist_att = _req(base_url, "GET", "/attendance/my-history", headers=h_emp1)
        assert st_hist_att == 200 and len(hist_att) >= 1
        assert hist_att[0]["is_late"] == ci_res["attendance"]["is_late"]
        assert hist_att[0]["late_seconds"] == ci_res["attendance"]["late_seconds"]
        _, sum_att = _req(base_url, "GET", "/dashboard/my-summary", headers=h_emp1)
        assert sum_att["today_attendance"]["is_late"] == ci_res["attendance"]["is_late"]
        assert sum_att["today_attendance"]["late_seconds"] == ci_res["attendance"]["late_seconds"]
        assert sum_att["shift"]["start_time"] == "09:30" and sum_att["shift"]["end_time"] == "18:30"

        # Team Today Summary (Employees On Time today, Late Arrivals today, Not in yet today)
        st_tts, tts_mgr1 = _req(base_url, "GET", "/attendance/team-today-summary", headers=h_mgr1)
        assert st_tts == 200, tts_mgr1
        scoped_clocked_emails = {p["email"] for p in tts_mgr1["employees_on_time"] + tts_mgr1["late_arrivals"]}
        scoped_not_in_emails = {p["email"] for p in tts_mgr1["not_in_yet"]}
        assert emp1["email"] in scoped_clocked_emails
        assert mgr1["email"] in scoped_not_in_emails
        assert emp2["email"] not in (scoped_clocked_emails | scoped_not_in_emails)
        assert tts_mgr1["on_time_count"] == len(tts_mgr1["employees_on_time"])
        assert tts_mgr1["late_arrivals_count"] == len(tts_mgr1["late_arrivals"])
        assert tts_mgr1["not_in_yet_count"] == len(tts_mgr1["not_in_yet"])
        _, mgr1_emp_cards = _req(base_url, "GET", "/employees/?scope=auto", headers=h_mgr1)
        card_emp1 = next(e for e in mgr1_emp_cards if e["id"] == emp1["emp_id"])
        card_mgr1 = next(e for e in mgr1_emp_cards if e["id"] == mgr1["emp_id"])
        assert card_emp1["is_clocked_in_today"] is True and card_emp1["today_status"] == "In", card_emp1
        assert card_mgr1["is_clocked_in_today"] is False and card_mgr1["today_status"] == "Not in yet", card_mgr1

        # Approved leave covering today shows in My Team (on_leave_today + card status) ONLY for that team
        today_str = datetime.now(IST).date().isoformat()
        st_adm_today_lv, adm_today_lv = _req(
            base_url,
            "POST",
            "/leaves/apply",
            body={"leave_type_id": lt_id, "start_date": today_str, "end_date": today_str, "reason": "Personal leave today"},
            headers=h_adm,
        )
        assert st_adm_today_lv == 201 and adm_today_lv["status"] == "pending_hr", adm_today_lv
        assert _req(base_url, "POST", f"/leaves/{adm_today_lv['id']}/review", body={"action": "approved"}, headers=h_hr)[1]["decision"] == "approved"
        _, tts_emp1_leave = _req(base_url, "GET", "/attendance/team-today-summary", headers=h_emp1)
        assert any(p["id"] == adm["emp_id"] and p["is_my_team"] is True for p in tts_emp1_leave["on_leave_today"]), tts_emp1_leave
        assert tts_emp1_leave["on_leave_count"] == len(tts_emp1_leave["on_leave_today"])
        _, tts_emp2_leave = _req(base_url, "GET", "/attendance/team-today-summary", headers=h_emp2)
        assert all(p["id"] != adm["emp_id"] for p in tts_emp2_leave["on_leave_today"]), tts_emp2_leave
        _, emp1_cards_leave = _req(base_url, "GET", "/employees/?scope=auto", headers=h_emp1)
        card_adm_lv = next(e for e in emp1_cards_leave if e["id"] == adm["emp_id"])
        assert card_adm_lv["is_on_leave_today"] is True and card_adm_lv["today_status"] == "On Leave", card_adm_lv
        print("[PASS] Attendance clock-in late_seconds & team today summary (On Time / Late Arrivals / Not in yet / On Leave) verified")

        # Auto-daily Attendance Log & Calendar (Week Off, Holiday, Absent/Present) + 9:30-18:30
        today_ist_d = datetime.now(IST).date()
        # Pick a holiday date in the current month (not today so today stays clocked-in Present)
        test_hol_date = date(today_ist_d.year, today_ist_d.month, 15 if today_ist_d.day != 15 else 16)
        with Session(engine) as s:
            existing_hol = s.exec(select(Holiday).where(Holiday.holiday_date == test_hol_date)).first()
            if not existing_hol:
                hol_obj = Holiday(name=f"Test Holiday {rand_tag}", holiday_date=test_hol_date, description="Automated Test Holiday")
                s.add(hol_obj)
                s.commit()
                s.refresh(hol_obj)
                temp_holiday_ids.append(hol_obj.id)
                expected_hol_name = hol_obj.name
            else:
                expected_hol_name = existing_hol.name
            # Set mgr2 joining date earlier in the month so past weekdays/weekends auto-generate logs
            mgr2_row = s.get(Employee, mgr2["emp_id"])
            mgr2_row.joining_date = date(today_ist_d.year, today_ist_d.month, 1)
            s.add(mgr2_row)
            s.commit()

        st_cal, cal_res = _req(base_url, "GET", f"/attendance/calendar?year={today_ist_d.year}&month={today_ist_d.month}", headers=h_mgr2)
        assert st_cal == 200 and cal_res["shift_start_time"] == "09:30" and cal_res["shift_end_time"] == "18:30", cal_res
        hol_day_entry = next(d for d in cal_res["days"] if d["date"] == test_hol_date.isoformat())
        assert hol_day_entry["status"] == "Holiday" and hol_day_entry["holiday_name"] == expected_hol_name, hol_day_entry
        assert any(d["status"] == "Week Off" for d in cal_res["days"]), "Calendar must include Week Off days"

        st_logs, logs_res = _req(base_url, "GET", f"/attendance/logs?year={today_ist_d.year}&month={today_ist_d.month}", headers=h_mgr2)
        assert st_logs == 200 and len(logs_res) == today_ist_d.day, f"Expected {today_ist_d.day} daily log rows up to today, got {len(logs_res)}"
        assert any(r["attendance_date"] == today_ist_d.isoformat() for r in logs_res)

        # HR-only Team Attendance with Last 30 Days & Yearly/Monthly filters from joining date
        for non_hr_hdr in (h_mgr1, h_adm, h_ceo, h_emp1):
            assert _req(base_url, "GET", "/attendance/team?days=30", headers=non_hr_hdr)[0] == 403
            assert _req(base_url, "GET", "/attendance/team-bounds", headers=non_hr_hdr)[0] == 403
        st_hr_t30, hr_t30 = _req(base_url, "GET", f"/attendance/team?days=30&q={emp1['email']}", headers=h_hr)
        assert st_hr_t30 == 200 and any(r["employee_id"] == emp1["emp_id"] for r in hr_t30), hr_t30
        st_hr_tm, hr_tm = _req(base_url, "GET", f"/attendance/team?year={today_ist_d.year}&month={today_ist_d.month}&q={mgr2['email']}", headers=h_hr)
        assert st_hr_tm == 200 and len(hr_tm) == today_ist_d.day, hr_tm

        # Yearly + Monthly history from employee's joining date (e.g., Aug 2024)
        with Session(engine) as s:
            mgr2_row = s.get(Employee, mgr2["emp_id"])
            mgr2_row.joining_date = date(2024, 6, 1)
            s.add(mgr2_row)
            s.commit()
        st_bounds, bounds_res = _req(base_url, "GET", "/attendance/team-bounds", headers=h_hr)
        assert st_bounds == 200 and bounds_res["earliest_joining_date"] <= "2024-06-01", bounds_res
        st_aug24, aug24_logs = _req(base_url, "GET", "/attendance/logs?year=2024&month=8", headers=h_mgr2)
        assert st_aug24 == 200 and len(aug24_logs) == 31, f"Expected 31 logs for Aug 2024, got {len(aug24_logs)}"
        st_may24, may24_logs = _req(base_url, "GET", "/attendance/logs?year=2024&month=5", headers=h_mgr2)
        assert st_may24 == 200 and len(may24_logs) == 0, may24_logs
        st_hr_aug24, hr_aug24 = _req(base_url, "GET", f"/attendance/team?year=2024&month=8&q={mgr2['email']}", headers=h_hr)
        assert st_hr_aug24 == 200 and len(hr_aug24) == 31, len(hr_aug24)
        print("[PASS] Auto daily Attendance Log, Calendar & HR-only Team Attendance (Yearly/Monthly from joining date) verified")

        # Session Refresh: /auth/refresh issues a valid replacement token
        st_ref, ref_res = _req(base_url, "POST", "/auth/refresh", headers=h_mgr2)
        assert st_ref == 200 and ref_res.get("access_token"), ref_res
        h_mgr2_refreshed = {"Authorization": f"Bearer {ref_res['access_token']}"}
        st_me_ref, me_ref_res = _req(base_url, "GET", "/auth/getuser", headers=h_mgr2_refreshed)
        assert st_me_ref == 200 and me_ref_res["id"] == mgr2["user_id"], me_ref_res
        print("[PASS] Silent session refresh (/auth/refresh) verified")

        # Dashboard Engage: Post (Announcements with type & draft/active status), Poll (with voting), Praise & Like
        st_post, post_res = _req(base_url, "POST", "/engage/posts", {
            "post_type": "post",
            "title": f"Release Note {rand_tag}",
            "announcement_type": "Company News",
            "status": "draft",
            "content": f"Welcome team {rand_tag}!",
        }, headers=h_emp1)
        assert st_post == 201 and post_res["post_type"] == "post" and post_res["status"] == "draft" and post_res["announcement_type"] == "Company News", post_res
        temp_engage_ids.append(post_res["id"])
        # Draft is visible to author (emp1) but hidden from unrelated peer (mgr2) until published
        assert any(p["id"] == post_res["id"] for p in _req(base_url, "GET", "/engage/feed?post_type=post", headers=h_emp1)[1])
        assert all(p["id"] != post_res["id"] for p in _req(base_url, "GET", "/engage/feed?post_type=post", headers=h_mgr2)[1])
        st_pub, pub_res = _req(base_url, "PATCH", f"/engage/posts/{post_res['id']}", {"status": "active"}, headers=h_emp1)
        assert st_pub == 200 and pub_res["status"] == "active", pub_res
        assert any(p["id"] == post_res["id"] for p in _req(base_url, "GET", "/engage/feed?post_type=post", headers=h_mgr2)[1])

        st_poll, poll_res = _req(base_url, "POST", "/engage/posts", {"post_type": "poll", "content": f"Preferred Work Mode {rand_tag}?", "options": ["On-site", "Hybrid", "Remote"]}, headers=h_hr)
        assert st_poll == 201 and len(poll_res["options"]) == 3, poll_res
        temp_engage_ids.append(poll_res["id"])

        opt_hybrid = next(o for o in poll_res["options"] if o["option_text"] == "Hybrid")
        st_vote, vote_res = _req(base_url, "POST", f"/engage/posts/{poll_res['id']}/vote", {"option_id": opt_hybrid["id"]}, headers=h_emp1)
        assert st_vote == 200 and vote_res["total_votes"] == 1
        assert next(o for o in vote_res["options"] if o["id"] == opt_hybrid["id"])["selected_by_me"] is True

        st_praise, praise_res = _req(base_url, "POST", "/engage/posts", {
            "post_type": "praise",
            "praise_recipient_id": emp1["emp_id"],
            "praise_badge": "Star Performer",
            "content": f"Awesome delivery {rand_tag}!",
        }, headers=h_mgr1)
        assert st_praise == 201 and praise_res["praise_badge"] == "Star Performer" and praise_res["praise_recipient_id"] == emp1["emp_id"]
        temp_engage_ids.append(praise_res["id"])

        st_like, like_res = _req(base_url, "POST", f"/engage/posts/{praise_res['id']}/like", headers=h_emp1)
        assert st_like == 200 and like_res["likes_count"] == 1 and like_res["liked_by_me"] is True

        st_feed, feed_res = _req(base_url, "GET", "/engage/feed", headers=h_emp1)
        assert st_feed == 200 and any(p["id"] == poll_res["id"] for p in feed_res)

        st_art, art_res = _req(base_url, "POST", "/engage/posts", {"post_type": "article", "content": f"Engineering Handbook {rand_tag}"}, headers=h_emp1)
        assert st_art == 201 and art_res["post_type"] == "article", art_res
        temp_engage_ids.append(art_res["id"])

        assert _req(base_url, "DELETE", f"/engage/posts/{post_res['id']}", headers=h_emp1)[0] == 200
        temp_engage_ids.remove(post_res["id"])
        st_30d, logs_30d = _req(base_url, "GET", "/attendance/logs?days=30", headers=h_mgr2)
        assert st_30d == 200 and len(logs_30d) >= 1
        print("[PASS] Engage (Post, Poll, Praise, Article) & 30-day Attendance Logs verified")

        # Work Mode (WFO / Hybrid / Remote) & Location in Personal Details + Organization Directory & Tree
        assert _req(base_url, "PATCH", "/employees/me/personal-details", {"work_mode": "InvalidMode"}, headers=h_emp1)[0] == 400
        st_wm1, wm1 = _req(base_url, "PATCH", "/employees/me/personal-details", {"work_mode": "Hybrid", "location": "Hyderabad"}, headers=h_emp1)
        assert st_wm1 == 200 and wm1["work_mode"] == "Hybrid" and wm1["location"] == "Hyderabad"
        st_wm2, wm2 = _req(base_url, "PATCH", "/employees/me/personal-details", {"work_mode": "Remote", "location": "Bengaluru"}, headers=h_mgr2)
        assert st_wm2 == 200 and wm2["work_mode"] == "Remote" and wm2["location"] == "Bengaluru"
        _, my_sum_wm = _req(base_url, "GET", "/dashboard/my-summary", headers=h_emp1)
        assert my_sum_wm["work_mode"] == "Hybrid" and my_sum_wm["location"] == "Hyderabad"

        st_org_dir, org_dir = _req(base_url, "GET", f"/employees/organization/directory?department_id={dept1_id}&work_mode=Hybrid", headers=h_emp1)
        assert st_org_dir == 200
        assert any(it["email"] == emp1["email"] and it["work_mode"] == "Hybrid" and it["location"] == "Hyderabad" for it in org_dir)
        assert all(it["department_id"] == dept1_id and it["work_mode"] == "Hybrid" for it in org_dir)

        st_org_tree, org_tree = _req(base_url, "GET", "/employees/organization/tree", headers=h_emp1)
        assert st_org_tree == 200 and org_tree["total_employees"] >= 1 and len(org_tree["roots"]) == 1
        root_org = org_tree["roots"][0]
        assert root_org["name"] == "LETITBEX AI Solutions" and root_org.get("is_company_root") is True and root_org.get("node_type") == "organization"
        assert any(ch.get("node_type") == "executive" for ch in root_org.get("children", [])), root_org
        assert any(ch.get("node_type") == "department" for ch in root_org.get("children", [])), root_org
        assert not any(
            ch.get("node_type") == "department" and (ch.get("name") or "").lower() == "executive leadership"
            for ch in root_org.get("children", [])
        ), root_org
        assert not any(ch.get("node_type") == "business_unit" for ch in root_org.get("children", [])), root_org
        # Regular Employee cannot be assigned as Reporting Manager; CEO/CGO cannot have Reporting Manager
        assert _req(base_url, "PATCH", f"/employees/{emp2['emp_id']}/assign", body={"manager_id": emp1["emp_id"]}, headers=h_hr)[0] == 400
        st_ceo_upd, ceo_after_upd = _req(base_url, "PATCH", f"/employees/{ceo['emp_id']}/assign", body={"manager_id": mgr1["emp_id"]}, headers=h_hr)
        assert st_ceo_upd == 200 and ceo_after_upd["manager_id"] is None, ceo_after_upd
        def _tree_contains(nodes, email_target):
            for n in nodes:
                if (n.get("email") or "").lower() == email_target.lower():
                    return True
                if _tree_contains(n.get("children", []), email_target):
                    return True
            return False
        assert _tree_contains(org_tree["roots"], ceo["email"])
        assert _tree_contains(org_tree["roots"], emp1["email"])
        print("[PASS] Work Mode (WFO/Hybrid/Remote) & Organization Directory/Tree verified")

        # Performance (Goals, Self Review, Manager Evaluation, Feedback) + Inbox Auto-Read on Open
        st_g1, g1_res = _req(base_url, "POST", "/performance/goals", {
            "title": f"Deliver API Suite {rand_tag}",
            "category": "Goal",
            "cycle_label": "Q4 2026",
            "weightage": 40,
            "progress": 50,
        }, headers=h_emp1)
        assert st_g1 == 201 and g1_res["status"] == "on_track", g1_res

        st_g_upd, g_upd_res = _req(base_url, "PATCH", f"/performance/goals/{g1_res['id']}", {"progress": 100}, headers=h_emp1)
        assert st_g_upd == 200 and g_upd_res["status"] == "completed", g_upd_res

        st_g2, g2_res = _req(base_url, "POST", "/performance/goals", {
            "employee_id": emp1["emp_id"],
            "title": f"Mentor Onboarding {rand_tag}",
            "category": "KPI",
            "cycle_label": "Q4 2026",
            "weightage": 30,
        }, headers=h_mgr1)
        assert st_g2 == 201 and g2_res["employee_id"] == emp1["emp_id"], g2_res

        st_sr, sr_res = _req(base_url, "POST", "/performance/reviews/self", {
            "cycle_label": "Q4 2026",
            "self_rating": 4,
            "self_comments": f"Delivered sprint deliverables {rand_tag}",
        }, headers=h_emp1)
        assert st_sr == 200 and sr_res["status"] == "pending_review", sr_res

        # Unrelated manager cannot evaluate emp1, direct manager mgr1 can
        assert _req(base_url, "POST", "/performance/reviews/evaluate", {
            "review_id": sr_res["id"],
            "employee_id": emp1["emp_id"],
            "cycle_label": "Q4 2026",
            "manager_rating": 4,
            "manager_feedback": "Unauthorized eval",
        }, headers=h_mgr2)[0] == 403

        st_ev, ev_res = _req(base_url, "POST", "/performance/reviews/evaluate", {
            "review_id": sr_res["id"],
            "employee_id": emp1["emp_id"],
            "cycle_label": "Q4 2026",
            "manager_rating": 4,
            "manager_feedback": f"Consistent high quality delivery {rand_tag}",
        }, headers=h_mgr1)
        assert st_ev == 200 and ev_res["status"] == "completed" and ev_res["final_rating"] == "Exceeds Expectations (4/5)", ev_res

        st_fb, fb_res = _req(base_url, "POST", "/performance/feedback", {
            "to_employee_id": emp1["emp_id"],
            "feedback_type": "Appreciation",
            "rating": 5,
            "message": f"Great ownership on release {rand_tag}",
        }, headers=h_mgr1)
        assert st_fb == 201 and fb_res["feedback_type"] == "Appreciation", fb_res

        st_perf_sum, perf_sum = _req(base_url, "GET", "/performance/summary?cycle_label=Q4%202026", headers=h_emp1)
        assert st_perf_sum == 200 and perf_sum["total_goals"] >= 2 and perf_sum["completed_goals"] >= 1, perf_sum
        assert perf_sum["latest_manager_rating"] == 4 and perf_sum["feedback_received_count"] >= 1, perf_sum

        st_dep_g, dep_g = _req(base_url, "GET", "/performance/goals?scope=department", headers=h_emp1)
        assert st_dep_g == 200 and any(g["id"] == g1_res["id"] for g in dep_g), dep_g
        st_comp_g, comp_g = _req(base_url, "GET", "/performance/goals?scope=company", headers=h_emp1)
        assert st_comp_g == 200 and any(g["id"] == g1_res["id"] for g in comp_g), comp_g

        # 1:1 Meetings: schedule, list, update status & notes, and delete
        st_m1, m1_res = _req(base_url, "POST", "/performance/meetings", {
            "participant_employee_id": mgr1["emp_id"],
            "title": f"Weekly Mentorship Sync {rand_tag}",
            "meeting_type": "Weekly Sync",
            "meeting_mode": "Online Meeting",
            "meeting_date": (date.today() + timedelta(days=3)).isoformat(),
            "meeting_time": "11:30",
            "end_time": "12:30",
            "agenda": "Review sprint tasks and learning progress",
        }, headers=h_emp1)
        assert st_m1 == 201 and m1_res["status"] == "upcoming" and m1_res["meeting_mode"] == "Online Meeting" and m1_res["end_time"] == "12:30" and m1_res["participant_employee_id"] == mgr1["emp_id"], m1_res
        _, emp1_meetings = _req(base_url, "GET", "/performance/meetings", headers=h_emp1)
        assert any(m["id"] == m1_res["id"] for m in emp1_meetings)
        # Unrelated manager mgr2 cannot modify meeting between emp1 & mgr1
        assert _req(base_url, "PATCH", f"/performance/meetings/{m1_res['id']}", {"status": "completed"}, headers=h_mgr2)[0] == 403
        st_m_upd, m_upd = _req(base_url, "PATCH", f"/performance/meetings/{m1_res['id']}", {
            "status": "completed",
            "notes": "Aligned on Q4 API deliverables",
        }, headers=h_mgr1)
        assert st_m_upd == 200 and m_upd["status"] == "completed" and "Aligned" in (m_upd.get("notes") or ""), m_upd
        assert _req(base_url, "DELETE", f"/performance/meetings/{m1_res['id']}", headers=h_emp1)[0] == 204

        # Inbox Auto-Read: opening a notification via GET /notifications/{id} marks it read and drops unread count
        _, emp1_unread_before = _req(base_url, "GET", "/notifications/?unread_only=true", headers=h_emp1)
        assert len(emp1_unread_before) >= 1
        target_notif_id = emp1_unread_before[0]["id"]
        assert emp1_unread_before[0]["is_read"] is False
        st_open, open_res = _req(base_url, "GET", f"/notifications/{target_notif_id}", headers=h_emp1)
        assert st_open == 200 and open_res["is_read"] is True, open_res
        _, emp1_unread_after = _req(base_url, "GET", "/notifications/?unread_only=true", headers=h_emp1)
        assert len(emp1_unread_after) == len(emp1_unread_before) - 1
        assert all(n["id"] != target_notif_id for n in emp1_unread_after)
        # Single notification delete & user-scoped clear all
        assert _req(base_url, "DELETE", f"/notifications/{target_notif_id}", headers=h_emp1)[0] == 200
        assert _req(base_url, "GET", f"/notifications/{target_notif_id}", headers=h_emp1)[0] == 404
        _, mgr1_notifs_before_clear = _req(base_url, "GET", "/notifications/", headers=h_mgr1)
        st_clr, clr_res = _req(base_url, "DELETE", "/notifications/", headers=h_emp1)
        assert st_clr == 200 and clr_res["deleted"] >= 1, clr_res
        _, emp1_after_clear = _req(base_url, "GET", "/notifications/", headers=h_emp1)
        assert len(emp1_after_clear) == 0
        _, mgr1_notifs_after_clear = _req(base_url, "GET", "/notifications/", headers=h_mgr1)
        assert len(mgr1_notifs_after_clear) == len(mgr1_notifs_before_clear)
        print("[PASS] Performance (Goals, Self & Manager Reviews, Feedback) & Inbox auto-read/delete verified")

        # Forgot Password & Reset Password for all users (Employee, Admin, Leadership)
        assert _req(base_url, "POST", "/auth/forgot-password", {"email": f"missing_{rand_tag}@example.com"})[0] == 404
        for target_email, target_new_pw in [
            (emp1["email"], "EmpResetPass@123"),
            (adm["email"], "AdmResetPass@456"),
            (ceo["email"], "CeoResetPass@789"),
        ]:
            st_fp, fp_res = _req(base_url, "POST", "/auth/forgot-password", {"email": target_email})
            assert st_fp == 200 and fp_res.get("reset_code"), fp_res
            assert _req(base_url, "POST", "/auth/reset-password", {
                "email": target_email,
                "reset_code": "000000",
                "new_password": target_new_pw,
            })[0] == 400
            st_rp, rp_res = _req(base_url, "POST", "/auth/reset-password", {
                "email": target_email,
                "reset_code": fp_res["reset_code"],
                "new_password": target_new_pw,
            })
            assert st_rp == 200, rp_res
            # Single-use check: reusing same reset_code fails
            assert _req(base_url, "POST", "/auth/reset-password", {
                "email": target_email,
                "reset_code": fp_res["reset_code"],
                "new_password": "AnotherPass@123",
            })[0] == 400
            # Old password fails, new password succeeds
            assert _req(base_url, "POST", "/auth/login-json", {"email": target_email, "password": pw})[0] == 401
            st_relog, relog_data = _req(base_url, "POST", "/auth/login-json", {"email": target_email, "password": target_new_pw})
            assert st_relog == 200 and relog_data["must_change_password"] is False
        print("[PASS] Forgot Password & Reset Password verified for all user roles")

        # 4. Verify modular React Router structure, production bundle, and UI requirements
        with urllib.request.urlopen(f"{base_url}/", timeout=5) as r:
            served_html = r.read().decode("utf-8")
        assert "HRMS Portal" in served_html
        import re as _re
        js_match = _re.search(r'src=["\']?(/assets/app\.[^"\'\s>]+\.js)', served_html)
        css_match = _re.search(r'href=["\']?(/assets/app\.[^"\'\s>]+\.css)', served_html)
        assert js_match and css_match, served_html
        with urllib.request.urlopen(f"{base_url}{js_match.group(1)}", timeout=5) as rjs:
            assert rjs.status == 200 and "HRMS Portal" in rjs.read().decode("utf-8")
        with urllib.request.urlopen(f"{base_url}{css_match.group(1)}", timeout=5) as rcss:
            assert rcss.status == 200

        assert not os.path.exists(r"C:\HRMS\frontend\app.js")
        src_root = r"C:\HRMS\frontend\src"
        required_src_files = [
            "main.jsx",
            "App.jsx",
            "index.css",
            os.path.join("api", "client.js"),
            os.path.join("utils", "formatters.js"),
            os.path.join("layouts", "PortalLayout.jsx"),
            os.path.join("components", "Avatar.jsx"),
            os.path.join("components", "RequestRoutingBadges.jsx"),
            os.path.join("components", "WorkModeBadge.jsx"),
            os.path.join("components", "OrgTreeNode.jsx"),
            os.path.join("components", "ProfilePicModal.jsx"),
            os.path.join("components", "ChangePasswordModal.jsx"),
            os.path.join("pages", "LoginPage.jsx"),
            os.path.join("pages", "ForceChangePasswordPage.jsx"),
            os.path.join("pages", "DashboardPage.jsx"),
            os.path.join("pages", "AttendancePage.jsx"),
            os.path.join("pages", "LeavesPage.jsx"),
            os.path.join("pages", "WFHPage.jsx"),
            os.path.join("pages", "TeamPage.jsx"),
            os.path.join("pages", "HelpDeskPage.jsx"),
            os.path.join("pages", "HolidaysPage.jsx"),
            os.path.join("pages", "OrganizationPage.jsx"),
            os.path.join("pages", "EngagePage.jsx"),
            os.path.join("pages", "InboxPage.jsx"),
            os.path.join("pages", "PerformancePage.jsx"),
        ]
        src_map = {}
        for rel_p in required_src_files:
            full_p = os.path.join(src_root, rel_p)
            assert os.path.isfile(full_p), f"Missing React source file: {full_p}"
            src_map[rel_p.replace("\\", "/")] = open(full_p, encoding="utf-8").read()
        html = "\n".join(src_map.values())

        app_src = src_map["App.jsx"]
        layout_src = src_map["layouts/PortalLayout.jsx"]
        home_tab_section = src_map["pages/DashboardPage.jsx"]
        att_tab_section = src_map["pages/AttendancePage.jsx"]
        engage_tab_section = src_map["pages/EngagePage.jsx"]
        org_tree_section = src_map["components/OrgTreeNode.jsx"]
        notif_tab_section = src_map["pages/InboxPage.jsx"]
        api_fn_section = src_map["api/client.js"]

        assert "HashRouter" in app_src and "<Routes>" in app_src and "<Route" in app_src
        assert "NavLink" in layout_src and "<Outlet" in layout_src
        assert "useNavigate" in home_tab_section

        assert "HRMS Portal" in html
        assert "KekaHR" not in html
        assert "Me & Attendance" not in html
        assert "Auto Half-Day" not in html
        assert "Half Day" not in html
        assert "Quick Role Switcher" not in html
        assert "ceo@company.com" not in html
        assert "Employee leaves require Manager + HR approval" not in html
        assert "Remote work requests & multi-tier approvals" not in html
        assert "Company-wide holiday calendar" not in html
        assert "Present / Absent status & worked hours" not in html
        assert "Sign in using the email and password provided by your Admin" not in html
        assert "Only Admin can onboard employees and issue login credentials." not in html
        assert "People operations, attendance & approvals in one place." not in html
        assert "Reporting Manager" in html
        assert "History" in html
        assert home_tab_section.index("History (Leaves & WFH)") < home_tab_section.index("Reporting Manager (at bottom of Home)")
        assert home_tab_section.index("Reporting Manager (at bottom of Home)") < home_tab_section.index("Birthdays & Work Anniversaries")
        assert "manager_email" in html
        assert "/employees/directory" in html
        assert "/employees/me/profile-pic" in html
        assert "Profile Photo" in html
        assert "Optional — upload, edit framing, or remove anytime" not in html
        assert "Vertical Adjust" not in html
        assert "Add Profile Photo (Optional)" not in html
        assert "search by employee name or empid" in html.lower()
        assert "Leave & On-Duty Balances" not in html
        leaves_page_src = src_map["pages/LeavesPage.jsx"]
        assert "Leave Balances" in leaves_page_src
        assert "/leaves/balances" in leaves_page_src
        assert "View details" in leaves_page_src
        assert "ACCRUED SO FAR" in leaves_page_src
        assert "ANNUAL QUOTA" in leaves_page_src
        assert "CARRY FORWARD" not in leaves_page_src
        assert "Other Leave Types Available :" in leaves_page_src
        assert leaves_page_src.index("Leave History") < leaves_page_src.index("Leave Balances")
        assert "<svg" in leaves_page_src
        assert "policy_label" not in leaves_page_src
        assert "Employee Leaves" in leaves_page_src
        assert "/leaves/team-overview" in leaves_page_src
        assert "LETITBEX AI Solutions" in src_map["layouts/PortalLayout.jsx"]
        team_page_all_src = src_map["pages/TeamPage.jsx"]
        assert "is_notice_period" in team_page_all_src
        assert "employment_type" not in team_page_all_src
        assert "Contract" not in html and "EMP / CN" not in html and "EMP/CN" not in html
        assert "Contract" not in src_map["pages/DashboardPage.jsx"] and "CN" not in src_map["pages/DashboardPage.jsx"]
        assert "Contract" not in src_map["pages/OrganizationPage.jsx"] and "CN" not in src_map["pages/OrganizationPage.jsx"]
        assert "Contract" not in team_page_all_src and "CN" not in team_page_all_src
        assert "managerCandidates" in team_page_all_src
        assert '<option value="CGO">CGO</option>' in team_page_all_src
        assert "+ Apply Leave" in html
        assert "+ Apply Leave / On Duty" not in html
        wfh_src = src_map["pages/WFHPage.jsx"]
        assert "On Duty" in wfh_src and "Work From Home" in wfh_src
        assert "request_type" in wfh_src
        assert "annual_quota} days" not in html
        assert "Today's Log (IST)" not in html
        assert "Clock Time" in html
        assert "On Time" in html
        assert "late_seconds" in html
        assert "s late" in html
        assert "Personal Details" in html
        assert "Personal Email" in html
        assert "Office Email" in html
        assert "Phone Number" in html
        assert "Date of Birth" in html
        assert "Date of Joining" in html
        assert "Father Name" in html
        assert "Mother Name" in html
        assert "Gender" in html
        assert "Permanent Address" in html
        assert "Residential Address" in html
        assert "Emergency Contact Number" in html
        assert "Birthdays" in html
        assert "Work Anniversaries" in html
        assert "/engage/posts" not in home_tab_section
        assert "/engage/feed" not in home_tab_section
        assert "Create Poll" not in home_tab_section
        assert "Send Praise" not in home_tab_section
        assert "Publish Post" not in home_tab_section
        assert "18:30" in html
        assert "Timings" in html
        assert "Attendance Log" in html
        assert "Calendar" in html
        assert "Week Off" in html
        assert "Arrival" in html
        assert "formatArrivalLabel" in html
        assert "Punctuality" not in att_tab_section
        assert "Last 30 Days" in att_tab_section
        assert "30 DAYS" in att_tab_section
        assert "Attendance Visual" not in att_tab_section
        assert "Clock In" in att_tab_section
        assert "Clock Out" in att_tab_section
        assert "Effective Hours" in att_tab_section
        assert "Break Taken" not in att_tab_section
        assert "Gross Hours" not in att_tab_section
        assert ">Log<" not in att_tab_section
        assert ">Status<" in att_tab_section
        assert "attStatusPillClass(st)" in att_tab_section
        assert "Full day Weekly-off" in att_tab_section
        assert "W-OFF" in att_tab_section
        assert "st === 'Week Off' ? null" in att_tab_section
        assert "/attendance/logs?days=30" in att_tab_section
        assert "Clocked in at" not in att_tab_section
        assert "Joined {effectiveMyJoining}" not in att_tab_section
        assert "All (${allActivity.length})" not in home_tab_section
        assert "/attendance/logs" in html
        assert "/attendance/calendar" in html
        assert "isHROnly" in att_tab_section
        assert "Team Attendance" in att_tab_section
        assert "/attendance/team?" in att_tab_section
        assert "/attendance/team-bounds" in att_tab_section
        assert "buildYearOptions" in att_tab_section
        assert "Attendance Year" in att_tab_section and "Attendance Month" in att_tab_section
        assert "Team Attendance Year" in att_tab_section and "Team Attendance Month" in att_tab_section
        assert 'path="home/*"' in app_src
        assert 'path="personal-details"' in app_src
        assert 'path="documents"' in app_src
        assert "NavLink" in home_tab_section
        assert "/home/dashboard" in home_tab_section
        assert "/home/personal-details" in home_tab_section
        assert "/home/documents" in home_tab_section
        assert "leaveDecisionNotifs" in home_tab_section
        assert "/notifications/?unread_only=true" in home_tab_section
        assert "leaveDecisionNotifs" not in src_map["pages/LeavesPage.jsx"]
        assert "leaveDecisionNotifs" not in src_map["pages/WFHPage.jsx"]
        assert "/notifications" not in src_map["pages/LeavesPage.jsx"]
        assert "/notifications" not in src_map["pages/WFHPage.jsx"]
        assert "path: '/engage'" in layout_src
        assert "ANNOUNCEMENTS" in engage_tab_section
        assert "POLLS" in engage_tab_section
        assert "PRAISE" in engage_tab_section
        assert "ARTICLES" in engage_tab_section
        assert "No Announcements yet" in engage_tab_section
        assert "/engage/feed" in engage_tab_section
        assert "/engage/posts" in engage_tab_section
        assert "Create Poll" in engage_tab_section
        assert "Send Praise" in engage_tab_section
        assert "Publish Post" in engage_tab_section
        assert "Save Draft" in engage_tab_section
        assert "Announcement Type" in engage_tab_section
        assert "Date Range" in engage_tab_section
        assert "Drafts" in engage_tab_section
        assert "No polls found" in engage_tab_section
        assert "Added by" in engage_tab_section
        assert "Unvoted polls only" in engage_tab_section
        assert "Select Department" in engage_tab_section
        assert "Select Location" in engage_tab_section
        assert "/dashboard/celebrations" in html
        assert "Documents" in html
        assert "/employees/me/documents" in html
        assert "Aadhaar" in html
        assert "PAN" in html
        assert "Graduation" in html
        assert "Individual HR" not in html
        assert "Mgr (" not in html
        assert "HR (${" not in html
        assert "Enterprise Workspace" not in html
        assert "HR Assignment" not in html
        assert "Basic & Personal Details" not in html
        assert "Scoped to employees" not in html
        assert "Your profile, contact" not in html
        assert "/employees/me/personal-details" in html
        assert "/leaves/hr-tracking" in html
        assert "/wfh/hr-tracking" not in html
        assert "Help Desk" in html
        assert "/helpdesk/" in html
        assert "/helpdesk/categories" in html
        assert "issue_type" in html
        assert "Search categories" in html
        assert "Raise a ticket" in html
        assert "Open Tickets" in html
        assert "Closed Tickets" in html
        hd_src = src_map["pages/HelpDeskPage.jsx"]
        assert "Subject of the issue in a line" in hd_src
        assert "Ticket title is required" in hd_src
        assert "Attach File" in hd_src
        assert "/helpdesk/upload-attachment" in hd_src
        assert "Pending Manager (Tier 1)" not in html
        assert "Pending HR (Tier 2)" not in html
        assert "Pending Director / CEO" not in html
        assert "Approval Trail" not in html
        today_log_section = home_tab_section.split("{/* Hero Banner & Today's Log */}")[1].split("{/* Role-scoped Pending Approvals */}")[0]
        assert "formatPunctualityLabel" not in today_log_section
        assert "Showing your assigned team members" not in html
        assert "Good day," not in html
        assert "Welcome {summary?.employee_name || user?.name}!" in html
        assert "+ Add Employee" in html
        assert "One-Time Password" in html
        assert "Set Your Private Password" in html
        assert "/auth/change-password" in html
        assert "Forgot password?" in html
        assert "/auth/forgot-password" in html
        assert "/auth/reset-password" in html
        login_page_src = src_map["pages/LoginPage.jsx"]
        assert "noValidate" in login_page_src
        assert "Please fill the details" in login_page_src
        assert "Invalid email" in login_page_src
        assert "fieldErrors.email" in login_page_src
        assert "fieldErrors.password" in login_page_src
        assert "Work Mode" in html
        assert "Location" in html
        assert "Hybrid" in html
        assert "Remote" in html
        assert "On-site" in html
        assert "WFO (Office)" not in html
        assert "Organization" in html
        assert layout_src.index("path: '/holidays'") < layout_src.index("path: '/organization'")
        assert "Employee Directory" in html
        assert "Organization Tree" in html
        assert "Select All" not in src_map["pages/OrganizationPage.jsx"]
        assert "All Departments" in html
        assert "All Work Modes" in html
        assert "inline-flex items-start justify-center gap-8 min-w-full" in html
        assert "WorkModeBadge" not in org_tree_section
        assert "node.location" not in org_tree_section
        assert "/employees/organization/directory" in html
        assert "/employees/organization/tree" in html
        assert "Assign Role & Designation" in html
        assert "By Department" not in html
        assert "By Project" not in html
        assert "All Projects" not in html
        assert "Unassigned Project" not in html
        assert "Search name, dept, code..." in html
        assert "frontend/uploads/" in open("C:\\HRMS\\.gitignore", encoding="utf-8").read()
        assert "canManageHolidays={isHROnly}" in app_src
        assert "isAdminOrHR" not in html
        assert "Reporting team members under your management" in html
        assert "Employees On Time today" in html
        assert "Late Arrivals today" in html
        assert "Not in yet today" in html
        assert "On Leave today" in html
        assert "/attendance/team-today-summary" in html
        team_page_src = src_map["pages/TeamPage.jsx"]
        assert "Team Member On Leave:" in team_page_src
        assert "is on leave" in team_page_src
        team_card_block = team_page_src.split("groupedTeams.map")[1].split("groupedTeams")[0] if "groupedTeams.map" in team_page_src else team_page_src
        assert "{isInToday ? 'In' : isOnLeaveToday ? 'On Leave' : 'Not in yet'}" in team_card_block
        assert "{emp.leadership_title || emp.role}" not in team_card_block
        assert "flex items-start justify-between" in team_card_block and "flex-shrink-0" in team_card_block
        assert "View Employees" in html
        assert "My profile" in html
        assert "Display mode" in html
        assert "Theme color" in html
        assert "User preferences" in html
        assert "Change password" in html
        assert "Logout" in html
        assert "Profile Menu" in html
        aside_section = layout_src.split("{/* Left Sidebar */}")[1].split("</aside>")[0]
        assert "Upload or edit profile photo" not in aside_section
        assert "Change Password" not in aside_section
        assert "Sign Out" not in aside_section
        assert "<span>Project</span>" not in html
        assert "/assign" in html
        assert "Delete" in html
        assert "Regularisation" not in html
        assert "Regularize" not in html
        assert "regularisations" not in html
        assert "window.location.reload" not in api_fn_section
        assert "sessionStorage.getItem('hrms_token')" in api_fn_section
        assert "hrms-unauthorized" in api_fn_section
        assert "/auth/refresh" in app_src
        assert layout_src.index("path: '/notifications'") < layout_src.index("path: '/performance'")
        assert "Welcome to HRMS Goals!" in html
        assert "+ Add goal" in html
        assert "GOALS" in html
        assert "1:1 MEETINGS" in html
        assert "SKILLS" in html
        assert "/performance/goals?scope=department" in html
        assert "/performance/goals?scope=company" in html
        assert "/performance/reviews/self" in html
        assert "/performance/reviews/evaluate" in html
        assert "/performance/feedback" in html
        assert "Mark Read" not in notif_tab_section
        assert "Mark All Read" not in notif_tab_section
        assert "'Read'" not in notif_tab_section
        assert ">Read<" not in notif_tab_section
        assert "'Viewing'" not in notif_tab_section
        assert "All (" not in notif_tab_section
        assert "New (" not in notif_tab_section
        assert "Unread (" not in notif_tab_section
        assert ">Unread<" not in notif_tab_section
        assert "bg-rose-500 text-white" in notif_tab_section
        perf_src = src_map["pages/PerformancePage.jsx"]
        assert "1:1 meetings" in perf_src
        assert "Schedule meeting" in perf_src
        assert "Schedule 1:1 meeting" not in perf_src
        assert "Search meeting types..." in perf_src
        assert "Select All" in perf_src
        assert "Upcoming Meetings" in perf_src and "Pending Meetings" in perf_src and "Completed Meetings" in perf_src
        assert "Schedule Meeting" in perf_src
        assert "Meeting title is required" in perf_src
        assert "In Person" in perf_src and "Online Meeting" in perf_src
        assert "Meeting Agenda" in perf_src and "Career Development Discussion" in perf_src
        assert "UPCOMING MEETINGS" in perf_src
        assert "PENDING MEETINGS" in perf_src
        assert "COMPLETED MEETINGS" in perf_src
        assert "/performance/meetings" in perf_src
        assert "bg-rose-500 text-white" in layout_src.split("title=\"Notifications\"")[1].split("</button>")[0]
        assert "Delete notification" in notif_tab_section
        assert "Clear All" in notif_tab_section
        assert "/notifications/${notif.id}" in notif_tab_section
        assert "/notifications/${notifId}" in notif_tab_section

        from config import BACKEND_HOST, BACKEND_PORT
        assert BACKEND_HOST == "127.0.0.1" and BACKEND_PORT == 8000
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "main.py"), "r", encoding="utf-8") as mf:
            main_src = mf.read()
        assert "host=BACKEND_HOST" in main_src and "port=BACKEND_PORT" in main_src

        frontend_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend")
        frontend_env_path = os.path.join(frontend_dir, ".env")
        assert os.path.isfile(frontend_env_path), f"Missing frontend .env at {frontend_env_path}"
        frontend_env_src = open(frontend_env_path, encoding="utf-8").read()
        assert "REACT_APP_API_URL=http://127.0.0.1:8000" in frontend_env_src
        webpack_src = open(os.path.join(frontend_dir, "webpack.config.js"), encoding="utf-8").read()
        assert "DefinePlugin" in webpack_src and "process.env.REACT_APP_API_URL" in webpack_src
        assert "127.0.0.1:8000" not in webpack_src and "localhost:8000" not in webpack_src
        assert "process.env.REACT_APP_API_URL" in api_fn_section
        assert "127.0.0.1:8000" not in api_fn_section and "localhost:8000" not in api_fn_section
        print("[PASS] Modular React Router UI, Delete button, Present/Absent status & shift timing verified")
        print("\nALL C:\\HRMS VERIFICATION CHECKS PASSED!")
    finally:
        server.should_exit = True
        thread.join(timeout=3)
        with Session(engine) as s:
            emp_id_set = set(temp_emp_ids)
            user_id_set = set(temp_user_ids)
            for e in s.exec(select(Employee)).all():
                changed = False
                if e.manager_id in emp_id_set:
                    e.manager_id = None
                    changed = True
                if e.hr_id in emp_id_set:
                    e.hr_id = None
                    changed = True
                if changed:
                    s.add(e)
            s.commit()
            for la in s.exec(select(LeaveApproval)).all():
                lr = s.get(LeaveRequest, la.leave_request_id)
                if la.approver_user_id in user_id_set or (lr and lr.employee_id in emp_id_set):
                    s.delete(la)
            s.commit()
            for model in (LeaveRequest, Attendance, WFHRequest, RegularisationRequest, OvertimeRequest, HelpDeskTicket, EmployeeDocument, PerformanceGoal, PerformanceReview):
                for row in s.exec(select(model)).all():
                    if row.employee_id in emp_id_set:
                        s.delete(row)
            for pf in s.exec(select(PerformanceFeedback)).all():
                if pf.to_employee_id in emp_id_set or pf.from_user_id in user_id_set:
                    s.delete(pf)
            for pm in s.exec(select(PerformanceMeeting)).all():
                if pm.organizer_employee_id in emp_id_set or pm.participant_employee_id in emp_id_set:
                    s.delete(pm)
            for n in s.exec(select(Notification)).all():
                if n.user_id in user_id_set or n.id not in pre_existing_notif_ids:
                    s.delete(n)
            s.commit()
            for post_id in temp_engage_ids:
                for v in s.exec(select(EngagePollVote).where(EngagePollVote.post_id == post_id)).all():
                    s.delete(v)
                for o in s.exec(select(EngagePollOption).where(EngagePollOption.post_id == post_id)).all():
                    s.delete(o)
                for lk in s.exec(select(EngageLike).where(EngageLike.post_id == post_id)).all():
                    s.delete(lk)
                p_obj = s.get(EngagePost, post_id)
                if p_obj:
                    s.delete(p_obj)
            for hid in temp_holiday_ids:
                h_obj = s.get(Holiday, hid)
                if h_obj:
                    s.delete(h_obj)
            for eid in emp_id_set:
                emp = s.get(Employee, eid)
                if emp:
                    s.delete(emp)
            s.commit()
            for uid in user_id_set:
                u = s.get(User, uid)
                if u:
                    s.delete(u)
            s.commit()


if __name__ == "__main__":
    test_shift_rules_and_duration()
    test_end_to_end_five_roles_admin_onboarding_and_ui()

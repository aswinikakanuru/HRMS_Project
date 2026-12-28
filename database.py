from sqlalchemy import inspect, text
from sqlmodel import SQLModel, create_engine, Session, select
from config import DATABASE_URL

engine = create_engine(DATABASE_URL, echo=False)


def migrate_postgres_schema():
    """Idempotently add new columns to existing PostgreSQL/SQLite tables without dropping data."""
    inspector = inspect(engine)
    migrations = {
        "users": {
            "leadership_title": "VARCHAR(100)",
            "must_change_password": "BOOLEAN NOT NULL DEFAULT FALSE",
            "reset_token_hash": "VARCHAR(255)",
            "reset_token_expires_at": "TIMESTAMP WITH TIME ZONE",
        },
        "employees": {
            "shift_id": "INTEGER REFERENCES shifts(id)",
            "profile_pic": "TEXT",
            "hr_id": "INTEGER REFERENCES employees(id)",
            "personal_email": "VARCHAR(255)",
            "graduation": "VARCHAR(255)",
            "project_name": "VARCHAR(150)",
            "work_mode": "VARCHAR(30) NOT NULL DEFAULT 'On-site'",
            "location": "VARCHAR(150)",
            "father_name": "VARCHAR(150)",
            "mother_name": "VARCHAR(150)",
            "gender": "VARCHAR(40)",
            "permanent_address": "TEXT",
            "residential_address": "TEXT",
            "emergency_contact_number": "VARCHAR(40)",
            "is_notice_period": "BOOLEAN NOT NULL DEFAULT FALSE",
            "notice_start_date": "DATE",
        },
        "attendance": {
            "shift_id": "INTEGER REFERENCES shifts(id)",
            "work_hours": "DOUBLE PRECISION NOT NULL DEFAULT 0.0",
            "is_late": "BOOLEAN NOT NULL DEFAULT FALSE",
            "late_minutes": "INTEGER NOT NULL DEFAULT 0",
            "late_seconds": "INTEGER NOT NULL DEFAULT 0",
            "is_early_out": "BOOLEAN NOT NULL DEFAULT FALSE",
            "early_out_minutes": "INTEGER NOT NULL DEFAULT 0",
            "detected_ot_hours": "DOUBLE PRECISION NOT NULL DEFAULT 0.0",
            "overtime_hours": "DOUBLE PRECISION NOT NULL DEFAULT 0.0",
            "ot_approved": "BOOLEAN NOT NULL DEFAULT FALSE",
            "deduction_reason": "VARCHAR(255)",
            "is_regularised": "BOOLEAN NOT NULL DEFAULT FALSE",
            "regularisation_remarks": "VARCHAR(255)",
        },
        "leave_requests": {
            "manager_status": "VARCHAR(30) NOT NULL DEFAULT 'pending'",
            "manager_comments": "TEXT",
            "hr_status": "VARCHAR(30) NOT NULL DEFAULT 'pending'",
            "hr_comments": "TEXT",
            "leadership_status": "VARCHAR(30) NOT NULL DEFAULT 'skipped'",
            "leadership_comments": "TEXT",
        },
        "wfh_requests": {
            "request_type": "VARCHAR(40) NOT NULL DEFAULT 'Work From Home'",
            "manager_status": "VARCHAR(30) NOT NULL DEFAULT 'pending'",
            "manager_comments": "TEXT",
            "hr_status": "VARCHAR(30) NOT NULL DEFAULT 'pending'",
            "hr_comments": "TEXT",
            "leadership_status": "VARCHAR(30) NOT NULL DEFAULT 'skipped'",
            "leadership_comments": "TEXT",
        },
        "helpdesk_tickets": {
            "issue_type": "VARCHAR(150)",
            "assigned_team": "VARCHAR(50)",
            "assigned_to_employee_id": "INTEGER REFERENCES employees(id)",
            "assigned_to_name": "VARCHAR(255)",
            "assigned_to_email": "VARCHAR(255)",
            "attachment_url": "TEXT",
            "attachment_filename": "VARCHAR(255)",
        },
        "performance_meetings": {
            "meeting_mode": "VARCHAR(40) NOT NULL DEFAULT 'In Person'",
            "end_time": "VARCHAR(20) NOT NULL DEFAULT '12:00'",
        },
        "engage_posts": {
            "title": "VARCHAR(255)",
            "announcement_type": "VARCHAR(80) NOT NULL DEFAULT 'General'",
            "status": "VARCHAR(30) NOT NULL DEFAULT 'active'",
        },
    }

    with engine.begin() as conn:
        for table, cols in migrations.items():
            if not inspector.has_table(table):
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for col_name, col_def in cols.items():
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}"))

        if engine.dialect.name == "postgresql" and inspector.has_table("employees"):
            emp_cols = {c["name"]: c for c in inspector.get_columns("employees")}
            for nullable_col in ("department_id", "designation_id"):
                col_meta = emp_cols.get(nullable_col)
                if col_meta and col_meta.get("nullable") is False:
                    conn.execute(text(f"ALTER TABLE employees ALTER COLUMN {nullable_col} DROP NOT NULL"))


def seed_initial_shifts():
    """Ensure base shift definitions exist without creating unwanted demo users."""
    from models.shift import Shift
    from models.employee import Employee

    with Session(engine) as session:
        default_shifts = [
            Shift(
                name="General Shift",
                code="GS",
                start_time="09:30",
                end_time="18:30",
                grace_period_mins=0,
                late_half_day_threshold_mins=60,
                early_out_half_day_threshold_mins=60,
                half_day_threshold_hours=4.5,
                full_day_hours=9.0,
                is_rotational=False,
                description="Standard 9:30 AM - 6:30 PM day shift.",
            ),
            Shift(
                name="Morning Shift",
                code="MS",
                start_time="08:00",
                end_time="17:00",
                grace_period_mins=15,
                late_half_day_threshold_mins=60,
                early_out_half_day_threshold_mins=60,
                half_day_threshold_hours=4.5,
                full_day_hours=9.0,
                is_rotational=False,
                description="Early Morning 8 AM - 5 PM shift.",
            ),
            Shift(
                name="Evening Shift",
                code="ES",
                start_time="14:00",
                end_time="23:00",
                grace_period_mins=15,
                late_half_day_threshold_mins=60,
                early_out_half_day_threshold_mins=60,
                half_day_threshold_hours=4.5,
                full_day_hours=9.0,
                is_rotational=False,
                description="Evening 2 PM - 11 PM shift.",
            ),
            Shift(
                name="Night Shift",
                code="NS",
                start_time="22:00",
                end_time="07:00",
                grace_period_mins=15,
                late_half_day_threshold_mins=60,
                early_out_half_day_threshold_mins=60,
                half_day_threshold_hours=4.5,
                full_day_hours=9.0,
                is_rotational=False,
                description="Overnight 10 PM - 7 AM shift.",
            ),
            Shift(
                name="Rotational Shift",
                code="RS",
                start_time="08:00",
                end_time="17:00",
                grace_period_mins=15,
                late_half_day_threshold_mins=60,
                early_out_half_day_threshold_mins=60,
                half_day_threshold_hours=4.5,
                full_day_hours=9.0,
                is_rotational=True,
                rotation_pattern="Morning -> Evening -> Night Weekly",
                description="Weekly rotational shift.",
            ),
        ]
        for s in default_shifts:
            existing_shift = session.exec(select(Shift).where(Shift.code == s.code)).first()
            if not existing_shift:
                session.add(s)
            elif s.code == "GS":
                existing_shift.start_time = "09:30"
                existing_shift.end_time = "18:30"
                existing_shift.grace_period_mins = 0
                existing_shift.full_day_hours = 9.0
                existing_shift.description = "Standard 9:30 AM - 6:30 PM day shift."
                session.add(existing_shift)
        session.commit()

        gs_shift = session.exec(select(Shift).where(Shift.code == "GS")).first()
        if gs_shift:
            for emp in session.exec(select(Employee).where(Employee.shift_id == None)).all():
                emp.shift_id = gs_shift.id
                session.add(emp)
            session.commit()


def seed_org_catalog():
    """Ensure all standard departments and department-specific designations (incl. Team Lead & Intern) exist."""
    from models.department import Department
    from models.designation import Designation
    from models.employee import Employee
    from models.user import User

    org_catalog = [
        ("Development", "Software & product engineering", [
            "Director",
            "Software Engineer",
            "Senior Software Engineer",
            "Frontend Developer",
            "Backend Developer",
            "Full Stack Developer",
            "Team Lead",
            "Engineering Manager",
            "Intern",
        ]),
        ("Testing", "Quality assurance & software testing", [
            "QA Engineer",
            "Senior QA Engineer",
            "Automation Test Engineer",
            "Team Lead",
            "QA Manager",
            "Intern",
        ]),
        ("Marketing", "Brand, digital & growth marketing", [
            "Marketing Associate",
            "Digital Marketing Executive",
            "Content Strategist",
            "Team Lead",
            "Marketing Manager",
            "Intern",
        ]),
        ("Talent Acquisition", "Recruitment & talent hiring", [
            "Talent Acquisition Specialist",
            "Technical Recruiter",
            "Senior Recruiter",
            "Team Lead",
            "Talent Acquisition Manager",
            "Intern",
        ]),
        ("Business Development", "Client partnerships & revenue growth", [
            "Business Development Associate",
            "Business Development Executive",
            "Account Executive",
            "Team Lead",
            "Business Development Manager",
            "Intern",
        ]),
        ("DevOps", "Cloud infrastructure, CI/CD & reliability", [
            "DevOps Engineer",
            "Senior DevOps Engineer",
            "Site Reliability Engineer",
            "Cloud Engineer",
            "Team Lead",
            "DevOps Manager",
            "Intern",
        ]),
        ("HR", "Human resources & people operations", [
            "HR Executive",
            "HR Generalist",
            "HR Business Partner",
            "HR Lead",
            "HR Manager",
            "Intern",
        ]),
        ("IT", "Corporate IT systems & support", [
            "IT Support Engineer",
            "IT Systems Engineer",
            "Network Administrator",
            "IT Lead",
            "IT Manager",
            "Intern",
        ]),
        ("Executive Leadership", "C-suite executives (CEO & CGO)", [
            "Chief Executive Officer",
            "Chief Growth Officer",
        ]),
    ]

    with Session(engine) as session:
        # Normalize legacy department names cleanly without breaking foreign keys
        eng_dept = session.exec(select(Department).where(Department.name == "Engineering")).first()
        dev_dept = session.exec(select(Department).where(Department.name == "Development")).first()
        if eng_dept and not dev_dept:
            eng_dept.name = "Development"
            eng_dept.description = "Software & product engineering"
            session.add(eng_dept)
            session.commit()

        hr_full = session.exec(select(Department).where(Department.name == "Human Resources")).first()
        hr_short = session.exec(select(Department).where(Department.name == "HR")).first()
        if hr_full and not hr_short:
            hr_full.name = "HR"
            hr_full.description = "Human resources & people operations"
            session.add(hr_full)
            session.commit()

        dept_by_name = {d.name: d for d in session.exec(select(Department)).all()}
        for dept_name, dept_desc, titles in org_catalog:
            dept = dept_by_name.get(dept_name)
            if not dept:
                dept = Department(name=dept_name, description=dept_desc)
                session.add(dept)
                session.commit()
                session.refresh(dept)
                dept_by_name[dept_name] = dept

        # Move misplaced Director designation & non-CEO/CGO employees from Executive Leadership -> Development
        exec_dept = dept_by_name.get("Executive Leadership")
        dev_dept_row = dept_by_name.get("Development")
        if exec_dept and dev_dept_row:
            exec_dir_desig = session.exec(
                select(Designation).where(
                    Designation.title == "Director",
                    Designation.department_id == exec_dept.id,
                )
            ).first()
            dev_dir_desig = session.exec(
                select(Designation).where(
                    Designation.title == "Director",
                    Designation.department_id == dev_dept_row.id,
                )
            ).first()
            if exec_dir_desig:
                if not dev_dir_desig:
                    exec_dir_desig.department_id = dev_dept_row.id
                    session.add(exec_dir_desig)
                    session.commit()
                    dev_dir_desig = exec_dir_desig
                else:
                    for emp in session.exec(select(Employee).where(Employee.designation_id == exec_dir_desig.id)).all():
                        emp.designation_id = dev_dir_desig.id
                        emp.department_id = dev_dept_row.id
                        session.add(emp)
                    session.commit()
                    session.delete(exec_dir_desig)
                    session.commit()
            for emp in session.exec(select(Employee).where(Employee.department_id == exec_dept.id)).all():
                u_row = session.get(User, emp.user_id) if emp.user_id else None
                d_row = session.get(Designation, emp.designation_id) if emp.designation_id else None
                combined_exec = f"{u_row.leadership_title or '' if u_row else ''} {d_row.title or '' if d_row else ''}".lower()
                is_c_suite = any(k in combined_exec for k in ("ceo", "cgo", "chief executive", "chief growth"))
                if not is_c_suite:
                    emp.department_id = dev_dept_row.id
                    if dev_dir_desig and (not d_row or "director" in (d_row.title or "").lower()):
                        emp.designation_id = dev_dir_desig.id
                    session.add(emp)
            session.commit()

        # Fix historical IT Lead mapped to dept 1 -> move to IT department if IT exists
        it_dept = dept_by_name.get("IT")
        if it_dept:
            misplaced_it_lead = session.exec(
                select(Designation).where(Designation.title == "IT Lead", Designation.department_id != it_dept.id)
            ).first()
            if misplaced_it_lead:
                existing_it_lead = session.exec(
                    select(Designation).where(Designation.title == "IT Lead", Designation.department_id == it_dept.id)
                ).first()
                if not existing_it_lead:
                    misplaced_it_lead.department_id = it_dept.id
                    session.add(misplaced_it_lead)
                    session.commit()

        # Deduplicate designations within the same (department_id, title) safely
        all_desigs = session.exec(select(Designation).order_by(Designation.id)).all()
        seen_keys: dict[tuple, int] = {}
        for g in all_desigs:
            key = (g.department_id, (g.title or "").strip().lower())
            if key in seen_keys:
                canonical_id = seen_keys[key]
                for emp in session.exec(select(Employee).where(Employee.designation_id == g.id)).all():
                    emp.designation_id = canonical_id
                    session.add(emp)
                session.commit()
                session.delete(g)
                session.commit()
            else:
                seen_keys[key] = g.id

        # Seed missing designations per department
        for dept_name, _, titles in org_catalog:
            dept = dept_by_name[dept_name]
            existing_titles = {
                (g.title or "").strip().lower()
                for g in session.exec(select(Designation).where(Designation.department_id == dept.id)).all()
            }
            for title in titles:
                if title.lower() not in existing_titles:
                    session.add(Designation(title=title, department_id=dept.id))
                    existing_titles.add(title.lower())
        session.commit()


def seed_leave_types():
    """Ensure distinct leave types exist across all roles and departments (On Duty lives under WFH / On Duty)."""
    from models.leave_type import LeaveType

    leave_catalog = [
        ("Annual Leave", 15, "Combined Annual Pool Includes: Casual Leave · Sick Leave · Earned / Privilege Leave · Compensatory Off · Bereavement Leave · Parental Leave"),
        ("Casual Leave", 15, "Part of combined Annual Leave pool for short planned or urgent time off"),
        ("Sick Leave", 15, "Part of combined Annual Leave pool for medical recovery, illness, or doctor consultations"),
        ("Earned / Privilege Leave", 15, "Part of combined Annual Leave pool for planned vacations and extended time off"),
        ("Unpaid Leave", 10, "Loss-of-pay leave when paid leave balances are exhausted"),
        ("Maternity Leave", 180, "Paid maternity care and recovery leave (separate from combined Annual Leave)"),
        ("Compensatory Off", 15, "Part of combined Annual Leave pool earned for weekend, holiday, or on-call work"),
        ("Bereavement Leave", 15, "Part of combined Annual Leave pool for immediate family bereavement"),
        ("Parental Leave", 15, "Part of combined Annual Leave pool for paternity or adoptive care"),
    ]

    with Session(engine) as session:
        # Deactivate legacy "On Duty (Client / Field Work)" leave type (moved to WFH / On Duty section)
        legacy_od = session.exec(select(LeaveType).where(LeaveType.name == "On Duty (Client / Field Work)")).first()
        if legacy_od and legacy_od.is_active:
            legacy_od.is_active = False
            session.add(legacy_od)
            session.commit()

        # Replace legacy duplicate-quota "Paid Time Off" with "Sick Leave" if "Sick Leave" doesn't exist
        pto = session.exec(select(LeaveType).where(LeaveType.name == "Paid Time Off")).first()
        sick = session.exec(select(LeaveType).where(LeaveType.name == "Sick Leave")).first()
        if pto and not sick:
            pto.name = "Sick Leave"
            pto.annual_quota = 8
            pto.description = "Medical recovery, illness, or doctor consultations"
            pto.is_active = True
            session.add(pto)
            session.commit()

        existing_map = {
            (lt.name or "").strip().lower(): lt
            for lt in session.exec(select(LeaveType)).all()
        }
        for name, quota, desc in leave_catalog:
            lt = existing_map.get(name.lower())
            if not lt:
                session.add(LeaveType(name=name, annual_quota=quota, description=desc, is_active=True))
            else:
                lt.annual_quota = quota
                lt.description = desc
                lt.is_active = True
                session.add(lt)
        session.commit()


def create_db_tables():
    SQLModel.metadata.create_all(engine)
    migrate_postgres_schema()
    seed_initial_shifts()
    seed_org_catalog()
    seed_leave_types()


def get_session():
    with Session(engine) as session:
        yield session


def check_db_connection():
    try:
        with Session(engine) as session:
            session.connection()
        print("PostgreSQL connected successfully.")
    except Exception as e:
        print("Database connection failed:", e)

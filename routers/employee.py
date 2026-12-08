from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlmodel import Session

from database import get_session
from dependencies.auth import get_current_employee, get_current_user, require_roles
from models.employee import Employee
from models.user import User
from schemas.employee import (
    EmployeeCreate,
    EmployeeDirectoryItem,
    EmployeeDocumentResponse,
    EmployeeHRAssignment,
    EmployeePersonalDetailsUpdate,
    EmployeeResponse,
    EmployeeUpdate,
    OrganizationDirectoryItem,
    OrganizationTreeResponse,
)
from services.approval_service import get_visible_employee_ids
from services.employee_service import (
    assign_employee_by_hr,
    create_employee as create_employee_service,
    delete_employee as delete_employee_service,
    delete_my_document,
    format_employee,
    get_employee_by_id,
    get_organization_directory,
    get_organization_tree,
    get_scoped_employees,
    list_employee_documents,
    remove_my_profile_pic,
    search_company_directory,
    update_employee as update_employee_service,
    update_my_personal_details,
    update_my_profile_pic,
    upload_my_document,
)

router = APIRouter(prefix="/employees", tags=["Employees"])


@router.post("/", response_model=EmployeeResponse, status_code=status.HTTP_201_CREATED)
def create_employee(
    emp_data: EmployeeCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["Admin"])),
):
    """Only Admin can onboard new employees and create their login email & password."""
    return create_employee_service(session, emp_data, created_by_user=current_user)


@router.get("/me", response_model=EmployeeResponse)
def get_my_profile(
    session: Session = Depends(get_session),
    current_employee: Employee = Depends(get_current_employee),
):
    return format_employee(session, current_employee)


@router.patch("/me/personal-details", response_model=EmployeeResponse)
@router.put("/me/personal-details", response_model=EmployeeResponse)
def update_my_personal_profile(
    data: EmployeePersonalDetailsUpdate,
    session: Session = Depends(get_session),
    current_employee: Employee = Depends(get_current_employee),
):
    """Update the signed-in employee's personal details (name, personal email, phone, DOB, graduation)."""
    return update_my_personal_details(session=session, emp=current_employee, data=data)


@router.post("/me/profile-pic", response_model=EmployeeResponse)
async def upload_my_profile_pic(
    file: UploadFile = File(...),
    session: Session = Depends(get_session),
    current_employee: Employee = Depends(get_current_employee),
):
    """Upload or replace the signed-in employee's optional profile picture."""
    file_bytes = await file.read()
    return update_my_profile_pic(
        session=session,
        emp=current_employee,
        file_bytes=file_bytes,
        content_type=file.content_type or "",
        filename=file.filename,
    )


@router.delete("/me/profile-pic", response_model=EmployeeResponse)
def delete_my_profile_pic(
    session: Session = Depends(get_session),
    current_employee: Employee = Depends(get_current_employee),
):
    """Remove the signed-in employee's profile picture."""
    return remove_my_profile_pic(session=session, emp=current_employee)


@router.get("/me/documents", response_model=list[EmployeeDocumentResponse])
def get_my_documents(
    session: Session = Depends(get_session),
    current_employee: Employee = Depends(get_current_employee),
):
    """List optional documents (Aadhaar, PAN, etc.) uploaded by the signed-in employee."""
    return list_employee_documents(session=session, employee_id=current_employee.id)


@router.post("/me/documents", response_model=EmployeeDocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    document_type: str = Form("Other"),
    document_number: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
    session: Session = Depends(get_session),
    current_employee: Employee = Depends(get_current_employee),
):
    """Upload an optional document (Aadhaar, PAN, Passport, etc.) for the signed-in employee."""
    file_bytes = await file.read()
    return upload_my_document(
        session=session,
        emp=current_employee,
        document_type=document_type,
        file_bytes=file_bytes,
        content_type=file.content_type or "",
        filename=file.filename,
        document_number=document_number,
        title=title,
    )


@router.delete("/me/documents/{doc_id}")
def remove_my_document(
    doc_id: int,
    session: Session = Depends(get_session),
    current_employee: Employee = Depends(get_current_employee),
):
    """Delete an optional uploaded document owned by the signed-in employee."""
    return delete_my_document(session=session, emp=current_employee, doc_id=doc_id)


@router.get("/{employee_id}/documents", response_model=list[EmployeeDocumentResponse])
def get_employee_documents(
    employee_id: int,
    session: Session = Depends(get_session),
    _: User = Depends(require_roles(["Admin", "HR"])),
):
    """Admin/HR lookup of an employee's optional uploaded documents."""
    get_employee_by_id(session, employee_id)
    return list_employee_documents(session=session, employee_id=employee_id)


@router.get("/directory", response_model=list[EmployeeDirectoryItem])
def company_people_directory(
    q: Optional[str] = Query(None, description="Search anyone by name, EMP ID, email, role, or manager"),
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
):
    """Global company directory search available to every logged-in employee."""
    return search_company_directory(session, q=q)


@router.get("/organization/directory", response_model=list[OrganizationDirectoryItem])
def organization_employee_directory(
    q: Optional[str] = Query(None, description="Search by name, email, department, designation, location, or work mode"),
    department_id: Optional[int] = Query(None, description="Filter employees by department"),
    work_mode: Optional[str] = Query(None, description="Filter employees by work mode (On-site, Hybrid, Remote)"),
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
):
    """Organization Employee Directory tab endpoint with department & work mode filtering."""
    return get_organization_directory(session, q=q, department_id=department_id, work_mode=work_mode)


@router.get("/organization/tree", response_model=OrganizationTreeResponse)
def organization_hierarchy_tree(
    department_id: Optional[int] = Query(None, description="Optionally filter org tree by department"),
    session: Session = Depends(get_session),
    _: User = Depends(get_current_user),
):
    """Organization Tree tab endpoint returning reporting hierarchy across the company."""
    return get_organization_tree(session, department_id=department_id)


@router.get("/", response_model=list[EmployeeResponse])
def list_employees(
    q: Optional[str] = Query(None, description="Search employee name, code, email, department, project, or designation"),
    department_id: Optional[int] = Query(None, description="Filter by department"),
    manager_id: Optional[int] = Query(None, description="Filter by reporting manager"),
    project: Optional[str] = Query(None, description="Filter by project name"),
    scope: str = Query("auto", description="'assigned' or 'all' (CEO/HR/Admin only)"),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    return get_scoped_employees(
        session=session,
        current_user=current_user,
        current_emp=current_emp,
        q=q,
        department_id=department_id,
        manager_id=manager_id,
        project=project,
        scope=scope,
    )


@router.get("/{employee_id}", response_model=EmployeeResponse)
def get_employee(
    employee_id: int,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
    current_emp: Employee = Depends(get_current_employee),
):
    visible_ids = get_visible_employee_ids(session, current_user, current_emp)
    if visible_ids is not None and employee_id not in visible_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view employees assigned to your team/department.",
        )
    return get_employee_by_id(session, employee_id)


@router.put("/{employee_id}", response_model=EmployeeResponse)
def update_employee(
    employee_id: int,
    emp_data: EmployeeUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["Admin", "HR"])),
):
    """Admin updates basic profile fields; HR assigns role, designation, department, and reporting manager."""
    return update_employee_service(session, employee_id, emp_data, current_user)


@router.patch("/{employee_id}/assign", response_model=EmployeeResponse)
@router.put("/{employee_id}/assign", response_model=EmployeeResponse)
def assign_employee_hr(
    employee_id: int,
    assign_data: EmployeeHRAssignment,
    session: Session = Depends(get_session),
    _: User = Depends(require_roles(["HR"])),
):
    """Only HR can assign or update employee role, designation, department, and reporting manager."""
    return assign_employee_by_hr(session, employee_id, assign_data)


@router.delete("/{employee_id}")
def delete_employee(
    employee_id: int,
    session: Session = Depends(get_session),
    current_user: User = Depends(require_roles(["Admin"])),
):
    """Only Admin can delete an employee and revoke their login access."""
    return delete_employee_service(session, employee_id, current_user)

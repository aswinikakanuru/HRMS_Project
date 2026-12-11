from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlmodel import Session
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from database import get_session
from schemas.user import UserCreate, UserResponse
from schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    ResetPasswordRequest,
    TokenResponse,
)
from services.auth_service import (
    change_user_password,
    create_access_token,
    login_user,
    register_user,
    request_password_reset,
    reset_user_password,
)
from dependencies.auth import get_current_user, get_current_user_allow_otp, require_roles
from models.user import User

router = APIRouter(prefix="/auth", tags=["Authentication"])

# User Registration API (Admin only)
@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(
    user_data: UserCreate,
    session: Session = Depends(get_session),
    _: User = Depends(require_roles(["Admin"])),
):
    try:
        new_user = register_user(session=session, user_data=user_data)
        return new_user
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))
    except IntegrityError as e:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Database constraint error: {str(e.orig)}"
        )
    except SQLAlchemyError as e:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error: {str(e.orig)}"
        )
    except Exception as e:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unexpected error: {str(e)}"
        )

# User Login API 
@router.post("/login", response_model=TokenResponse)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    session: Session = Depends(get_session)
):
    try:
        token = login_user(session, form_data.username, form_data.password)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Login failed: {str(e)}"
        )

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"}
        )
    return token

# User Login API via JSON 
@router.post("/login-json", response_model=TokenResponse)
def login_json(
    login_data: LoginRequest,
    session: Session = Depends(get_session)
):
    try:
        token = login_user(session, login_data.email, login_data.password)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Login failed: {str(e)}"
        )

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )
    return token

# Get Current Logged-in User (allowed during OTP password-change flow)
@router.get("/getuser", response_model=UserResponse)
def get_user(current_user: User = Depends(get_current_user_allow_otp)):
    return current_user


# Change Password (used after Admin issues one-time password, or anytime by the user)
@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user_allow_otp),
):
    change_user_password(
        session=session,
        user=current_user,
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
    return {"message": "Password changed successfully.", "must_change_password": False}


# Forgot Password (request reset code for any active user)
@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    session: Session = Depends(get_session),
):
    return request_password_reset(session=session, email=payload.email)


# Reset Password (verify reset code and set a new password)
@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    session: Session = Depends(get_session),
):
    reset_user_password(
        session=session,
        email=payload.email,
        reset_code=payload.reset_code,
        new_password=payload.new_password,
    )
    return {"message": "Password reset successfully. Please sign in with your new password."}


# Refresh Access Token while portal tab session is active
@router.post("/refresh", response_model=TokenResponse)
def refresh_access_token(
    current_user: User = Depends(get_current_user_allow_otp),
):
    access_token = create_access_token(data={"sub": str(current_user.id)})
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        must_change_password=bool(current_user.must_change_password),
    )

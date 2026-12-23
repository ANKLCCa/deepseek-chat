from fastapi import APIRouter

from app.api.routes import auth, meta

api_router = APIRouter()
api_router.include_router(meta.router)
api_router.include_router(auth.router)

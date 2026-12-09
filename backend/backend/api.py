"""
This is where our api is defined, along side the routes.


file:backend/backend/api.py
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from contextlib import asynccontextmanager

# Routes
from backend.routes import routes

# Rate limiter
from backend.rate_limiter import FastAPILimiter

# Settings
from backend.settings import settings

# Logger
from backend.logger import logger

@asynccontextmanager
async def lifespan(api: FastAPI):
    """
    Start up and Shutdown event handler
    """
    # Start up events

    # Initialize the cache manager
    from backend.cache.cache_manager import init_cache_manager
    init_cache_manager(max_size=2000, ttl=3600)

    await FastAPILimiter.init()

    # Initialize the database
    from backend.database import Database, DatabaseHandler
    database = Database(
        username=settings.db_user,
        password=settings.db_password,
        database_name=settings.db_name,
        host=settings.db_host,
        port=settings.db_port,
    )
    engine = database.create_database_engine_instance()
    handler = DatabaseHandler(engine)
    api.state.db_sessionmaker = handler.database_session

    yield

    # Shutdown events

    await FastAPILimiter.close()


# Initialize the api
api = FastAPI(
    lifespan=lifespan
)

# CORS
api.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.cors_origins],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for router in routes:
    api.include_router(router)

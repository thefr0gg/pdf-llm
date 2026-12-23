"""
This is where our api is defined, along side the routes.


file:backend/backend/api.py
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from contextlib import asynccontextmanager
import time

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

    if settings.bootstrap_admin_matricule and settings.bootstrap_admin_password:
        from backend.auth.auth import Auth
        from backend.database.tables import User

        session = handler.database_session()
        try:
            admin = session.query(User).filter(
                User.matricule == settings.bootstrap_admin_matricule
            ).first()
            auth = Auth(db=session)

            if admin is None:
                admin = User(
                    matricule=settings.bootstrap_admin_matricule,
                    password_hash=auth.hash_password(settings.bootstrap_admin_password),
                    is_active=True,
                    scopes="admin",
                )
                session.add(admin)
                logger.info(
                    "Created bootstrap administrator: matricule=%s",
                    settings.bootstrap_admin_matricule,
                )
            else:
                scopes = set(filter(None, admin.scopes.split(',')))
                scopes.add("admin")
                admin.scopes = ",".join(sorted(scopes))
                admin.is_active = True

            session.commit()
        finally:
            session.close()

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
    allow_origins=[
        origin.strip()
        for origin in settings.cors_origins.split(",")
        if origin.strip()
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@api.middleware("http")
async def log_http_requests(request, call_next):
    started = time.perf_counter()
    client = request.client.host if request.client else "unknown"
    logger.info(
        "HTTP request started: method=%s path=%s client=%s",
        request.method,
        request.url.path,
        client,
    )

    try:
        response = await call_next(request)
    except Exception as exc:
        logger.error(
            "HTTP request failed: method=%s path=%s client=%s elapsed=%.3fs error=%s",
            request.method,
            request.url.path,
            client,
            time.perf_counter() - started,
            exc,
            exc_info=True,
        )
        raise

    elapsed = time.perf_counter() - started
    route = request.scope.get("route")
    route_path = getattr(route, "path", request.url.path)
    logger.info(
        "HTTP request completed: method=%s route=%s status=%d client=%s elapsed=%.3fs",
        request.method,
        route_path,
        response.status_code,
        client,
        elapsed,
    )
    return response


for router in routes:
    api.include_router(router)
